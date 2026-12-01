import asyncio, shutil, base64
from playwright.async_api import async_playwright
EXT="/home/claude/viko-lite"; UD="/tmp/pw-profile6"; shutil.rmtree(UD, ignore_errors=True)
ARGS=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}", "--headless=new"]
async def wait_val(panel, sel, cond, n=40):
    for _ in range(n):
        v = await panel.input_value(sel)
        if cond(v): return v
        await panel.wait_for_timeout(250)
async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(UD, headless=True, executable_path="/usr/bin/google-chrome", args=ARGS)
        errors=[]
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker")
        ext_id = sw.url.split("/")[2]
        await sw.evaluate("() => chrome.storage.local.set({settings:{apiKey:'sk-test', baseUrl:'http://localhost:8765'}})")
        menus = await sw.evaluate("() => new Promise(r => chrome.contextMenus.update('pose-image', {}, () => r(chrome.runtime.lastError ? 'missing' : 'ok')))")
        print("pose context menu:", menus)
        panel = await ctx.new_page()
        panel.on("pageerror", lambda e: errors.append("panel:"+str(e)))
        panel.on("console", lambda m: errors.append("console:"+m.text) if m.type=="error" else None)
        dialogs=[]
        async def on_dialog(d):
            dialogs.append(d.message)
            await d.accept("日系暖木色卡" if d.type=="prompt" else None)
        panel.on("dialog", lambda d: asyncio.ensure_future(on_dialog(d)))
        await panel.set_viewport_size({"width":420,"height":1900})
        await panel.goto(f"chrome-extension://{ext_id}/sidepanel.html"); await panel.wait_for_timeout(700)
        await panel.evaluate("() => new Promise(r => chrome.runtime.sendMessage({type:'capture', srcUrl:'http://localhost:8765/img/sample.jpg', pageUrl:'https://www.pinterest.com/pin/1/', pageTitle:'木桌马克杯'}, r))")
        await panel.wait_for_timeout(1000)
        await panel.click("#btnReverse"); await wait_val(panel, "#genPrompt", bool)
        await panel.wait_for_timeout(300)
        print("swatch roles:", await panel.eval_on_selector_all("#palette .role","els=>els.map(e=>e.textContent)"))
        await panel.click("#btnSavePalette"); await panel.wait_for_timeout(500)
        # palette ref
        await panel.check("#usePalette"); await panel.wait_for_timeout(200)
        print("palette options:", await panel.eval_on_selector_all("#paletteSelect option","os=>os.map(o=>o.textContent)"))
        # pose via setPose message (simulates right-click)
        await panel.evaluate("() => new Promise(r => chrome.runtime.sendMessage({type:'setPose', srcUrl:'http://localhost:8765/img/pose.jpg', pageTitle:'挥手姿势'}, r))")
        for _ in range(30):
            st = await panel.inner_text("#poseStatus")
            if "已解析" in st or "失败" in st: break
            await panel.wait_for_timeout(250)
        print("usePose auto-checked:", await panel.is_checked("#usePose"), "| status:", st, "| desc:", (await panel.inner_text("#poseDesc"))[:40])
        print("refInfo:", (await panel.inner_text("#refInfo")).replace("\n"," / "))
        await panel.screenshot(path="enhance.png", full_page=True)
        # generate: line-art pose + palette (english)
        await panel.click("#btnGenerate"); await panel.wait_for_timeout(1500)
        # zh + raw pose with product mode
        await panel.click("#promptLangSeg button[data-lang=zh]"); await panel.wait_for_timeout(200)
        await panel.select_option("#poseSendMode","raw")
        await panel.select_option("#genModel","seedream-5-5")
        await panel.click("#btnGenerate"); await panel.wait_for_timeout(1500)
        # none mode
        await panel.select_option("#poseSendMode","none"); await panel.uncheck("#usePalette")
        await panel.click("#btnGenerate"); await panel.wait_for_timeout(1500)
        # palette library
        await panel.click(".tabs button[data-tab=assets]"); await panel.click("#assetSeg button[data-a=palettes]"); await panel.wait_for_timeout(300)
        print("palette lib:", (await panel.inner_text("#paletteList"))[:80].replace("\n"," | "))
        await panel.screenshot(path="pal_lib.png", full_page=True)
        await panel.click("[data-pal=use]"); await panel.wait_for_timeout(300)
        print("after use: checked", await panel.is_checked("#usePalette"), "select:", await panel.eval_on_selector("#paletteSelect","s=>s.options[s.selectedIndex].textContent"))
        print("dialogs:", dialogs)
        print("ERRORS:", errors)
        await ctx.close()
asyncio.run(main())
