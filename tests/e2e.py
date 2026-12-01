import asyncio, json, os, shutil, sys
from playwright.async_api import async_playwright
EXT="/home/claude/viko-lite"
UD="/tmp/pw-profile"; shutil.rmtree(UD, ignore_errors=True)
DL="/tmp/pw-dl"; shutil.rmtree(DL, ignore_errors=True); os.makedirs(DL)

async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(UD, headless=True,
            executable_path="/usr/bin/google-chrome", accept_downloads=True, downloads_path=DL,
            args=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}", "--headless=new"], viewport={"width":1200,"height":900})
        errors=[]
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker")
        ext_id = sw.url.split("/")[2]; print("ext", ext_id)
        sw_logs=[]
        # settings: point base URL to mock
        await sw.evaluate("""async () => { await chrome.storage.local.set({settings:{apiKey:'sk-test', baseUrl:'http://localhost:8765'}}); }""")

        # ---- content script hover ----
        page = await ctx.new_page()
        page.on("pageerror", lambda e: errors.append("page:"+str(e)))
        await page.goto("http://localhost:8765/page.html")
        await page.wait_for_timeout(800)
        await page.mouse.move(200, 400)
        await page.wait_for_timeout(400)
        await page.screenshot(path="hover.png")
        # click the button inside closed shadow root: compute position by screenshot? use coordinates: button near top-right of img
        box = await page.locator("#pic").bounding_box()
        # button placed at top=r.top+10, right edge r.right-10
        await page.mouse.move(box["x"]+box["width"]-40, box["y"]+22)
        await page.mouse.down(); await page.mouse.up()
        await page.wait_for_timeout(1500)
        cap = await sw.evaluate("async () => (await chrome.storage.local.get('capture')).capture")
        print("capture after click:", None if not cap else {k:(v if k not in ('dataUrl','thumb') else len(v)) for k,v in cap.items() if k!='palette'}, "palette:", cap and cap.get('palette'))
        await page.screenshot(path="after_click.png")

        # ---- side panel as tab ----
        panel = await ctx.new_page()
        panel.on("pageerror", lambda e: errors.append("panel:"+str(e)))
        panel.on("console", lambda m: errors.append("console:"+m.text) if m.type=="error" else None)
        await panel.set_viewport_size({"width":420,"height":1600})
        await panel.goto(f"chrome-extension://{ext_id}/sidepanel.html")
        await panel.wait_for_timeout(800)
        await panel.click("#btnReverse")
        await panel.wait_for_function("document.querySelector('#genPrompt').value.length>0", timeout=10000)
        print("remake prompt:", await panel.input_value("#genPrompt"))
        await panel.screenshot(path="panel_reverse.png", full_page=True)

        # remake generate with 2 images, ref on
        await panel.check("#remakeUseRef")
        await panel.select_option("#count","2")
        await panel.click("#btnGenerate")
        await panel.wait_for_timeout(500)

        # ---- add product ----
        await panel.click(".tabs button[data-tab=products]")
        await panel.fill("#pName","黑色保温杯")
        await panel.fill("#pDesc","磨砂黑杯身")
        await panel.set_input_files("#pFiles", ["product.jpg","product.jpg"])
        await panel.wait_for_timeout(800)
        await panel.click("#btnSaveProduct")
        await panel.wait_for_timeout(500)
        await panel.click("[data-pact=use]")
        await panel.wait_for_timeout(500)
        print("product prompt:", await panel.input_value("#genPrompt"))
        print("refInfo:", await panel.inner_text("#refInfo"))
        await panel.select_option("#genModel","seedream-5-5")
        await panel.wait_for_timeout(200)
        print("seedream res options:", await panel.eval_on_selector_all("#resolution option","os=>os.map(o=>o.value)"), "selected", await panel.input_value("#resolution"))
        await panel.select_option("#count","1")
        await panel.click("#btnGenerate")
        # failing task
        await panel.fill("#genPrompt","FAIL test")
        await panel.select_option("#genModel","gemini-nano-banana-2.1")
        await panel.click("#btnGenerate")
        # wait for completions (poll 4s * 2)
        for i in range(20):
            await panel.wait_for_timeout(1500)
            tasks = await sw.evaluate("async () => (await chrome.storage.local.get('tasks')).tasks")
            sts=[t['status'] for t in tasks]
            if all(s in ('completed','failed') for s in sts) and all((t['files'] or t['status']=='failed') for t in tasks): break
        for t in tasks: print("TASK", t['model'], t['status'], t.get('error'), t.get('files'), t['urls'])
        await panel.wait_for_timeout(1500)
        await panel.screenshot(path="panel_results.png", full_page=True)
        await panel.click(".tabs button[data-tab=history]"); await panel.wait_for_timeout(300)
        await panel.screenshot(path="panel_history.png", full_page=True)
        await panel.click(".tabs button[data-tab=settings]"); await panel.wait_for_timeout(300)
        await panel.screenshot(path="panel_settings.png", full_page=True)
        await panel.click(".tabs button[data-tab=products]"); await panel.wait_for_timeout(300)
        await panel.screenshot(path="panel_products.png", full_page=True)
        print("ERRORS:", errors)
        await ctx.close()
    print("downloads:", os.listdir(DL))
asyncio.run(main())
