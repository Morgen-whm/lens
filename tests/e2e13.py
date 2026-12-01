import asyncio, shutil
from playwright.async_api import async_playwright
EXT="/home/claude/lens"; UD="/tmp/pw-p13"; shutil.rmtree(UD, ignore_errors=True)
ARGS=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}", "--headless=new"]
async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(UD, headless=True, executable_path="/usr/bin/google-chrome", args=ARGS)
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker")
        ext_id = sw.url.split("/")[2]
        # 全新安装：浏览器语言是英文 → 默认英文
        panel = await ctx.new_page(); panel.set_default_timeout(8000)
        await panel.set_viewport_size({"width":400,"height":900})
        await panel.goto(f"chrome-extension://{ext_id}/sidepanel.html"); await panel.wait_for_timeout(800)
        print("fresh install tabs:", (await panel.inner_text("nav.tabs")).replace("\n"," "))
        print("key banner:", await panel.inner_text("#keyWarning"))
        await panel.click("nav.tabs button[data-tab=settings]")
        await panel.click("#uiLangSeg button[data-ui=zh]"); await panel.wait_for_timeout(1200)
        print("after switch to zh:", (await panel.inner_text("nav.tabs")).replace("\n"," "))
        print("prompt-lang toggle visible (zh):", await panel.is_visible("#sLang"))
        await panel.click("nav.tabs button[data-tab=settings]")
        await panel.click("#uiLangSeg button[data-ui=en]"); await panel.wait_for_timeout(1200)
        print("after switch to en:", (await panel.inner_text("nav.tabs")).replace("\n"," "))
        print("prompt-lang toggle visible (en):", await panel.is_visible("#sLang"))
        st = await sw.evaluate("async () => (await chrome.storage.local.get('settings')).settings.uiLang")
        print("stored:", st)
        await panel.click("nav.tabs button[data-tab=settings]"); await panel.wait_for_timeout(300)
        await panel.screenshot(path="i18n_settings_top_en.png")
        await ctx.close()
asyncio.run(main())
