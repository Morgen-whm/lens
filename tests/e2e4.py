import asyncio, shutil
from playwright.async_api import async_playwright
EXT="/home/claude/viko-lite"; UD="/tmp/pw-profile4"; shutil.rmtree(UD, ignore_errors=True)
ARGS=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}", "--headless=new"]
async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(UD, headless=True, executable_path="/usr/bin/google-chrome", args=ARGS)
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker")
        ext_id = sw.url.split("/")[2]
        await asyncio.sleep(1)
        await sw.evaluate("""async () => { await chrome.storage.local.remove('reverseHistoryImported'); await chrome.storage.local.set({capture:{id:'cap_old',status:'ready',dataUrl:'data:image/jpeg;base64,AAAA',thumb:'data:image/jpeg;base64,AAAA',pageTitle:'旧的反推',reverse:{type:'海报',prompt_en:'old prompt',dimensions:{}},reverseModel:'gemini-3.5-flash',reverseStatus:'done',reverseAt:1700000000000}}); }""")
        await ctx.close()
        ctx = await p.chromium.launch_persistent_context(UD, headless=True, executable_path="/usr/bin/google-chrome", args=ARGS)
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker")
        await asyncio.sleep(1.5)
        panel = await ctx.new_page(); await panel.goto(f"chrome-extension://{ext_id}/sidepanel.html"); await panel.wait_for_timeout(800)
        await panel.click(".tabs button[data-tab=history]"); await panel.wait_for_timeout(300)
        print("imported:", await panel.inner_text("#revCount"), "|", (await panel.inner_text("#revList")).replace("\n"," "))
        await ctx.close()
asyncio.run(main())
