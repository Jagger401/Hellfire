import chess, chess.engine, chess.pgn, sys, json, random
HF="/home/claude/src/Patricia/engine/hellfire"; PO="/home/claude/src/patricia_orig/engine/patricia"; SF="/usr/games/stockfish"
VARIANTS={
 "patricia51":(PO,{}),
 "hf_full":(HF,{}),
 "hf_evalonly":(HF,{"HF_Selector":0,"HF_SacSearch":0}),
 "hf_selectoronly":(HF,{"HF_KingHunt":0,"HF_Compensation":0,"HF_TheirAttack":0,"HF_SacSearch":0}),
}
OPENINGS=["e4 e5 Nf3 Nc6 Bc4 Bc5","d4 d5 c4 e6 Nc3 Nf6","e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6","e4 e6 d4 d5 Nc3 Bb4","d4 Nf6 c4 g6 Nc3 Bg7 e4 d6","e4 c6 d4 d5 e5 Bf5"]
def play(var, opp_skill, mt, out):
    path,opts=VARIANTS[var]
    games=[]
    for oi,op in enumerate(OPENINGS):
        for hf_white in (True,False):
            e=chess.engine.SimpleEngine.popen_uci(path); e.configure({"Hash":64,**opts})
            s=chess.engine.SimpleEngine.popen_uci(SF); s.configure({"Skill Level":opp_skill,"Hash":32})
            b=chess.Board()
            for san in op.split(): b.push_san(san)
            g=chess.pgn.Game(); g.headers["White"]=var if hf_white else f"SF_skill{opp_skill}"; g.headers["Black"]=f"SF_skill{opp_skill}" if hf_white else var
            g.setup(chess.Board()); node=g
            for m in b.move_stack: node=node.add_variation(m)
            while not b.is_game_over(claim_draw=True) and len(b.move_stack)<160:
                eng = e if (b.turn==chess.WHITE)==hf_white else s
                r=eng.play(b,chess.engine.Limit(time=mt))
                b.push(r.move); node=node.add_variation(r.move)
            res=b.result(claim_draw=True)
            if res=="*": res="1/2-1/2*"
            g.headers["Result"]=res.replace("*","")
            g.headers["Opening"]=op
            games.append(g); e.quit(); s.quit()
            print(var,oi,hf_white,res,len(b.move_stack),flush=True)
    with open(out,"w") as f:
        for g in games: print(g,file=f,end="\n\n")
if __name__=="__main__":
    play(sys.argv[1],int(sys.argv[2]),float(sys.argv[3]),sys.argv[4])
