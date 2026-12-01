import asyncio, shutil, os, sys, json
from playwright.async_api import async_playwright
EXT="/home/claude/lens"; UD="/tmp/pw-p12"; shutil.rmtree(UD, ignore_errors=True)
ARGS=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}", "--headless=new"]
LANG = sys.argv[1] if len(sys.argv)>1 else "en"
SCAN = """() => {
  const out = new Set();
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) { const n = w.currentNode; const p = n.parentElement;
    if (!p || p.closest('[data-raw],textarea,script,style')) continue;
    if (/[\\u4e00-\\u9fff]/.test(n.nodeValue)) out.add(n.nodeValue.trim().slice(0,90)); }
  document.querySelectorAll('[placeholder],[title],optgroup[label]').forEach(e => ['placeholder','title','label'].forEach(a => { const v = e.getAttribute(a); if (v && /[\\u4e00-\\u9fff]/.test(v)) out.add('@'+a+': '+v.slice(0,90)); }));
  return [...out];
}"""
async def until(fn, n=80, dt=250):
    for _ in range(n):
        v = await fn()
        if v: return v
        await asyncio.sleep(dt/1000)
async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(UD, headless=True, executable_path="/usr/bin/google-chrome", args=ARGS)
        errors=[]
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker")
        ext_id = sw.url.split("/")[2]
        await sw.evaluate("(l) => chrome.storage.local.set({settings:{uiLang:l, apiKey:'k', googleKey:'g-key', openaiKey:'sk-openai', googleBase:'http://localhost:8765', openaiBase:'http://localhost:8765', baseUrl:'http://localhost:8765'}})", LANG)
        panel = await ctx.new_page(); panel.set_default_timeout(8000)
        panel.on("pageerror", lambda e: errors.append("panel:"+str(e)))
        panel.on("console", lambda m: errors.append("console:"+m.text) if m.type=="error" else None)
        panel.on("dialog", lambda d: (errors.append("dialog:"+d.message), asyncio.ensure_future(d.accept())))
        await panel.set_viewport_size({"width":420,"height":1600})
        await panel.goto(f"chrome-extension://{ext_id}/sidepanel.html"); await panel.wait_for_timeout(800)
        found = {}
        async def scan(tag):
            print("scan", tag, flush=True)
            try:
                res = await asyncio.wait_for(panel.evaluate(SCAN), 8)
            except asyncio.TimeoutError:
                cdp = await ctx.new_cdp_session(panel)
                fut = asyncio.get_event_loop().create_future()
                cdp.on("Debugger.paused", lambda e: fut.done() or fut.set_result(e))
                await cdp.send("Debugger.enable"); await cdp.send("Debugger.pause")
                try:
                    e = await asyncio.wait_for(fut, 5)
                    for f in e["callFrames"][:15]: print("  at", f["functionName"], f["url"].split("/")[-1], f["location"]["lineNumber"]+1, flush=True)
                except asyncio.TimeoutError: print("  no pause", flush=True)
                raise SystemExit(1)
            for s in res: found.setdefault(s, tag)
        await scan("initial")
        await panel.evaluate("() => new Promise(r => chrome.runtime.sendMessage({type:'capture', srcUrl:'http://localhost:8765/img/sample.jpg', pageUrl:'https://x.com/a', pageTitle:'t'}, r))")
        await panel.wait_for_timeout(1200)
        await panel.click("#btnReverse"); await until(lambda: panel.input_value("#genPrompt"))
        await panel.wait_for_timeout(500); await scan("reversed")
        await panel.screenshot(path=f"i18n_create_{LANG}.png", full_page=True)
        await panel.click("#variantsBox summary"); await panel.click("#btnVariants"); await panel.wait_for_timeout(2500); await scan("variants")
        await panel.click("#btnGenerate"); await panel.wait_for_timeout(3000); await scan("generated")
        await panel.click("#btnRevToBatch"); await panel.wait_for_timeout(300); await scan("batch")
        await panel.click("#btnSaveRevPrompt"); await panel.wait_for_timeout(300)
        for tab in ["video","inspire","assets","history","settings"]:
            await panel.click(f"nav.tabs button[data-tab={tab}]"); await panel.wait_for_timeout(600)
            # open sub-tabs inside a tab
            subs = await panel.eval_on_selector_all(f"#tab-{tab} .subtabs button, #tab-{tab} [data-sub]", "bs=>bs.length")
            for i in range(subs):
                try:
                    await panel.locator(f"#tab-{tab} .subtabs button, #tab-{tab} [data-sub]").nth(i).click(timeout=1000); await panel.wait_for_timeout(300); await scan(tab+f"#{i}")
                except Exception: pass
            await scan(tab)
            await panel.screenshot(path=f"i18n_{tab}_{LANG}.png", full_page=True)
        # context menu titles
        print("residual CJK:", len(found))
        for s, tag in found.items(): print(f"  [{tag}] {s}")
        print("errors:", errors[:10])
        await ctx.close()
asyncio.run(main())
