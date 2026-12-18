import asyncio,time,json
from playwright.async_api import async_playwright
FIX=open('/home/claude/src/rodent/rodent-iv/personalities/tal.txt').read()  # test fixture only; never shipped as Kama2
ok=True
def check(n,c,e=''):
    global ok;ok=ok and bool(c);print(('PASS ' if c else 'FAIL ')+n,e)
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        ctx=await br.new_context(viewport={'width':393,'height':852},device_scale_factor=2,has_touch=True,is_mobile=True)
        pg=await ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
        ev=pg.evaluate
        async def state(s,t=90000):await pg.wait_for_function(f"window.__hf && __hf.Engine.state==='{s}'",timeout=t)
        async def settle(n):await pg.wait_for_function(f"__hf.state.moves.length>={n} && !__hf.thinking",timeout=60000)
        await pg.goto('http://localhost:8377/');await state('ready')
        await pg.wait_for_function("document.getElementById('net').textContent.includes('offline ready')",timeout=180000)
        check('default opponent is Blaze with three workers',await ev("__hf.Engine.kind")=='blaze' and await ev("__hf.Engine.transports.length")==3)
        await ev("__hf.newGame('w');__hf.state.time=1");await ev("__hf.setKama('','imported')");await ev("__hf.setOpponent('gary')");await state('error')
        check('Gary without Kama2 file refuses to play (no substitute)','Kama2' in await pg.inner_text('#msg'),await pg.inner_text('#msg'))
        await ev("__hf.play('e2e4')");await asyncio.sleep(1.5)
        check('no engine move without the file',await ev("__hf.state.moves.length")==1)
        await ev(f"__hf.setKama({json.dumps(FIX)})");await state('ready');await settle(2)
        check('only Rodent loaded for Gary (one worker)',await ev("__hf.Engine.transports.length")==1 and await ev("__hf.Engine.inferno")==None)
        per=await ev("JSON.stringify(__hf.Engine.personality)");check('Rodent confirms the personality file it read','(success)' in per,per)
        check('Gary replies with a legal move',await ev("__hf.state.moves.length")==2,await ev("__hf.state.moves.join(' ')")+' | '+await pg.inner_text('#why'))
        # legality across a short game, and latency at 1 s and 5 s
        for secs in (1,5):
            await ev(f"__hf.state.time={secs}")
            mv=await ev("HFChess.uci(__hf.board.legalMoves()[3])");n=await ev("__hf.state.moves.length")
            t=time.time();await ev(f"__hf.play('{mv}')");await settle(n+2);dt=time.time()-t
            ms=await ev("__hf.state.info[__hf.state.moves.length].ms")
            check(f'Gary latency within {secs}s',ms<=secs*1000+50,f'{ms} ms (wall {dt:.2f}s) reply {await ev("__hf.state.moves[__hf.state.moves.length-1]")}')
        await ev("__hf.state.time=1")
        legal=True
        for i in range(6):
            if await ev("__hf.board.status().over"):break
            n=await ev("__hf.state.moves.length");mv=await ev("HFChess.uci(__hf.board.legalMoves()[0])")
            await ev(f"__hf.play('{mv}')");await pg.wait_for_function(f"(__hf.state.moves.length>={n+2} || __hf.board.status().over) && !__hf.thinking",timeout=60000)
        replay=await ev("(()=>{const b=new HFChess.Board();try{for(const u of __hf.state.moves)b.pushUci(u);return true}catch(e){return String(e)}})()")
        check('every move of the Gary game is legal on replay',replay==True,f'{replay} {await ev("__hf.state.moves.join(String.fromCharCode(32))")}')
        pgn=await ev("__hf.pgn()");check('PGN names Gary Rod','Gary Rod (Rodent IV 0.33, Kama2' in pgn)
        over=await ev("__hf.board.status().reason||''");print('     game state:',over or 'in progress')
        await ev("__hf.newGame('w')");await ev("__hf.play('d2d4')");await settle(2);await ev("__hf.play('c2c4')");await settle(4)
        await pg.locator('#bUndo').tap();check('undo works with Gary',await ev("__hf.state.moves.length")==2)
        saved=await ev("__hf.state.moves.join(' ')")
        # offline reload with Gary selected
        await ctx.set_offline(True);await pg.reload();await state('ready')
        check('offline reload: Gary and Kama2 file restored, game restored',await ev("__hf.Engine.kind")=='gary' and await ev("__hf.state.moves.join(' ')")==saved)
        n=await ev("__hf.state.moves.length");mv=await ev("HFChess.uci(__hf.board.legalMoves()[0])");await ev(f"__hf.play('{mv}')");await settle(n+2)
        check('offline: Gary replies',True,await ev("__hf.state.moves[__hf.state.moves.length-1]"))
        await ev("__hf.setOpponent('blaze')");await state('ready')
        check('offline switch back to Blaze: Rodent unloaded, Hybrid loaded',await ev("__hf.Engine.transports.length")==3 and await ev("__hf.Engine.rodent")==None)
        n=await ev("__hf.state.moves.length");mv=await ev("HFChess.uci(__hf.board.legalMoves()[0])");await ev(f"__hf.play('{mv}')");await settle(n+2)
        check('offline: Blaze replies in the same game',await ev("__hf.state.moves.length")==n+2,await ev("JSON.stringify(__hf.state.info[__hf.state.moves.length])+' '+document.getElementById('why').innerText.slice(-90)"))
        await ctx.set_offline(False)
        await pg.locator('#bSet').tap();await pg.screenshot(path='tests/shot_v12.png')
        check('no page errors',not errs,errs[:3]);await br.close()
    print('ALL PASS' if ok else 'SOME FAILED')
asyncio.run(main())
