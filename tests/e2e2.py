import asyncio, json, os, shutil
from playwright.async_api import async_playwright
EXT="/home/claude/viko-lite"
UD="/tmp/pw-profile2"; shutil.rmtree(UD, ignore_errors=True)
DL="/tmp/pw-dl2"; shutil.rmtree(DL, ignore_errors=True); os.makedirs(DL)
OLD = {"apiKey":"sk-test","baseUrl":"http://localhost:8765","reverseModel":"gemini-3.5-flash","genModel":"gpt-image-2","resolution":"4k",
  "reverseModels":[{"id":"gemini-3.5-flash","label":"old","format":"gemini"},{"id":"gpt-5.1","label":"old","format":"openai"},{"id":"my-custom-vision","label":"我加的","format":"openai"}],
  "genModels":[{"id":"gpt-image-2","label":"old","ratios":["1:1"],"resolutions":["1k"],"maxRefs":15},{"id":"my-custom-img","label":"我加的","ratios":["1:1"],"resolutions":[],"maxRefs":2}]}
async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(UD, headless=True, executable_path="/usr/bin/google-chrome",
            accept_downloads=True, downloads_path=DL,
            args=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}", "--headless=new"])
        errors=[]
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker")
        ext_id = sw.url.split("/")[2]
        await sw.evaluate("s => chrome.storage.local.set({settings: s})", OLD)
        page = await ctx.new_page(); await page.goto("http://localhost:8765/page.html"); await page.wait_for_timeout(600)
        await sw.evaluate("""() => new Promise(r => chrome.runtime.onMessage.dispatch ? r() : r())""")
        panel = await ctx.new_page()
        panel.on("pageerror", lambda e: errors.append("panel:"+str(e)))
        panel.on("console", lambda m: errors.append("console:"+m.text) if m.type=="error" else None)
        await panel.set_viewport_size({"width":420,"height":1500})
        await panel.goto(f"chrome-extension://{ext_id}/sidepanel.html"); await panel.wait_for_timeout(800)
        st = await sw.evaluate("async () => (await chrome.storage.local.get('settings')).settings")
        print("MIGRATED version", st.get("modelsVersion"), "reverse:", [m["id"] for m in st["reverseModels"]], "gen:", [m["id"] for m in st["genModels"]], "sel:", st["reverseModel"], st["genModel"])
        print("genModel select:", await panel.input_value("#genModel"), "res:", await panel.input_value("#resolution"), "opts:", await panel.eval_on_selector_all("#resolution option","os=>os.map(o=>o.value)"))
        # capture via message from panel (drop path)
        await panel.evaluate("""() => new Promise(r => chrome.runtime.sendMessage({type:'capture', srcUrl:'http://localhost:8765/img/sample.jpg', pageTitle:'t'}, r))""")
        await panel.wait_for_timeout(1200)
        await panel.click(".tabs button[data-tab=create]")
        await panel.click("#btnReverse")
        for _ in range(40):
            if await panel.input_value("#genPrompt"): break
            await panel.wait_for_timeout(250)
        # kling with ref (upload path) ; grok text-only (no res) ; muse with ref ; grok with ref (upload)
        await panel.check("#remakeUseRef")
        for model in ["kling-v4-image","grok-imagine-2.0-ext","muse-image-ext"]:
            await panel.select_option("#genModel", model); await panel.wait_for_timeout(150)
            print(model, "res disabled:", await panel.is_disabled("#resolution"), "res:", await panel.input_value("#resolution"), "| refInfo:", await panel.inner_text("#refInfo"))
            await panel.click("#btnGenerate"); await panel.wait_for_timeout(700)
        await panel.uncheck("#remakeUseRef")
        await panel.select_option("#genModel", "grok-imagine-2.0-ext"); await panel.click("#btnGenerate"); await panel.wait_for_timeout(500)
        # second kling with same ref -> should hit upload cache
        await panel.check("#remakeUseRef")
        await panel.select_option("#genModel", "kling-v4-image"); await panel.click("#btnGenerate"); await panel.wait_for_timeout(500)
        # reverse with GPT (openai format)
        await panel.select_option("#reverseModel","gpt-6.2-sol"); await panel.click("#btnReverse"); await panel.wait_for_timeout(1500)
        await panel.wait_for_timeout(500)
        print("reverse gpt err:", repr(await panel.inner_text("#reverseError")), "| prompt:", (await panel.input_value("#genPrompt"))[:40])
        # sync models
        await panel.click(".tabs button[data-tab=settings]")
        await panel.click("#btnSyncModels"); await panel.wait_for_timeout(800)
        print("SYNC vision:", await panel.eval_on_selector_all("#syncVision .sync-item","els=>els.map(e=>e.innerText.replace(/\\n/g,' '))"))
        print("SYNC image:", await panel.eval_on_selector_all("#syncImage .sync-item","els=>els.map(e=>e.innerText.replace(/\\n/g,' '))"))
        await panel.click("#syncImage [data-id='gpt-image-2.7-flare']"); await panel.wait_for_timeout(300)
        await panel.click("#syncImage [data-id='mystery-image-9']"); await panel.wait_for_timeout(300)
        await panel.click("#syncVision [data-id='gpt-6.2-sol']") if await panel.query_selector("#syncVision [data-id='gpt-6.2-sol']") else None
        st = await sw.evaluate("async () => (await chrome.storage.local.get('settings')).settings")
        print("after add gen:", [(m["id"], m.get("resolutions"), m.get("maxRefs")) for m in st["genModels"][-3:]])
        await panel.screenshot(path="sync.png", full_page=True)
        for i in range(15):
            await panel.wait_for_timeout(1500)
            tasks = await sw.evaluate("async () => (await chrome.storage.local.get('tasks')).tasks")
            if all(t['status'] in ('completed','failed') for t in tasks) and all(t['files'] or t['status']=='failed' for t in tasks): break
        for t in tasks: print("TASK", t['model'], t['resolution'], t['status'], t.get('error'), len(t.get('files') or []))
        await panel.click(".tabs button[data-tab=create]"); await panel.wait_for_timeout(300)
        await panel.screenshot(path="create2.png", full_page=True)
        print("ERRORS:", errors)
        await ctx.close()
asyncio.run(main())
