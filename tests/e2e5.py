import asyncio, shutil
from playwright.async_api import async_playwright
EXT="/home/claude/viko-lite"; UD="/tmp/pw-profile5"; shutil.rmtree(UD, ignore_errors=True)
ARGS=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}", "--headless=new"]
async def wait_prompt(panel):
    for _ in range(40):
        if await panel.input_value("#genPrompt"): return
        await panel.wait_for_timeout(250)
async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(UD, headless=True, executable_path="/usr/bin/google-chrome", args=ARGS)
        errors=[]
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker")
        ext_id = sw.url.split("/")[2]
        # simulate v1.2 user: modelsVersion 2, ratio 3:4 saved
        await sw.evaluate("() => chrome.storage.local.set({settings:{apiKey:'sk-test', baseUrl:'http://localhost:8765', modelsVersion:2, ratio:'3:4', genModel:'gpt-image-2.6-flare', reverseModel:'gemini-4-argon'}})")
        panel = await ctx.new_page()
        panel.on("pageerror", lambda e: errors.append("panel:"+str(e)))
        panel.on("console", lambda m: errors.append("console:"+m.text) if m.type=="error" else None)
        await panel.set_viewport_size({"width":420,"height":1700})
        await panel.goto(f"chrome-extension://{ext_id}/sidepanel.html"); await panel.wait_for_timeout(700)
        st = await sw.evaluate("async () => (await chrome.storage.local.get('settings')).settings")
        print("migrated ratio:", st["ratio"], "v", st["modelsVersion"], "flare qualities:", st["genModels"][0].get("qualities"))
        print("ratio opts (no capture):", (await panel.eval_on_selector_all("#ratio option","os=>os.map(o=>o.textContent)"))[:3], "quality:", await panel.input_value("#quality"))
        await panel.evaluate("() => new Promise(r => chrome.runtime.sendMessage({type:'capture', srcUrl:'http://localhost:8765/img/sample.jpg', pageUrl:'https://example.com/a', pageTitle:'竖图'}, r))")
        await panel.wait_for_timeout(1200)
        print("ratio after 900x1200 capture:", await panel.eval_on_selector("#ratio","s=>s.options[s.selectedIndex].textContent"))
        await panel.click("#btnReverse"); await wait_prompt(panel)
        print("dims:", await panel.eval_on_selector_all("#dims .dim b, #dims .dim-type","els=>els.map(e=>e.textContent)"))
        await panel.click("#btnGenerate"); await panel.wait_for_timeout(500)
        # nano banana: no quality
        await panel.select_option("#genModel","gemini-nano-banana-2.1"); await panel.wait_for_timeout(200)
        print("nano quality disabled:", await panel.is_disabled("#quality"), "ratio:", await panel.eval_on_selector("#ratio","s=>s.options[s.selectedIndex].textContent"))
        await panel.click("#btnGenerate"); await panel.wait_for_timeout(500)
        # square capture -> 1:1
        await panel.evaluate("() => new Promise(r => chrome.runtime.sendMessage({type:'capture', srcUrl:'http://localhost:8765/img/product.jpg', pageTitle:'方图'}, r))")
        await panel.wait_for_timeout(1200)
        print("ratio after square:", await panel.eval_on_selector("#ratio","s=>s.options[s.selectedIndex].textContent"))
        # manual override persists
        await panel.select_option("#genModel","gpt-image-2.6-flare"); await panel.select_option("#ratio","16:9"); await panel.select_option("#quality","max")
        await panel.click("#btnGenerate"); await panel.wait_for_timeout(500)
        # old-format record display via history load
        await panel.click(".tabs button[data-tab=history]"); await panel.wait_for_timeout(300)
        await panel.locator(".rev").nth(0).locator("[data-ract=detail]").click(); await panel.wait_for_timeout(200)
        print("history dims:", await panel.eval_on_selector_all(".rev-detail .dim b","els=>els.map(e=>e.textContent)"))
        await panel.click(".tabs button[data-tab=create]"); await panel.wait_for_timeout(200)
        # restore ratio auto so screenshot looks typical
        await panel.screenshot(path="create3.png", full_page=True)
        print("ERRORS:", errors)
        await ctx.close()
asyncio.run(main())
