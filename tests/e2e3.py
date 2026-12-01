import asyncio, os, shutil
from playwright.async_api import async_playwright
EXT="/home/claude/viko-lite"
UD="/tmp/pw-profile3"; shutil.rmtree(UD, ignore_errors=True)
async def wait_prompt(panel, prefix=""):
    for _ in range(40):
        v = await panel.input_value("#genPrompt")
        if v and v.startswith(prefix): return v
        await panel.wait_for_timeout(250)
async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(UD, headless=True, executable_path="/usr/bin/google-chrome",
            args=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}", "--headless=new"])
        errors=[]
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker")
        ext_id = sw.url.split("/")[2]
        await sw.evaluate("() => chrome.storage.local.set({settings:{apiKey:'sk-test', baseUrl:'http://localhost:8765'}})")
        panel = await ctx.new_page()
        panel.on("pageerror", lambda e: errors.append("panel:"+str(e)))
        panel.on("console", lambda m: errors.append("console:"+m.text) if m.type=="error" else None)
        await panel.set_viewport_size({"width":420,"height":1400})
        await panel.goto(f"chrome-extension://{ext_id}/sidepanel.html"); await panel.wait_for_timeout(600)
        async def capture(url, title):
            await panel.evaluate("([u,t]) => new Promise(r => chrome.runtime.sendMessage({type:'capture', srcUrl:u, pageUrl:'https://www.pinterest.com/pin/123/', pageTitle:t}, r))", [url, title])
            await panel.wait_for_timeout(1000)
        await capture("http://localhost:8765/img/sample.jpg", "日系马克杯灵感")
        await panel.click("#btnReverse"); await wait_prompt(panel)
        await capture("http://localhost:8765/img/product.jpg", "黑色杯子")
        await panel.select_option("#reverseModel","gpt-6.2-sol")
        await panel.click("#btnReverse"); await wait_prompt(panel, "GPT")
        await panel.wait_for_timeout(500)
        await panel.click(".tabs button[data-tab=history]"); await panel.wait_for_timeout(500)
        print("count:", await panel.inner_text("#revCount"), "cards:", await panel.locator(".rev").count())
        await panel.fill("#revSearch", "GPT says"); await panel.wait_for_timeout(200)
        print("search GPT:", await panel.inner_text("#revCount"))
        await panel.fill("#revSearch", "pinterest 日系"); await panel.wait_for_timeout(200)
        print("search multi:", await panel.inner_text("#revCount"))
        await panel.fill("#revSearch", ""); await panel.wait_for_timeout(200)
        # open detail on second (older) card
        await panel.locator(".rev").nth(1).locator("[data-ract=detail]").click(); await panel.wait_for_timeout(300)
        await panel.screenshot(path="rev_history.png", full_page=True)
        # load older into create
        await panel.locator(".rev").nth(1).locator("[data-ract=load]").click(); await panel.wait_for_timeout(800)
        print("after load -> prompt:", (await panel.input_value("#genPrompt"))[:50], "| source:", await panel.inner_text("#refSource"))
        cap = await sw.evaluate("async () => (await chrome.storage.local.get('capture')).capture")
        print("capture restored dataUrl len:", len(cap.get("dataUrl","")), cap["reverseStatus"])
        # generate from restored to make sure it works
        await panel.click("#btnGenerate"); await panel.wait_for_timeout(600)
        # delete newest
        await panel.click(".tabs button[data-tab=history]"); await panel.wait_for_timeout(300)
        await panel.locator(".rev").nth(0).locator("[data-ract=delete]").click(); await panel.wait_for_timeout(600)
        print("after delete:", await panel.inner_text("#revCount"))
        imgs = await panel.evaluate("""() => new Promise(r => { const q = indexedDB.open('fantui'); q.onsuccess = () => { const t = q.result.transaction(['images','reverses']); const a = t.objectStore('images').count(); const b = t.objectStore('reverses').count(); t.oncomplete = () => r([a.result, b.result]); }; })""")
        print("idb images/reverses:", imgs)
        # persists across reload
        await panel.reload(); await panel.wait_for_timeout(800)
        await panel.click(".tabs button[data-tab=history]"); await panel.wait_for_timeout(300)
        print("after reload:", await panel.inner_text("#revCount"))
        panel.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
        await panel.click("#btnClearRev"); await panel.wait_for_timeout(600)
        print("after clear:", await panel.inner_text("#revCount"), await panel.inner_text("#revList"))
        await panel.click("#histSeg button[data-h=gen]"); await panel.wait_for_timeout(200)
        print("gen seg tasks:", await panel.locator("#history .task").count())
        print("ERRORS:", errors)
        await ctx.close()
asyncio.run(main())
