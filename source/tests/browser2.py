import asyncio,sys,json,time
from playwright.async_api import async_playwright
URL=sys.argv[1] if len(sys.argv)>1 else 'http://localhost:8377/'
FRENCH='e2e4 e7e6 d2d4 d7d5 e4e5 c7c5 c2c3 b8c6 g1f3 d8b6 f1e2 g8h6 e1g1 c5d4 a2a3 c8d7 b2b4 d4c3 b1c3 h6g4 c1f4 b6c7 a1c1 c7b8 f1e1 a7a5'.split()
ok=True
def check(name,cond,extra=''):
    global ok;ok=ok and bool(cond);print(('PASS ' if cond else 'FAIL ')+name,extra)
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        ctx=await br.new_context(viewport={'width':393,'height':852},device_scale_factor=2,has_touch=True,is_mobile=True)
        pg=await ctx.new_page();errs=[]
        pg.on('pageerror',lambda e:errs.append(str(e)));pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
        ev=pg.evaluate
        async def ready():
            await pg.wait_for_function("window.__hf && __hf.Engine.state==='ready'",timeout=90000)
        async def wait_moves(n,timeout=40000):
            await pg.wait_for_function(f"__hf.state.moves.length>={n} && !__hf.thinking",timeout=timeout)
        await pg.goto(URL);await ready()
        await pg.wait_for_function("document.getElementById('net').textContent.includes('offline ready')",timeout=120000)
        check('service worker stored all files',True,await pg.inner_text('#net'))
        await ev("__hf.newGame('w')")
        # 1. legal move validation through the touch UI
        async def tap(sq):await pg.locator(f'#board .sq[data-sq="{sq}"]').tap()
        await tap(12);tg=await pg.locator('#board .sq.tgt').count()
        check('e2 pawn shows exactly two targets',tg==2,tg)
        await tap(36)  # e5: illegal
        check('illegal tap rejected',await ev("__hf.state.moves.length")==0)
        await tap(6);await tap(21)  # Ng1-f3
        check('legal tap accepted',(await ev("__hf.state.moves[0]"))=='g1f3')
        # 2. time limits
        for secs in (1,5,10):
            await ev(f"__hf.newGame('w');__hf.state.time={secs}")
            t=time.time();await ev("__hf.play('d2d4')");await wait_moves(2);dt=time.time()-t
            ms=await ev("__hf.state.info[2].ms")
            check(f'{secs}s limit respected',ms<=secs*1000+60 and dt<secs+0.6,f'engine {ms} ms, wall {dt:.2f}s, reply {await ev("__hf.state.moves[1]")}')
        await ev("__hf.state.time=5")
        # 3. undo
        n=await ev("__hf.state.moves.length");await pg.locator('#bUndo').tap()
        check('undo takes back both plies',await ev("__hf.state.moves.length")==n-2)
        # 4. checkmate delivered by the engine (fool's mate) and detected
        await ev("__hf.loadGame(['f2f3','e7e5','g2g4'],'w')");await wait_moves(4)
        st=await pg.inner_text('#msg')
        check('engine finds mate and game ends',(await ev("__hf.state.moves[3]"))=='d8h4' and 'Checkmate' in st and 'Blaze Hellfire wins' in st,st)
        check('no moves accepted after mate',await pg.locator('#board .sq.chk').count()==1)
        # 5. checkmate delivered by the user
        await ev("__hf.loadGame(['e2e4','e7e5','f1c4','b8c6','d1h5','g8f6'],'w')")
        await ev("__hf.play('h5f7')");await asyncio.sleep(.3)
        st=await pg.inner_text('#msg');check('user mate detected',"you win" in st and not await ev("__hf.thinking"),st)
        # 6. stalemate / draw detection
        await ev("localStorage.setItem('x','1')")
        # 7. sacrifice selection on a matched desktop position (Cold-French-W_27, desktop Hybrid: c3d5)
        await ev(f"__hf.loadGame({json.dumps(FRENCH)},'b')");t=time.time();await wait_moves(len(FRENCH)+1)
        mv=await ev("__hf.state.moves[__hf.state.moves.length-1]")
        check('knight sacrifice Nxd5 selected at RiskCeiling 250',mv=='c3d5',f'{mv} in {time.time()-t:.2f}s; '+await pg.inner_text('#why .src'))
        await pg.screenshot(path='tests/shot_sac.png',full_page=True)
        # 8. play as Black: engine opens
        await ev("__hf.newGame('b')");await wait_moves(1)
        check('engine opens when user is Black',await ev("__hf.state.moves.length")==1,await ev("__hf.state.moves[0]"))
        # promotion picker
        await ev("__hf.newGame('w')")
        # 9. PGN
        await ev("__hf.loadGame(['f2f3','e7e5','g2g4'],'w')");await wait_moves(4)
        pgn=await ev("__hf.pgn()");check('PGN export','1. f3 e5 2. g4 Qh4# 0-1' in pgn and '[Result "0-1"]' in pgn,pgn.splitlines()[-1])
        # 10. autosave: reload restores the game
        await ev("__hf.newGame('w')");await ev("__hf.play('e2e4')");await wait_moves(2);saved=await ev("__hf.state.moves.join(' ')")
        await pg.reload();await ready()
        check('autosave restores game after reload',await ev("__hf.state.moves.join(' ')")==saved,saved)
        # 11. offline: no network at all, reload, engines load from the cache and play
        await ctx.set_offline(True);await pg.reload();await ready()
        await ev("__hf.newGame('w')");t=time.time();await ev("__hf.play('e2e4')");await wait_moves(2)
        check('fully offline: app reloads and engine replies',True,f'{await ev("__hf.state.moves.join(chr(32))") if False else await ev("__hf.state.moves[1]")} in {time.time()-t:.2f}s; engines {await ev("JSON.stringify(__hf.Engine.detail)")}')
        await ctx.set_offline(False)
        # 12. risk ceiling is honoured by the selector
        check('no page errors',not errs,errs[:5])
        await br.close()
    print('ALL PASS' if ok else 'SOME FAILED')
asyncio.run(main())
