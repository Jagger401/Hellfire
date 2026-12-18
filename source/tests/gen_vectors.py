"""Dump reference values from the original Python selector for the JS port to match."""
import sys,json,random,io
SRC=sys.argv[1]
sys.path.insert(0,SRC)
import chess,chess.pgn
from fire import features,material
from inferno import activity,structure,recent,acceptance,discover,profile,allowance,preference,MODES
random.seed(20261218)
cases=[]
def add(root_fen,history):
    b=chess.Board(root_fen) if root_fen else chess.Board()
    for u in history:b.push_uci(u)
    if b.king(True) is None or b.king(False) is None:return
    legal=list(b.legal_moves)
    s=b.turn
    case=dict(root=root_fen,history=history,fen=b.fen(en_passant='fen'),legal=[m.uci() for m in legal],
              captures=[m.uci() for m in b.generate_legal_captures()],over=b.is_game_over(),
              check=b.is_check(),san=[b.san(m) for m in legal],
              features=[features(b,False),features(b,True)],activity=[activity(b,False),activity(b,True)],
              material=material(b,True))
    if legal and not b.is_game_over():
        initial=structure(b,s);hist=recent(b,s)
        case['structure']=initial;case['recent']=hist
        case['discover']=[m.uci() for m in discover(b,[])]
        pool=random.sample(legal,min(4,len(legal)))
        case['pool']=[m.uci() for m in pool]
        case['discover_pool']=[m.uci() for m in discover(b,pool)]
        acc={}
        for m in legal:
            a=acceptance(b,m)
            if a:acc[m.uci()]=[a[0],a[1].uci()]
        case['acceptance']=acc
        profs=[]
        for _ in range(4):
            a=b.copy(stack=False);pv=[]
            for _ in range(random.choice([1,2,3,5,8,11,13])):
                ms=list(a.legal_moves)
                if not ms or a.is_game_over():break
                # prefer captures/checks sometimes so that material debts occur
                caps=[m for m in ms if a.is_capture(m) or a.gives_check(m)]
                m=random.choice(caps) if caps and random.random()<.5 else random.choice(ms)
                pv.append(m);a.push(m)
            if not pv:continue
            x=profile(b,pv,initial,hist)
            x['gap']=random.choice([0,20,61,115,300])
            profs.append(dict(pv=[m.uci() for m in pv],out=x,allow=allowance(x),pref={k:preference(x,k) for k in MODES}))
        case['profiles']=profs
    assert b.fen()==chess.Board(b.fen()).fen()
    cases.append(case)
for item in json.load(open(SRC+'/panel.json')):
    add(None,item['history'])
n=0
for line in [0]:
    f=open(SRC+'/all.pgn')
    while True:
        g=chess.pgn.read_game(f)
        if g is None:break
        n+=1
        if n%3:continue
        b=g.board();root=None if b.fen()==chess.STARTING_FEN else b.fen()
        hist=[]
        for i,m in enumerate(g.mainline_moves()):
            hist.append(m.uci())
            if i%9==n%9:add(root,list(hist))
        add(root,list(hist))
# special positions: promotions, en passant, castling, checks, mates
for fen in ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1','8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',
            'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1','rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8',
            'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10','4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2',
            '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1','7k/8/5QK1/8/8/8/8/8 b - - 0 1','4k3/8/8/8/8/8/8/4KB2 w - - 0 1','rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3',
            'r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1','4r3/8/8/8/8/8/4R3/4K2k w - - 0 1','8/8/8/2k5/3Pp3/8/8/4K2B b - d3 0 1']:
    add(fen,[])
json.dump(cases,open(sys.argv[2],'w'))
print(len(cases),'cases')
