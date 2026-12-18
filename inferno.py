"""HELLFIRE 0.3. Independent search proposals, defended plans, evidence-gated risk."""
import os,time
from pathlib import Path
from statistics import mean
import chess as c
import chess.engine as u
from fire import run,cp,lines,material,features,VAL
ROOT=Path(__file__).resolve().parent
MODES=('Hunter','Gambler','Hybrid')
LIMITS=(55,100,150,250,400)

def activity(b,s):
    """Opponent-half reach along real unobstructed lines and development."""
    k=b.king(not s)
    advanced=0xffffffff00000000 if s else 0xffffffff
    kfile=c.BB_FILES[c.square_file(k)]
    own=b.occupied_co[s]
    reach=0
    heavy=0
    pieces=own & (b.bishops|b.rooks|b.queens|b.knights)
    for q in c.scan_forward(pieces):
        a=b.attacks_mask(q)&~own
        reach|=a
        if b.piece_type_at(q) in (c.ROOK,c.QUEEN):
            heavy+=int(bool(a & kfile & advanced))
    home=c.BB_RANK_1 if s else c.BB_RANK_8
    return (.36*c.popcount(reach&advanced)+.11*c.popcount(reach)+1.4*heavy
            -1.35*c.popcount(own&home&(b.knights|b.bishops)))

def structure(b,s):
    f=features(b,s)
    opp=features(b,not s)
    # A piece still on the board matters only through its activity.
    f['force']=f['pressure']-.64*opp['pressure']
    f['flow']=activity(b,s)-activity(b,not s)+.42*(f['prep']-opp['prep'])
    f['danger']=opp['pressure']
    f['balance']=material(b,s)
    return f

def recent(b,s):
    """Reconstruct the last two attacking turns from UCI history, even on undo."""
    probe=b.copy(stack=4)
    rows=[]
    while len(probe.move_stack)>=2:
        probe.pop();probe.pop()
        rows.append(features(probe,s))
    return rows

def acceptance(b,m):
    """Largest material-taking reply, including an offer elsewhere on the board.
    This orders analysis. Only verified lines receive a compensation premium."""
    won=1 if b.is_en_passant(m) else VAL[b.piece_type_at(m.to_square) or 0]
    b.push(m)
    answer=None
    for r in b.generate_legal_captures():
        q=r.to_square
        value=VAL[b.piece_type_at(q) or 0]
        if value<=won:continue
        # Suppress routine equal swaps on defended squares.
        if b.is_attacked_by(not b.turn,q) and value<=won+VAL[b.piece_type_at(r.from_square)] and value>1:continue
        if answer is None or value-won>answer[0]:answer=(value-won,r)
    b.pop()
    return answer

def discover(b,existing):
    s=b.turn
    quiet=[];offers=[]
    for m in list(b.legal_moves):
        if m in existing:continue
        b.push(m)
        f=features(b,s)
        quality=f['pressure']+1.5*f['prep']+.8*activity(b,s)
        # "quiet" includes captures. Only threat construction is ranked.
        quiet.append((quality,m))
        b.pop()
        offer=acceptance(b,m)
        if offer:
            # Rook and queen offers get a reserved inspection slot only.
            offers.append((quality+min(5,offer[0]),m,offer[0]))
    quiet.sort(key=lambda r:-r[0]);offers.sort(key=lambda r:-r[0])
    new=[m for _,m in quiet[:1]]
    for condition in (lambda d:d>=4,lambda d:d>=1):
        for _,m,d in offers:
            if condition(d) and m not in new:
                new.append(m);break
    return new

def profile(b,pv,initial,history):
    """Evaluate the path through best defense. Return the evidence, not a move."""
    a=b.copy(stack=False)
    s=b.turn
    samples=[];debts=[]
    for ply,m in enumerate(pv[:11],1):
        a.push(m)
        if ply==1:first=structure(a,s)
        if ply%2==0:
            samples.append(structure(a,s))
        elif ply>=3:
            debts.append(max(0,initial['balance']-material(a,s)))
    if not samples:samples=[first]
    def avg(k):return mean(x[k] for x in samples)
    flow=avg('flow')-initial['flow']
    pressure=avg('pressure')
    force=.18*first['force']+.62*avg('force')+.20*samples[-1]['force']
    hot=sum(x['men']>=2 and x['pressure']>=12 for x in samples)
    net=sum(x['men']>=2 and x['flights']<=1 and x['ring']>=2 for x in samples)
    build=avg('prep')-initial['prep']
    keep=bool(history and max(x['pressure'] for x in history)>=10 and hot>=2)
    shelter=max(0,initial['shield']-avg('shield'))
    disturb=max(0,avg('rank')-initial['rank'])
    # Distinguish a brief exchange from a material deficit two turns later.
    debt=debts[0] if debts else 0
    lasting=min(debts[:2]) if len(debts)>=2 else 0
    late=max(debts[1:3],default=0)
    invested=max(debt,late)
    permitted=(avg('danger')<=pressure+6)
    support=sum((hot>=2,flow>=2,net>=1,shelter>=.6 or disturb>=.5,
                 build>=2 or keep,pressure>=17 and avg('men')>=2))
    if not permitted or len(samples)<2:support=0
    # The value of investment comes from residual activity through defense.
    evidence=max(0,min(1,(support-1)/3))
    dynamic=evidence*(max(0,flow)*4+max(0,force)*2+8*hot+5*net)
    investment=min(175,dynamic)*(1 if lasting else .72 if debt else .38 if late else 0)
    hunt=(3.3*force+3*build+6*net+7*shelter+6*disturb+8*keep)
    positional=4.5*flow+2*build+1.4*force+6*hot
    return dict(hunt=round(hunt,2),pos=round(positional,2),invest=round(investment,2),
                support=support,debt=debt,lasting=lasting,late=late,hot=hot,
                net=net,flow=round(flow,2),force=round(force,2),pressure=round(pressure,2),
                danger=round(avg('danger'),2),plies=len(pv[:11]))

