#include "search.h"

void multipv_search(Position &position, ThreadInfo &thread_info) {

  thread_info.multipv = 5;
  thread_info.opt_time = thread_info.opt_time * 3 / 4;
  thread_info.pv_material = {0};

  search_position(position, thread_info, TT);

  thread_info.multipv = 1;
}
// cp loss 5 - 2900
// cp loss 10 - 2700
// cp loss 15 - 2550
// cp loss 20 - 2500
// cp loss 25 - 2300
// cp loss 30 - 1900-2000
// cp loss 40 - 1800
// cp loss 50 - 1600
// cp loss 80 - 1200

void search_human(Position &position, ThreadInfo &thread_info) {

  int starting_mat = material_eval(position);

  multipv_search(position, thread_info);

  Move best_move = thread_info.best_moves[0];

  int mistake = 0;
  int sacrifice = 0;

  for (int i = 0; i < 5 && thread_info.best_moves[i] != MoveNone; i++) {

    int m_diff = starting_mat - thread_info.pv_material[i];
    int eval_diff = thread_info.best_scores[0] - thread_info.best_scores[i];

    if (thread_info.game_ply < 7 && eval_diff < 25 &&
        thread_info.best_scores[i] > -100 && i < 4) {
      if (dist(rd) % 5 == i) {
        best_move = thread_info.best_moves[i];
        mistake = eval_diff;
      }
    }

    if (thread_info.game_ply >= 7 && eval_diff > 0 &&
        eval_diff < thread_info.cp_accum_loss + 10 &&
        thread_info.best_scores[0] < 5000 && !sacrifice) {
      best_move = thread_info.best_moves[i];
      mistake = eval_diff;
    }

    if (thread_info.best_scores[i] > 0 && m_diff < sacrifice &&
        ((m_diff < 0 && eval_diff < 50) ||
         (m_diff <= -200 && eval_diff < 100) ||
         (m_diff <= -400 && eval_diff < 200))) {
      best_move = thread_info.best_moves[i];
      mistake = eval_diff;
      sacrifice = m_diff;
    }
  }

  if (mistake) {
    thread_info.cp_accum_loss -= mistake;
  }
  if (thread_info.game_ply >= 7) {
    thread_info.cp_accum_loss += thread_info.cp_loss;
  }

  printf("bestmove %s\n", internal_to_uci(position, best_move).c_str());
}

// ---------------- HELLFIRE root selector ----------------
// Searches several candidate lines, then prefers the move that keeps the
// enemy king under the most pressure or invests material for an attack,
// as long as the objective loss stays inside a bounded margin.
void search_hellfire(Position &position, ThreadInfo &thread_info) {
  const int K = 4;
  int us = position.color;
  int starting_mat = material_eval(position);
  int saved_opt = thread_info.opt_time;
  thread_info.hf_select = true;
  thread_info.multipv = K;
  thread_info.pv_material = {0};
  search_position(position, thread_info, TT);
  thread_info.multipv = 1;
  thread_info.hf_select = false;
  thread_info.opt_time = saved_opt;

  Move chosen = thread_info.best_moves[0];
  int best = thread_info.best_scores[0];
  HF::AttackInfo base = HF::king_attack(position, us);
  int best_util = -1000000;

  bool decided = std::abs(best) > 1200; // already winning/lost: play straight
  for (int i = 0; i < K && thread_info.best_moves[i] != MoveNone && !decided; i++) {
    int sc = thread_info.best_scores[i];
    if (sc == ScoreNone) break;
    int loss = best - sc;
    Position after = position;
    make_move(after, thread_info.best_moves[i]);
    HF::AttackInfo atk = HF::king_attack(after, us);
    int sac = thread_info.pv_material[i] ? starting_mat - thread_info.pv_material[i] : 0;
    bool real_attack = atk.attackers >= 2 && atk.score >= 60;
    int allowed = HF::SelectorMargin;
    if (sac >= 150 && real_attack) allowed = HF::SacMargin;
    if (loss > allowed || sc < -120) continue;
    int util = sc * 3 + (atk.score - base.score) + atk.score / 2;
    if (sac >= 150 && real_attack) util += std::min(sac, 900) / 4;
    util += (8 - atk.escapes) * 4;
    if (util > best_util) { best_util = util; chosen = thread_info.best_moves[i]; }
  }
  printf("bestmove %s\n", internal_to_uci(position, chosen).c_str());
  fflush(stdout);
}
