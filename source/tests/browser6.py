import asyncio,time,sys,re
from playwright.async_api import async_playwright
URL=sys.argv[1] if len(sys.argv)>1 else 'http://localhost:8377/'
ok=True
def check(n,c,e=''):
    global ok;ok=ok and bool(c);print(('PASS ' if c else 'FAIL ')+n,e)
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        ctx=await br.new_context(viewport={'width':393,'height':852},device_scale_factor=2,has_touch=True,is_mobile=True)
        pg=await ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)));ev=pg.evaluate
        async def ready(kind):await pg.wait_for_function(f"window.__hf && __hf.Engine.kind==='{kind}' && __hf.Engine.state==='ready'",timeout=120000)
        async def settle(n):await pg.wait_for_function(f"__hf.state.moves.length>={n} && !__hf.thinking",timeout=60000)
        await pg.goto(URL);await pg.wait_for_function("window.__hf && __hf.Engine.state==='ready'",timeout=120000)
        await pg.wait_for_function("document.getElementById('net').textContent.includes('offline ready')",timeout=240000)
        v=await ev("document.getElementById('ver').textContent||''");sw=await ev("navigator.serviceWorker.controller&&navigator.serviceWorker.controller.scriptURL")
        await ev("__hf.setOpponent('gary')");await ready('gary')
        check('version 1.3.0 served',await ev("(async()=>{const r=await caches.keys();return r.join(',')})()")=='hellfire-mobile-1.3.0',await ev("(async()=>(await caches.keys()).join(','))()"))
        check('book off by default',await ev("__hf.state.garyBook")==False and not await pg.locator('#garyBook').is_checked())
        per=await ev("__hf.Engine.personality");check('bundled Kama2 loaded, 45 settings',per['options']==45 and '(success)' in per['confirm'] and await ev("__hf.kamaSource")=='bundled',per['confirm'])
        # book off: first engine move is a real search, not a book move
        await ev("__hf.newGame('w');__hf.state.time=3");await ev("__hf.play('e2e4')");await settle(2)
        inf=await ev("__hf.state.info[2]")
        check('book off: move 1 is searched by Kama2',not inf.get('book') and 2500<=inf.get('search',0)<=3000,f"reply {await ev('__hf.state.moves[1]')} search {inf.get('search')} ms depth {inf.get('depth')} wall {inf['ms']} ms")
        check('search time shown in move list',re.search(r'\d+\.\ds',await pg.inner_text('#moves')) is not None,await pg.inner_text('#moves'))
        check('search time shown in move note','Searched' in await pg.inner_text('#why') or 'searched' in await pg.inner_text('#why'),await pg.inner_text('#why'))
        # book on: opening move comes from the book
        await pg.locator('#bSet').tap();await pg.locator('#garyBook').check();await pg.locator('#sSet [data-close]').last.tap()
        await ev("__hf.newGame('w')");await ev("__hf.play('e2e4')");await settle(2)
        inf=await ev("__hf.state.info[2]");check('book on: reply is an instant book move',inf.get('book')==True and inf['ms']<1000,f"reply {await ev('__hf.state.moves[1]')} {inf}")
        check('book shown in move list','book' in await pg.inner_text('#moves'))
        # reset to Kama2 after importing something else
        await ev("__hf.setKama('setoption name OwnAttack value 100\\n','imported')");await ready('gary')
        check('imported file in use',await ev("__hf.Engine.personality.options")==1 and await ev("__hf.kamaSource")=='imported')
        await pg.locator('#bSet').tap();await pg.locator('#kamaReset').tap()
        await pg.wait_for_function("__hf.Engine.state==='ready' && __hf.Engine.personality && __hf.Engine.personality.options===45",timeout=60000)
        check('Reset to Kama2 restores the bundled 45 settings',await ev("__hf.kamaSource")=='bundled',await pg.inner_text('#kamaState'))
        await pg.locator('#garyBook').uncheck();await pg.screenshot(path='tests/shot_v13_settings.png');await pg.locator('#sSet [data-close]').last.tap()
        # offline, book off persists, Gary plays and reports search time
        await ctx.set_offline(True);await pg.reload();await ready('gary')
        check('offline reload keeps Gary, book off, bundled Kama2',await ev("__hf.state.garyBook")==False and await ev("__hf.Engine.personality.options")==45)
        await ev("__hf.newGame('w');__hf.state.time=2");await ev("__hf.play('d2d4')");await settle(2)
        inf=await ev("__hf.state.info[2]");check('offline: searched reply with time',not inf.get('book') and 1500<=inf.get('search',0)<=2000,f"{await ev('__hf.state.moves[1]')} search {inf.get('search')} ms depth {inf.get('depth')}")
        await ev("__hf.setOpponent('blaze')");await ready('blaze');await ev("__hf.play('c2c4')");await settle(4)
        inf=await ev("__hf.state.info[4]");check('offline: Blaze shows its search time too',inf.get('search') and 'Searched' in await pg.inner_text('#why'),f"{inf.get('search')} ms")
        await ctx.set_offline(False);await pg.screenshot(path='tests/shot_v13.png')
        check('no page errors',not errs,errs[:3]);await br.close()
    print('ALL PASS' if ok else 'SOME FAILED')
asyncio.run(main())
