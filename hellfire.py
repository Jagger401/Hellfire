"""Time-bounded UCI adapter for Arena. All downstream searches run serially."""
import os,sys,threading,time
import chess
from inferno import Inferno,MODES,LIMITS
DEFAULT='Hybrid'
DEFAULT_RISK=250

def send(*args):
    print(*args,flush=True)

def allocation(words,side):
    def read(k,default):
        return int(words[words.index(k)+1]) if k in words else default
    prefix='w' if side else 'b'
    remaining=read(prefix+'time',150000)
    request=read('movetime',remaining/max(1,read('movestogo',30))+.70*read(prefix+'inc',0))
    return max(.001,min(5000,request,.50*remaining)/1000)

class Session:
    def __init__(self):
        self.engine=None
        self.lock=threading.Lock()
        self.game=0
        self.mode=DEFAULT
        self.risk=DEFAULT_RISK
        self.maia=False
    def prepare(self):
        with self.lock:
            if self.engine is None:
                self.engine=Inferno()
                send('info string Scout active, ABSURD',bool(self.engine.tal),'Maia loaded',bool(self.engine.model))
        return self.engine
    def option(self,words):
        if 'value' not in words:return
        index=words.index('value')
        name=' '.join(words[2:index]).lower()
        value=' '.join(words[index+1:]).lower()
        if name=='personality' and value.title() in MODES+("Scout",):self.mode=value.title()
        if name=='riskceiling' and value in map(str,LIMITS):self.risk=int(value)
        if name=='usemaia':
            self.maia=value=='true' and bool(os.getenv('HF_MAIA'))
            if value=='true' and not self.maia:send('info string Maia unavailable. Set HF_MAIA in the full installation.')

class Task:
    def __init__(self,session,b,seconds,previous,infinite):
        self.lock=threading.Lock()
        self.done=threading.Event()
        self.move=next(iter(b.legal_moves),None)
        deadline=time.monotonic()+seconds
        # Start the deadline before waiting for initialization or a stopped worker.
        self.timer=threading.Timer(max(.001,seconds-min(.125,.13*seconds)),self.finish)
        self.timer.daemon=True
        if not infinite:self.timer.start()
        game,mode,risk,maia=session.game,session.mode,session.risk,session.maia
        def work():
            try:
                if previous:previous.thread.join()
                if self.done.is_set():return
                e=session.prepare()
                if self.done.is_set():return
                e.reset(game);e.mode=mode;e.risk=risk;e.use_maia=maia
                if mode=="Scout" and e.scout and not b.is_game_over():
                    from chess.engine import Limit
                    e.scout.timeout=1.5
                    choice=e.scout.play(b,Limit(time=max(.001,(deadline-time.monotonic())*.81)),game=game).move
                    if choice in b.legal_moves:self.update(choice)
                    return
                previous_errors=len(e.failures)
                self.update(e.choose(b,max(.001,(deadline-time.monotonic())*.86),self.update,self.done.is_set))
                for ply,advisor,error in e.failures[previous_errors:]:
                    send('info string disabled advisor',advisor,error,'at ply',ply)
            except Exception as ex:
                send('info string search error',repr(ex))
            finally:
                if not infinite:self.finish()
        self.thread=threading.Thread(target=work)
        self.thread.start()
    def update(self,m):
        with self.lock:
            if m:self.move=m
    def finish(self):
        with self.lock:
            if self.done.is_set():return
            self.done.set()
            self.timer.cancel()
            send('bestmove',self.move.uci() if self.move else '0000')

def main():
    b=chess.Board();task=None;s=Session()
    try:
        for line in sys.stdin:
            w=line.strip().split()
            if not w:continue
            cmd=w[0]
            if cmd=='uci':
                send('id name HELLFIRE 0.3')
                send('id author Project HELLFIRE')
                send('option name Personality type combo default',DEFAULT,'var Hunter var Gambler var Hybrid var Scout')
                send('option name RiskCeiling type combo default',DEFAULT_RISK,'var 55 var 100 var 150 var 250 var 400')
                if os.getenv('HF_MAIA'):send('option name UseMaia type check default false')
                send('uciok')
            elif cmd=='setoption':s.option(w)
            elif cmd=='isready':
                s.prepare();send('readyok')
            elif cmd=='ucinewgame':s.game+=1
            elif cmd=='position':
                idx=w.index('moves') if 'moves' in w else len(w)
                b=chess.Board() if w[1]=='startpos' else chess.Board(' '.join(w[2:idx]))
                for m in w[idx+1:]:b.push_uci(m)
            elif cmd=='go':
                if task:task.finish()
                task=Task(s,b.copy(),allocation(w,b.turn),task,'infinite' in w)
            elif cmd=='stop' and task:task.finish()
            elif cmd=='quit':break
    finally:
        # A cancelled asyncio child can leave non-daemon event loop threads
        # under Wine. Bound teardown independently of the search watchdog.
        if os.name=='nt':
            def emergency_exit():
                if s.engine:
                    for child in (s.engine.sf,s.engine.pat,s.engine.scout,s.engine.tal):
                        if child:
                            try:child.close()
                            except Exception:pass
                os._exit(2)
            guard=threading.Timer(3,emergency_exit)
            guard.daemon=True
            guard.start()
        if task:task.finish();task.thread.join()
        if s.engine:s.engine.close()

if __name__=='__main__':
    main()
    if os.name=='nt':os._exit(0)
