import asyncio,time
from playwright.async_api import async_playwright
ok=True
def check(n,c,e=''):
    global ok;ok=ok and bool(c);print(('PASS ' if c else 'FAIL ')+n,e)
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        ctx=await br.new_context(viewport={'width':393,'height':852},device_scale_factor=2,has_touch=True,is_mobile=True)
        pg=await ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
        ev=pg.evaluate
        async def settle(n):await pg.wait_for_function(f"__hf.state.moves.length>={n} && !__hf.thinking",timeout=40000)
        async def tap(sq):await pg.locator(f'#board .sq[data-sq="{sq}"]').tap()
        await pg.goto('http://localhost:8377/');await pg.wait_for_function("window.__hf && __hf.Engine.state==='ready'",timeout=90000)
        await ev("__hf.newGame('w');__hf.state.time=1")
        # Make move at the start: engine takes White, keeps it
        await pg.locator('#bGo').tap();await settle(1)
        check('make move: engine plays White first',await ev("__hf.state.moves.length")==1 and await ev("__hf.state.side")=='b')
        await tap(52);await tap(36);await settle(3)   # e7e5 by hand, engine answers as White
        check('engine keeps White after my Black move',await ev("__hf.state.moves.length")==3,await ev("__hf.state.moves.join(' ')"))
        # now Black to move: Make move -> engine takes Black and keeps it
        await pg.locator('#bGo').tap();await settle(4)
        check('make move on Black turn: engine plays Black',await ev("__hf.state.side")=='w' and await ev("__hf.state.moves.length")==4)
        mv=await ev("(()=>{const b=__hf.board;const m=b.legalMoves()[0];return HFChess.uci(m)})()")
        await ev(f"__hf.play('{mv}')");await settle(6)
        check('engine keeps Black after my White move',await ev("__hf.state.moves.length")==6)
        # Edit mode: move both sides by hand, engine silent
        await ev("__hf.newGame('w')");await pg.locator('#bEdit').tap()
        await tap(12);await tap(28);await tap(52);await tap(36);await tap(6);await tap(21);await asyncio.sleep(1.5)
        check('edit mode: both sides moved by hand, no engine reply',await ev("__hf.state.moves.join(' ')")=='e2e4 e7e5 g1f3' and not await ev("__hf.thinking"))
        await pg.locator('#bUndo').tap();check('edit undo takes one ply',await ev("__hf.state.moves.length")==2)
        await pg.locator('#bGo').tap();await settle(3)
        check('make move from edit mode: engine takes side to move',await ev("__hf.state.edit")==False and await ev("__hf.state.side")=='b')
        await pg.screenshot(path='tests/shot_v11.png')
        check('no page errors',not errs,errs[:3]);await br.close()
    print('ALL PASS' if ok else 'SOME FAILED')
asyncio.run(main())