def allowance(x):
    # An exceptional allowance needs both persistent pressure and a scarce defense.
    level=x['support']
    if level>=5 and x['hot']>=3 and x['gap']>=110 and x['lasting'] and x['force']>18:return 400
    if level>=4 and x['hot']>=2 and x['gap']>=60 and x['force']>=12:return 250
    if level>=3 and x['hot']>=2 and x['force']>=6:return 150
    if level>=2 and (x['flow']>=2 or x['hot']):return 100
    return 55

def preference(x,mode):
    hunt,pos,invest=x['hunt'],x['pos'],x['invest']
    difficult=min(35,max(0,x['gap']-25)*.22) if x['hot'] else 0
    if mode=='Hunter':return 1.55*hunt+.22*pos+.30*invest+difficult
    if mode=='Gambler':return .36*hunt+1.12*pos+1.7*invest+.65*difficult
    if mode=="Branch":return .6*hunt+.4*pos+.75*invest+difficult+x.get("robust",0)
    return hunt+.57*pos+1.08*invest+difficult

def pick(trace,mode,ceiling,maia=False):
    """Can be replayed with exactly the same PVs for a matched ablation."""
    rows=trace['rows'];best=trace['best'];top=rows[best]['score']
    if abs(top)>29000:return best
    result=best;value=0.
    for m,x in rows.items():
        if m==best or not x['verified']:continue
        cost=max(0,top-x['score'])
        cap=min(ceiling,allowance(x))
        if cost>cap or x['score']<min(top,-min(210,cap+20)):continue
        # Major investments with no credible attacking resources must stand on merit.
        if x['debt']>=2 and x['support']<2 and cost>20:continue
        if cost>55 and (x['force']<0 or x['danger']>x['pressure']+4):continue
        gain=preference(x,mode)-preference(rows[best],mode)
        if maia:gain+=x['human']-rows[best]['human']
        utility=gain-cost
        if utility>value:result=m;value=utility
    return result

