"""Maia-3 5M, rating-conditioned legal reply probabilities."""

from collections import deque
import torch
from maia3 import uci


class Human:
    def __init__(self, path, elo=1700):
        torch.set_num_threads(1)
        self.cfg = uci.parse_args(
            ["--model", "5m", "--checkpoint", path, "--device", "cpu"]
        )
        self.model = uci.load_model(self.cfg)
        self.ids = {m: i for i, m in enumerate(uci.get_all_possible_moves())}
        self.elo = elo

    @torch.inference_mode()
    def predict(self, boards):
        tokens = []
        for board in boards:
            b = board.copy(stack=self.cfg.history)
            hist = deque([uci.tokenize_board(b)])
            while b.move_stack and len(hist) < self.cfg.history:
                b.pop()
                hist.appendleft(uci.tokenize_board(b))
            tokens.append(
                uci.get_historical_tokens(
                    hist,
                    self.cfg,
                    base=0.0,
                    inc=0.0,
                    clk_left_before=0.0,
                    clk_ponder=0.0,
                )
            )
        rating = torch.full((len(boards),), self.elo, dtype=torch.long)
        logits = self.model(torch.stack(tokens), rating, rating)[0]
        result = []
        for b, x in zip(boards, logits):
            moves = list(b.legal_moves)
            ids = [
                self.ids[m.uci() if b.turn else uci.mirror_move(m.uci())] for m in moves
            ]
            prob = x[ids].softmax(0).tolist()
            result.append(sorted(zip(moves, prob), key=lambda p: -p[1]))
        return result
