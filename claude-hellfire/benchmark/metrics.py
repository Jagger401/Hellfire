import chess, chess.engine, chess.pgn, sys, json
SF="/usr/games/stockfish"
V={chess.PAWN:1,chess.KNIGHT:3,chess.BISHOP:3,chess.ROOK:5,chess.QUEEN:9,chess.KING:0}
def mat(b,c): return sum(V[p.piece_type]*(1 if p.color==c else -1) for p in b.piece_map().values())
def zone(b,c):
    k=b.king(c); z=chess.SquareSet(chess.BB_KING_ATTACKS[k])|chess.SquareSet([k]); return z,k
def pressure(b,us):
    them=not us; z,k=zone(b,them)
    att=set()
    for sq in z:
        for a in b.attackers(us,sq):
            if b.piece_type_at(a) not in (chess.PAWN,chess.KING): att.add(a)
    esc=sum(1 for s in chess.SquareSet(chess.BB_KING_ATTACKS[k]) if not b.color_at(s)==them and not b.is_attacked_by(us,s))
    rr=chess.square_rank(k) if them==chess.WHITE else 7-chess.square_rank(k)
    return len(att),esc,rr
def analyze(pgnfile,name,depth=9):
    sf=chess.engine.SimpleEngine.popen_uci(SF); sf.configure({"Threads":1,"Hash":64})
    f=open(pgnfile); out=dict(games=0,score=0,moves=0,sacs=0,meaningful=0,pointless=0,queen_sacs=0,multi=0,checks=0,
        attackers=0,escapes=0,displace=0,maxdisp=0,cpl=0,cpl_n=0,blunders=0,len_wins=[],press_moves=0,open_aggr=0,open_n=0,sac_list=[])
    while True:
        g=chess.pgn.read_game(f)
        if g is None: break
        us = chess.WHITE if g.headers["White"]==name else chess.BLACK
        res=g.headers["Result"]; out["games"]+=1
        out["score"]+= 1 if res==("1-0" if us else "0-1") else 0.5 if res=="1/2-1/2" else 0
        if res==("1-0" if us else "0-1"): out["len_wins"].append(len(list(g.mainline_moves())))
        boards=[]; b=g.board()
        moves=list(g.mainline_moves())
        for m in moves: boards.append(b.copy()); b.push(m)
        boards.append(b.copy())
        evals={}
        def ev(i):
            if i not in evals:
                bb=boards[i]
                if bb.is_game_over(): evals[i]= -10000 if bb.is_checkmate() else 0
                else:
                    sc=sf.analyse(bb,chess.engine.Limit(depth=depth))["score"].pov(bb.turn).score(mate_score=10000)
                    evals[i]=max(-3000,min(3000,sc))
            return evals[i]
        ourmoves=0
        for i,m in enumerate(moves):
            if i<len(g.headers.get("Opening","").split()): continue
            bb=boards[i]
            if bb.turn!=us: continue
            ourmoves+=1; out["moves"]+=1
            if bb.gives_check(m): out["checks"]+=1
            a,e,r=pressure(boards[i+1],us); out["attackers"]+=a; out["escapes"]+=e; out["displace"]+=r; out["maxdisp"]=max(out["maxdisp"],r)
            if a>=3: out["press_moves"]+=1
            if ourmoves<=12:
                out["open_n"]+=1
                tosq=m.to_square; rel=chess.square_rank(tosq) if us else 7-chess.square_rank(tosq)
                if rel>=4 or bb.is_capture(m) or bb.gives_check(m): out["open_aggr"]+=1
            e0=ev(i); e1=-ev(i+1); loss=max(0,e0-e1)
            if abs(e0)<1500: out["cpl"]+=min(loss,1000); out["cpl_n"]+=1
            if loss>=200 and abs(e0)<1500: out["blunders"]+=1
            m0=mat(bb,us)
            j=min(i+4,len(boards)-1); m4=mat(boards[j],us); m2=mat(boards[min(i+2,len(boards)-1)],us)
            if m0-m2>=2 and m0-m4>=2 and e0>=-150:
                out["sacs"]+=1
                q0=len(bb.pieces(chess.QUEEN,us))-len(bb.pieces(chess.QUEEN,not us)); q4=len(boards[j].pieces(chess.QUEEN,us))-len(boards[j].pieces(chess.QUEEN,not us))
                if q4<q0 and m0-m4>=4: out["queen_sacs"]+=1
                if m0-m4>=5: out["multi"]+=1
                kind="meaningful" if (loss<=120 and e1>=-150) else "pointless"
                out[kind]+=1
                out["sac_list"].append(dict(game=out["games"],ply=i,move=bb.san(m),fen=bb.fen(),deficit=m0-m4,sf_before=e0,sf_after=e1,kind=kind,result=res,white=g.headers["White"]))
    sf.quit()
    n=max(1,out["moves"])
    summ=dict(variant=name,games=out["games"],score_pct=round(100*out["score"]/max(1,out["games"]),1),our_moves=out["moves"],
      sacs_per100=round(100*out["sacs"]/n,2),meaningful_per100=round(100*out["meaningful"]/n,2),pointless_per100=round(100*out["pointless"]/n,2),
      queen_sacs=out["queen_sacs"],multi_piece_sacs=out["multi"],checks_per100=round(100*out["checks"]/n,1),
      avg_king_zone_attackers=round(out["attackers"]/n,2),pct_moves_3plus_attackers=round(100*out["press_moves"]/n,1),
      avg_enemy_escape_sq=round(out["escapes"]/n,2),avg_enemy_king_displacement=round(out["displace"]/n,2),max_displacement=out["maxdisp"],
      opening_aggression_pct=round(100*out["open_aggr"]/max(1,out["open_n"]),1),avg_cpl=round(out["cpl"]/max(1,out["cpl_n"]),1),
      blunders_per100=round(100*out["blunders"]/n,2),avg_win_len=round(sum(out["len_wins"])/len(out["len_wins"]),1) if out["len_wins"] else None)
    return summ,out["sac_list"]
if __name__=="__main__":
    s,l=analyze(sys.argv[1],sys.argv[2])
    json.dump(dict(summary=s,sacs=l),open(sys.argv[1]+".json","w"),indent=1)
    print(json.dumps(s))