class Inferno:
    def __init__(self,mode='Hybrid',use_maia=False,experiment=False):
        self.sf=self.pat=self.tal=self.scout=self.model=None
        self.mode=mode;self.risk=250;self.use_maia=use_maia
        self.trace={}
        self.failures=[]
        try:
            self.sf=run(os.getenv('HF_CORE',ROOT/'stockfish'/'stockfish-windows-x86-64-avx2.exe'))
            self.pat=run(os.getenv('HF_PAT',ROOT/'patricia_v3.exe'))
            self.scout=run(os.getenv('HF_ROD',ROOT/'scout.exe'))
            self.scout.configure({'Personality':'Amanda','UseBook':False})
            tal=ROOT/'CSTal-2.07-cst-absurd-AVX2.exe'
            path=os.getenv('HF_TAL',str(tal) if tal.exists() else '')
            if path:self.tal=run(path)
            if os.getenv('HF_MAIA') and (experiment or use_maia or not os.getenv('HF_NO_MODEL')):
                from human import Human
                self.model=Human(os.environ['HF_MAIA'])
                self.model.predict([c.Board()])
            self.reset(0)
        except Exception:
            self.close();raise

    def reset(self,tag):
        for e in (self.sf,self.pat,self.scout,self.tal):
            if e:e.game_key=tag

    def close(self):
        for e in (self.sf,self.pat,self.scout,self.tal):
            if not e:continue
            try:e.quit()
            except (u.EngineError,TimeoutError):e.close()

    def choose(self,b,seconds,update=lambda m:None,stop=lambda:False):
        start=time.monotonic()
        def left():return seconds+start-time.monotonic()
        self.trace={}
        moves=list(b.legal_moves)
        if len(moves)<2:return next(iter(moves),None)
        side=b.turn
        base=lines(self.sf,b,seconds*(.14 if seconds>=.145 else .78),min(3,len(moves)))
        if not base:return moves[0]
        anchor=next(iter(base));update(anchor)
        if seconds<.145 or stop() or cp(base[anchor],side)>29000:return anchor
        sources={'core':list(base)}
        for label,e,frac in [('pat',self.pat,.075),('scout',self.scout,.070),('tal',self.tal,.06)]:
            if e is None or stop() or left()<.045:continue
            try:
                e.timeout=1.5 if os.name=="nt" else .25
                if label=='pat':
                    sources[label]=list(lines(e,b,seconds*frac,2))
                else:
                    move=e.play(b,u.Limit(time=seconds*frac),game=e.game_key).move
                    if move and move in b.legal_moves:sources[label]=[move]
            except (TimeoutError,u.EngineError) as exc:
                # Quarantine a hung advisor. The core can still provide a legal move.
                self.failures.append((b.ply(),label,type(exc).__name__))
                e.close()
                setattr(self,label,None)
        pool=list(dict.fromkeys(m for group in sources.values() for m in group))
        sources['geometry']=discover(b,pool)
        pool.extend(sources['geometry'])
        if left()<.035 or stop():return anchor
        info=lines(self.sf,b,left()*.47,len(pool),pool)
        if not info or anchor not in info:return anchor
        lead=max(info,key=lambda m:cp(info[m],side))
        update(lead)
        top=cp(info[lead],side)
        if abs(top)>29000 or stop():return lead
        initial=structure(b,side)
        history=recent(b,side)
        rows={}
        for m,line in info.items():
            score=cp(line,side)
            if score<top-400 or score<min(-250,top):continue
            x=profile(b,line['pv'],initial,history)
            x.update(root=score,score=score,verified=m==lead,gap=0,human=0.,pv=[p.uci() for p in line['pv'][:11]])
            rows[m.uci()]=x
        best=lead.uci()
        # Allocate additional search to contenders selected by any of the profiles.
        def priority(key):
            x=rows[key]
            return max(preference(x,mode)-preference(rows[best],mode) for mode in MODES)+x['score']-top
        order=sorted((k for k in rows if k!=best),key=priority,reverse=True)
        finalists=[best]+order[:(3 if seconds>=.6 else 2)]
        checked={}
        reserve=.35 if self.model else .03
        if len(finalists)>1:
            per=left()*(1-reserve)/len(finalists)
            for key in finalists:
                if per<.004 or stop() or left()<per+.001:break
                a=b.copy(stack=10);m=a.push_uci(key)
                if a.is_game_over():continue
                replies=lines(self.sf,a,per*.8 if per>=.045 else per,min(2,a.legal_moves.count()))
                if not replies:continue
                reply= min(replies,key=lambda z:cp(replies[z],side))
                values=sorted(cp(r,side) for r in replies.values())
                x=rows[key]
                if self.mode=='Branch':
                    from branches import join
                    x.update(join(b,m,list(replies.values()),[cp(r,side) for r in replies.values()]))
                x['defense']=values[0]
                x['gap']=min(300,values[1]-values[0]) if len(values)>1 else 0
                # Conservative scoring and a separate evaluation of the defended plan.
                x['score']=min(x['score'],values[0])
                confirmed=profile(b,[m]+replies[reply]['pv'],initial,history)
                for field in ['hunt','pos','force','pressure','flow','invest']:
                    x[field]=round(.40*x[field]+.60*confirmed[field],2)
                x['support']=min(x['support'],confirmed['support'])
                x['hot']=min(x['hot'],confirmed['hot'])
                x['lasting']=min(x['lasting'],confirmed['lasting'])
                if x['support']<2:x['invest']=0
                x['verified']=True
                checked[key]=(a,reply)
                offer=acceptance(b,m)
                if offer and per>=.045 and offer[1]!=reply and left()>per*.20 and not stop():
                    detail=lines(self.sf,a,per*.20,1,[offer[1]])
                    if detail:
                        x['accept']=cp(next(iter(detail.values())),side)
                        x['score']=min(x['score'],x['accept'])
                if values[0]>29000:
                    update(m);return m
        # Do not migrate to a worse unverified root based on shallow PV disagreement.
        verified=[k for k in rows if rows[k]['verified']]
        best=max(verified,key=lambda k:rows[k]['score'])
        update(c.Move.from_uci(best))
        jobs=[]
        if self.model and len(checked)>1 and left()>.018 and not stop():
            probs=self.model.predict([v[0] for v in checked.values()])
            for (key,(a,reply)),dist in zip(checked.items(),probs):
                for r,p in dist[:2]:
                    if r!=reply and p>=.08:jobs.append((p,key,a,r))
            jobs.sort(key=lambda j:-j[0])
        examined=0
        for i,(p,key,a,r) in enumerate(jobs):
            if left()<.006 or stop():break
            a.push(r)
            if not a.is_game_over():
                duration=max(.003,(left()-.004)/(len(jobs)-i))
                v=self.sf.analyse(a,u.Limit(time=duration),game=self.sf.game_key)
                diff=cp(v,side)-rows[key]['defense']
                if 15<diff<=175:
                    rows[key]['human']=round(min(26,rows[key]['human']+.55*p*diff),2)
                examined+=1
            a.pop()
        self.trace=dict(rows=rows,best=best,examined=examined,anchor=anchor.uci(),
                        sources={k:[m.uci() for m in group] for k,group in sources.items()})
        selected=pick(self.trace,self.mode,self.risk,self.use_maia)
        self.trace['selected']=selected
        return c.Move.from_uci(selected)
