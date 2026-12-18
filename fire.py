"""HELLFIRE candidate generation and risk-limited selection."""

import os, time
from pathlib import Path
import chess as c
import chess.engine as u
from chess import PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING

ROOT = Path(__file__).resolve().parent
VAL = [0, 1, 3, 3, 5, 9, 0]


def material(b, s):
    return sum(
        VAL[p] * (len(b.pieces(p, s)) - len(b.pieces(p, not s))) for p in range(1, 6)
    )


def features(b, s):
    """Attacked ring squares, available flights, attackers and preparation."""
    k = b.king(not s)
    ring = c.BB_KING_ATTACKS[k]
    attacks = 0
    men = 0
    flights = 0
    for q in c.scan_forward(ring):
        a = b.attackers_mask(s, q, b.occupied ^ c.BB_SQUARES[k])
        if a:
            attacks += 1
            men |= a & ~b.kings
        elif not b.occupied_co[not s] & c.BB_SQUARES[q]:
            flights += 1
    rank = 7 - c.square_rank(k) if s else c.square_rank(k)
    shield = c.popcount(ring & b.pieces_mask(PAWN, not s))
    breach = max(0, 3 - shield)
    n = c.popcount(men)
    pressure = (
        attacks * 2 + n * 2 + min(n, 3) * (breach + min(rank, 3) + 0.7 * (5 - flights))
    )
    prep = 0
    heavies = (b.rooks | b.queens) & b.occupied_co[s]
    for q in c.scan_forward(b.occupied_co[s] & ~b.kings):
        p = b.piece_type_at(q)
        r = c.square_rank(q) if s else 7 - c.square_rank(q)
        d = c.square_distance(q, k)
        if p == PAWN:
            if abs(c.square_file(k) - c.square_file(q)) <= 1:
                prep += max(0, r - 1) * 0.75
            if c.square_file(q) in (3, 4) and r >= 3:
                prep += 1
        else:
            prep += max(0, 6 - d) * 0.6
            if p in (KNIGHT, BISHOP) and r:
                prep += 1.6
            if p == ROOK and r in (2, 3, 4) and d <= 5:
                prep += 2
            if p in (ROOK, QUEEN) and b.attacks_mask(q) & heavies:
                prep += 0.8
            if b.attacks_mask(q) & ring:
                prep += 1
    return dict(
        pressure=round(pressure, 2),
        flights=flights,
        men=n,
        ring=attacks,
        shield=shield,
        rank=rank,
        prep=round(prep, 2),
    )


def plan(b, s):
    f = features(b, s)
    return f["pressure"] + 1.3 * f["prep"] - 0.55 * features(b, not s)["pressure"]


def independent(b):
    side = b.turn
    scored = []
    for m in list(b.legal_moves):
        b.push(m)
        scored.append((plan(b, side), m))
        b.pop()
    return [m for _, m in sorted(scored, key=lambda x: -x[0])]


def line_value(board, pv):
    s = board.turn
    b = board.copy(stack=False)
    scores = []
    for m in pv[:7]:
        b.push(m)
        scores.append(plan(b, s))
    # Emphasize the positions after best defense, not transitory threats.
    defended = scores[1::2] or scores[:1]
    return 0.22 * scores[0] + 0.58 * sum(defended) / len(defended) + 0.20 * scores[-1]


def run(path):
    engine = u.SimpleEngine.popen_uci(str(path), timeout=12)
    if "Threads" in engine.options:
        engine.configure({"Threads": 1})
    if "Move_Overhead" in engine.options:
        engine.configure({"Move_Overhead": 0})
    return engine


def cp(info, s):
    return info["score"].pov(s).score(mate_score=30000)


def lines(engine, b, t, count=1, moves=None):
    raw = engine.analyse(
        b,
        u.Limit(time=max(0.003, t)),
        game=getattr(engine, "game_key", None),
        multipv=count,
        root_moves=moves,
    )
    return {a["pv"][0]: a for a in raw if a.get("pv") and "score" in a}


