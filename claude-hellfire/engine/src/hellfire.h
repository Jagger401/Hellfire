#pragma once
// HELLFIRE attacking layer on top of Patricia 5.1.
// Hand-written king-hunt evaluation, compensation gating, and search hooks.
#include "position.h"

namespace HF {
// ---- UCI-tunable style knobs (centipawn-ish scales, 100 = default) ----
inline int KingHunt = 100;       // weight of our attack on their king
inline int TheirAttack = 40;     // how much we respect their attack on us (%)
inline int Compensation = 100;   // material-for-attack compensation weight
inline int SacExtension = 1;     // reduce LMR / relax SEE for hunting moves
inline int Selector = 0;         // danger-based root selector on/off
inline int SelectorMargin = 45;  // max cp loss accepted for a scarier move
inline int SacMargin = 110;      // max cp loss accepted for a sacrifice
inline int Contempt = 40;        // draw avoidance

constexpr uint64_t bit(int sq) { return 1ULL << sq; }

// Squares around the king plus one extra rank facing the attacker.
inline uint64_t king_zone(int ksq, int def_color) {
  uint64_t z = KingAttacks[ksq] | bit(ksq);
  uint64_t forward = def_color == Colors::White ? (z << 8) : (z >> 8);
  return z | forward;
}

struct AttackInfo {
  int units = 0;       // weighted zone hits
  int attackers = 0;   // distinct pieces hitting the zone
  int escapes = 0;     // safe king flight squares
  int shield_holes = 0;
  int open_files = 0;
  int displaced = 0;   // king pushed off its home ranks
  int score = 0;       // final cp
};

// Attack of `atk` side against the king of `atk ^ 1`.
inline AttackInfo king_attack(const Position &pos, int atk) {
  AttackInfo a;
  int def = atk ^ 1;
  int ksq = get_king_pos(pos, def);
  uint64_t occ = pos.colors_bb[0] | pos.colors_bb[1];
  uint64_t zone = king_zone(ksq, def);
  uint64_t mine = pos.colors_bb[atk];

  uint64_t attacked = 0;
  static constexpr int W[7] = {0, 0, 2, 2, 3, 5, 0};
  for (int pt = PieceTypes::Knight; pt <= PieceTypes::Queen; pt++) {
    uint64_t bb = pos.pieces_bb[pt] & mine;
    while (bb) {
      int sq = pop_lsb(bb);
      uint64_t att = pt == PieceTypes::Knight ? KnightAttacks[sq]
                   : pt == PieceTypes::Bishop ? get_bishop_attacks(sq, occ)
                   : pt == PieceTypes::Rook   ? get_rook_attacks(sq, occ)
                   : get_bishop_attacks(sq, occ) | get_rook_attacks(sq, occ);
      attacked |= att;
      int hits = pop_count(att & zone);
      if (hits) {
        a.attackers++;
        a.units += W[pt] * std::min(hits, 3);
      }
    }
  }
  uint64_t pawns = pos.pieces_bb[PieceTypes::Pawn] & mine;
  uint64_t tmp = pawns;
  while (tmp) {
    int sq = pop_lsb(tmp);
    attacked |= PawnAttacks[atk][sq];
    if (PawnAttacks[atk][sq] & zone) a.units += 1; // pawn storm contact
  }

  // Escape squares: empty/enemy-free and not attacked.
  uint64_t flight = KingAttacks[ksq] & ~pos.colors_bb[def] & ~attacked;
  a.escapes = pop_count(flight);

  // Pawn shield in front of the king (3 files x 2 ranks).
  int kf = get_file(ksq);
  uint64_t files = 0;
  for (int f = std::max(0, kf - 1); f <= std::min(7, kf + 1); f++) {
    files |= Files[f];
    uint64_t on_file = Files[f] & pos.pieces_bb[PieceTypes::Pawn];
    if (!(on_file & pos.colors_bb[def])) {
      a.shield_holes++;
      if (!(on_file & mine)) a.open_files++;
    }
  }
  int rel_rank = def == Colors::White ? get_rank(ksq) : 7 - get_rank(ksq);
  a.displaced = rel_rank;

  bool have_queen = pos.pieces_bb[PieceTypes::Queen] & mine;
  int heavy = pop_count((pos.pieces_bb[PieceTypes::Rook] |
                         pos.pieces_bb[PieceTypes::Queen]) & mine);

  // Non-linear danger: coordination matters, single attackers are cheap.
  static constexpr int CoordPct[8] = {0, 15, 50, 80, 100, 110, 115, 120};
  int u = a.units;
  int s = u * u * CoordPct[std::min(a.attackers, 7)] / 100 / 2;
  s += (8 - a.escapes) * (a.attackers >= 2 ? 9 : 3);
  s += a.shield_holes * (have_queen ? 14 : 5);
  s += a.open_files * heavy * 10;
  if (have_queen && rel_rank >= 2) s += 25 * std::min(rel_rank - 1, 4); // king walk
  if (!have_queen) s = s * 45 / 100; // queenless attacks are much weaker
  a.score = std::min(s, 420);
  return a;
}

// Style term from the point of view of the side to move.
inline int style_eval(const Position &pos, int root_color, bool our_side,
                      int deficit, int tm) {
  if (tm < 1800) return 0; // let NNUE play endgames
  int stm = pos.color;
  AttackInfo ours = king_attack(pos, root_color);
  AttackInfo theirs = king_attack(pos, root_color ^ 1);
  int phase_scale = std::min(100, 40 + tm / 60); // fades as material leaves
  int bonus = ours.score * KingHunt / 100 - theirs.score * TheirAttack / 100;
  // Compensation gating: material down only counts as fine when there is a
  // real attack behind it. A deficit without attack gets nothing extra (the
  // NNUE already penalises it) -> discourages pointless giveaways.
  if (deficit > 80) {
    int comp = std::min(deficit * 6 / 10, ours.score * 7 / 10);
    if (ours.attackers >= 2) bonus += comp * Compensation / 100;
    else bonus -= std::min(60, deficit / 8);
  }
  bonus = bonus * phase_scale / 100 / 2; // NNUE stays the backbone
  return stm == root_color ? bonus : -bonus;
}

// Does a move put a piece into, or aim it at, the enemy king zone?
inline bool hunting_move(const Position &pos, int from, int to) {
  int us = pos.color;
  int ksq = get_king_pos(pos, us ^ 1);
  uint64_t zone = king_zone(ksq, us ^ 1);
  if (zone & bit(to)) return true;
  int pt = pos.board[from] / 2;
  uint64_t occ = (pos.colors_bb[0] | pos.colors_bb[1]) & ~bit(from);
  uint64_t att = pt == PieceTypes::Knight ? KnightAttacks[to]
               : pt == PieceTypes::Bishop ? get_bishop_attacks(to, occ)
               : pt == PieceTypes::Rook   ? get_rook_attacks(to, occ)
               : pt == PieceTypes::Queen
                   ? get_bishop_attacks(to, occ) | get_rook_attacks(to, occ)
                   : 0;
  return pop_count(att & zone) >= 2;
}
} // namespace HF
