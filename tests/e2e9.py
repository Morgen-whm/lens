import asyncio, shutil
from playwright.async_api import async_playwright
EXT="/home/claude/viko-lite"; UD="/tmp/pw-profile9"; shutil.rmtree(UD, ignore_errors=True)
ARGS=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}", "--headless=new", "--autoplay-policy=no-user-gesture-required"]
async def until(fn, n=80, dt=250):
    for _ in range(n):
        v = await fn()
        if v: return v
        await asyncio.sleep(dt/1000)
async def vstate(sw):
    return await sw.evaluate("async () => { const v=(await chrome.storage.local.get('video')).video; if(!v) return null; return {status:v.status, step:v.step, err:v.error, frames:(v.frames||[]).length, fileUrl:v.fileUrl, method:v.frameMethod, dur:v.duration, src:v.source, note:v.fullNote, rs:v.reverseStatus, re:v.reverseError, mode:v.reverse&&v.reverse.mode}; }")
async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(UD, headless=True, executable_path="/usr/bin/google-chrome", args=ARGS, viewport={"width":1100,"height":800})
        errors=[]
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker")
        ext_id = sw.url.split("/")[2]
        # simulate an existing v2.0 user (models v3) to test migration
        await sw.evaluate("() => chrome.storage.local.set({settings:{apiKey:'sk-test', baseUrl:'http://localhost:8765', modelsVersion:3, reverseModel:'gemini-4-argon', reverseModels:[{id:'gemini-3.8-flash',format:'gemini'},{id:'gemini-4-argon',format:'gemini'}]}})")
        panel = await ctx.new_page()
        panel.on("pageerror", lambda e: errors.append("panel:"+str(e)))
        panel.on("console", lambda m: errors.append("console:"+m.text) if m.type=="error" else None)
        panel.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
        await panel.set_viewport_size({"width":420,"height":2200})
        await panel.goto(f"chrome-extension://{ext_id}/sidepanel.html"); await panel.wait_for_timeout(800)
        st = await sw.evaluate("async () => (await chrome.storage.local.get('settings')).settings")
        print("migrated reverse models:", [m["id"] for m in st["reverseModels"]], "| reverseModel kept:", st["reverseModel"], "| videoModel:", st.get("videoModel"))
        await panel.click(".tabs button[data-tab=video]")
        print("video model options:", await panel.eval_on_selector_all("#videoModel option","os=>os.map(o=>o.value)"), "selected:", await panel.input_value("#videoModel"))

        async def web_test(url, label):
            page = await ctx.new_page()
            page.on("pageerror", lambda e: errors.append("page:"+str(e)))
            await page.goto(url); await page.wait_for_timeout(1500)
            await page.bring_to_front()
            box = await page.locator("#v").bounding_box()
            await page.mouse.move(box["x"]+box["width"]/2, box["y"]+box["height"]/2); await page.wait_for_timeout(400)
            await page.mouse.click(box["x"]+box["width"]-40, box["y"]+22)
            v = await until(lambda: (lambda s: s if s and s["status"] in ("ready","error") else None) if False else _ready(sw), n=120)
            print(label, "->", v)
            await page.screenshot(path=f"vid_{label}.png")
            return page
        global _ready
        async def _ready(sw):
            s = await vstate(sw)
            return s if s and s["status"] in ("ready","error") else None
        await web_test("http://localhost:8765/video_same.html", "same-origin")
        await panel.bring_to_front()
        await panel.click("#btnVidReverse")
        r = await until(lambda: (lambda: None)() or _rev(sw), n=80)
        print("reverse same-origin:", r)
        print("frames in panel:", await panel.locator("#vidFrames .frame").count(), "| shots:", await panel.locator("#vidShots .shot").count(), "| script visible:", await panel.is_visible("#vidScriptBox"))
        print("summary:", (await panel.inner_text("#vidSummary")).replace("\n"," / "))
        await panel.screenshot(path="vid_panel_result.png", full_page=True)

        await web_test("http://127.0.0.1:8765/video_cross.html", "cross-origin")
        await web_test("http://localhost:8765/video_blob.html", "blob")
        await panel.bring_to_front()
        await panel.click("#btnVidReverse")
        print("reverse blob:", await until(lambda: _rev(sw), n=80))

        # local file upload in panel
        await panel.set_input_files("#vidFile", "clip.webm")
        print("local file:", await until(lambda: _ready(sw), n=120))
        await panel.click("#btnVidReverse")
        print("reverse local:", await until(lambda: _rev(sw), n=80))
        # URL import
        await panel.fill("#vidUrl", "http://localhost:8765/vid/clip.mp4"); await panel.click("#btnVidUrl")
        await asyncio.sleep(1)
        print("url import:", await until(lambda: _ready(sw), n=120))
        # m3u8 rejected
        await panel.fill("#vidUrl", "https://x.com/a.m3u8"); await panel.click("#btnVidUrl"); await panel.wait_for_timeout(200)
        print("m3u8 msg:", (await panel.inner_text("#vidError"))[:30])
        # frame -> image reverse
        await panel.locator("#vidFrames .frame").nth(2).click(); await panel.wait_for_timeout(100)
        await panel.click("#vidFrames [data-fm=reverse]"); await panel.wait_for_timeout(1500)
        cap = await sw.evaluate("async () => { const c=(await chrome.storage.local.get('capture')).capture; return c && {status:c.status, title:c.pageTitle, w:c.width}; }")
        print("frame -> capture:", cap, "| active tab:", await panel.eval_on_selector(".tabs button.active","b=>b.textContent"))
        # history
        await panel.click(".tabs button[data-tab=history]"); await panel.click("#histSeg button[data-h=video]"); await panel.wait_for_timeout(300)
        print("video history:", await panel.inner_text("#vrevCount"))
        await panel.screenshot(path="vid_history.png", full_page=True)
        await panel.locator("#vrevList [data-vr=load]").first.click(); await panel.wait_for_timeout(400)
        print("loaded from history:", await vstate(sw))
        print("ERRORS:", errors)
        await ctx.close()
async def _rev(sw):
    s = await vstate(sw)
    return s if s and s["rs"] in ("done","error") else None
asyncio.run(main())