class Fire:
    def __init__(self):
        self.sf = self.pat = self.tal = None
        try:
            self._start()
        except Exception:
            self.close()
            raise

    def _start(self):
        stock = ROOT / "stockfish" / "stockfish-windows-x86-64-avx2.exe"
        self.sf = run(
            os.getenv("HF_SF", stock if stock.exists() else ROOT / "stockfish.exe")
        )
        self.pat = run(os.getenv("HF_PAT", ROOT / "patricia_v3.exe"))
        cst = ROOT / "CSTal-2.07-cst-absurd-AVX2.exe"
        path = os.getenv("HF_TAL", str(cst) if cst.exists() else "")
        self.tal = run(path) if path else None
        self.human = None
        model = os.getenv("HF_MAIA")
        if model:
            from human import Human

            self.human = Human(model)
            self.human.predict([c.Board()])
        self.risk = 55
        self.trace = {}

    def close(self):
        for e in [self.sf, self.pat, self.tal]:
            if e is None:
                continue
            try:
                e.quit()
            except (u.EngineError, TimeoutError):
                e.close()

    def choose(self, b, seconds, update=lambda m: None, stop=lambda: False):
        deadline = time.monotonic() + seconds

        def left():
            return deadline - time.monotonic()

        self.trace = {}
        legal = list(b.legal_moves)
        if len(legal) < 2:
            return next(iter(legal), None)
        side = b.turn
        base = lines(
            self.sf,
            b,
            seconds * (0.22 if seconds >= 0.14 else 0.80),
            min(3, len(legal)),
        )
        if not base:
            return legal[0]
        anchor = next(iter(base))
        update(anchor)
        if seconds < 0.14 or stop() or cp(base[anchor], side) > 29000:
            return anchor
        proposals = lines(self.pat, b, seconds * 0.12, 2)
        pool = list(dict.fromkeys([*base, *proposals]))
        tal = None
        if self.tal and left() > 0.16 and not stop():
            tal = self.tal.play(
                b, u.Limit(time=0.09 * seconds), game=getattr(self.sf, "game_key", None)
            ).move
            if tal and tal not in pool:
                pool.append(tal)
        extra = [m for m in independent(b) if m not in pool]
        # Reserve a search slot for an attacked landing square. No score bonus.
        offered = next(
            (
                m
                for m in extra
                if b.is_attacked_by(not side, m.to_square)
                and b.piece_type_at(m.from_square) != KING
                and VAL[b.piece_type_at(m.from_square)]
                > VAL[b.piece_type_at(m.to_square) or 0]
            ),
            None,
        )
        pool.extend(extra[:2])
        if offered and offered not in pool:
            pool.append(offered)
        if left() < 0.04 or stop():
            return anchor
        info = lines(
            self.sf, b, left() * (0.51 if self.human else 0.63), len(pool), pool
        )
        if anchor not in info:
            return anchor
        best = max(info, key=lambda m: cp(info[m], side))
        top = cp(info[best], side)
        update(best)
        if abs(top) > 29000 or stop():
            return best
        floor = max(top - self.risk, min(top, -75))
        viable = [m for m in info if cp(info[m], side) >= floor]
        initial = plan(b, side)

        def pressure(m):
            pv = info[m]["pv"]
            value = line_value(b, pv)
            a = b.copy(stack=False)
            for step in pv[:4]:
                a.push(step)
            # Amplify only sustained activity under material investment.
            if (
                len(pv) >= 4
                and material(a, side) < material(b, side)
                and features(a, side)["men"] >= 2
            ):
                value += min(6, max(0, value - initial) * 0.35)
            return value

        plans = {m: pressure(m) for m in viable}
        merit = {
            m: cp(info[m], side) - top + max(-60, min(65, 5 * (plans[m] - plans[best])))
            for m in viable
        }
        shortlist = [best] + [
            m for m in sorted(viable, key=merit.get, reverse=True) if m != best
        ][:2]
        scores = {best: 0}
        gains = {}
        gaps = {}
        examined = 0
        covered = {}
        boards = []
        for m in shortlist:
            a = b.copy(stack=9)
            a.push(m)
            boards.append(a)
        # Estimate the price of the second-best defense. Recheck each
        # alternative against the refutation search before allowing a switch.
        if len(shortlist) > 1 and left() > 0.035 and not stop():
            t = left() * (0.47 if self.human else 0.86) / len(shortlist)
            for m, a in zip(shortlist, boards):
                if stop() or left() < t + 0.003:
                    break
                if a.is_game_over():
                    continue
                ref = lines(self.sf, a, t, min(2, a.legal_moves.count()))
                vals = sorted(cp(v, side) for v in ref.values())
                if not vals:
                    continue
                if m != best and (vals[0] < floor - 15 or vals[0] < -85):
                    continue
                gap = vals[1] - vals[0] if len(vals) > 1 else 0
                gaps[m] = gap
                scores[m] = merit[m] + min(18, max(0, gap - 35) * 0.13)
            if self.human and left() > 0.025 and not stop():
                distributions = self.human.predict(boards)
                jobs = []
                for m, a, dist in zip(shortlist, boards, distributions):
                    if m not in scores:
                        continue
                    for reply, p in dist[:2]:
                        if p >= 0.08 and info[m]["pv"][1:2] != [reply]:
                            jobs.append((p, m, a, reply))
                jobs.sort(key=lambda item: -item[0])
                for i, (p, m, a, reply) in enumerate(jobs):
                    if left() < 0.009 or stop():
                        break
                    a.push(reply)
                    if not a.is_game_over():
                        budget = max(0.004, (left() - 0.006) / (len(jobs) - i))
                        r = self.sf.analyse(
                            a,
                            u.Limit(time=budget),
                            game=getattr(self.sf, "game_key", None),
                        )
                        swing = cp(r, side) - cp(info[m], side)
                        examined += 1
                        covered[m] = covered.get(m, 0) + p
                        if 15 < swing <= 180:
                            gains[m] = gains.get(m, 0) + p * swing
                    a.pop()
        before = max(scores, key=scores.get)
        for m, v in gains.items():
            scores[m] += min(26, 0.55 * v)
        choice = max(scores, key=scores.get)
        self.trace = dict(
            anchor=anchor.uci(),
            best=best.uci(),
            selected=choice.uci(),
            proposals=[m.uci() for m in proposals],
            extra=[m.uci() for m in extra if m in pool],
            tal=tal.uci() if tal else None,
            examined=examined,
            changed=before != choice,
            coverage=round(covered.get(choice, 0), 3),
            gap=gaps.get(choice),
            gain=round(gains.get(choice, 0), 2),
            cost=top - cp(info[choice], side),
            scores={m.uci(): round(x, 2) for m, x in scores.items()},
        )
        return choice
