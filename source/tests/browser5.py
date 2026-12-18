import asyncio,time
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        ctx=await br.new_context(viewport={'width':393,'height':852},has_touch=True,is_mobile=True)
        pg=await ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)));ev=pg.evaluate
        await pg.goto('http://localhost:8377/');await pg.wait_for_function("window.__hf && __hf.Engine.state==='ready'",timeout=90000)
        await pg.wait_for_function("document.getElementById('net').textContent.includes('offline ready')",timeout=180000)
        await ev("__hf.setOpponent('gary')");await pg.wait_for_function("__hf.Engine.kind==='gary' && __hf.Engine.state==='ready'",timeout=60000)
        print('personality',await ev("JSON.stringify(__hf.Engine.personality)"),'workers',await ev("__hf.Engine.transports.length"))
        await ctx.set_offline(True);await pg.reload();await pg.wait_for_function("window.__hf && __hf.Engine.kind==='gary' && __hf.Engine.state==='ready'",timeout=60000)
        await ev("__hf.newGame('w');__hf.state.time=5")
        for mv in ['e2e4','g1f3','f1c4','d2d3','b1c3','c1g5','d1d2','h2h3']:
            if not await ev(f"__hf.board.isLegal(HFChess.parseUci('{mv}'))"):continue
            n=await ev("__hf.state.moves.length");await ev(f"__hf.play('{mv}')")
            await pg.wait_for_function(f"__hf.state.moves.length>={n+2} && !__hf.thinking",timeout=30000)
            print(mv,'->',await ev("__hf.state.moves[__hf.state.moves.length-1]"),await ev("__hf.state.info[__hf.state.moves.length].ms"),'ms |',await pg.inner_text('#why'))
        print('offline ok; errors',errs);await br.close()
asyncio.run(main())
