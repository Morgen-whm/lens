import asyncio, shutil
from playwright.async_api import async_playwright
EXT="/home/claude/viko-lite"; UD="/tmp/pw-profile8"; shutil.rmtree(UD, ignore_errors=True)
ARGS=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}", "--headless=new"]
async def until(fn, n=60, dt=250):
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
        await sw.evaluate("() => chrome.storage.local.set({settings:{apiKey:'sk-test', baseUrl:'http://localhost:8765'}})")
        panel = await ctx.new_page()
        panel.on("pageerror", lambda e: errors.append("panel:"+str(e)))
        panel.on("console", lambda m: errors.append("console:"+m.text) if m.type=="error" else None)
        panel.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
        await panel.set_viewport_size({"width":420,"height":2400})
        await panel.goto(f"chrome-extension://{ext_id}/sidepanel.html"); await panel.wait_for_timeout(800)
        print("tabs:", await panel.eval_on_selector_all(".tabs button","bs=>bs.map(b=>b.textContent)"))

        # ---------- keyword capture on a web page ----------
        page = await ctx.new_page()
        page.on("pageerror", lambda e: errors.append("page:"+str(e)))
        await page.goto("http://localhost:8765/page.html"); await page.wait_for_timeout(600)
        box = await page.locator("#kw1").bounding_box()
        await page.mouse.move(box["x"]+1, box["y"]+box["height"]/2); await page.mouse.down()
        await page.mouse.move(box["x"]+box["width"]-1, box["y"]+box["height"]/2, steps=5); await page.mouse.up()
        await page.wait_for_timeout(200)
        sel = await page.evaluate("getSelection().toString()")
        # button is right-aligned to selection end, 34px above
        await page.mouse.click(box["x"]+box["width"]-20, box["y"]-34+10)
        await page.wait_for_timeout(500)
        kws = await sw.evaluate("async () => (await chrome.storage.local.get('keywords')).keywords || []")
        print("selected:", sel, "| saved keywords:", [k["text"] for k in kws])
        # second: duplicate + another
        await page.mouse.move(box["x"]+1, box["y"]+box["height"]/2); await page.mouse.down()
        await page.mouse.move(box["x"]+box["width"]-1, box["y"]+box["height"]/2, steps=5); await page.mouse.up(); await page.wait_for_timeout(200)
        await page.mouse.click(box["x"]+box["width"]-20, box["y"]-24); await page.wait_for_timeout(400)
        await panel.evaluate("() => new Promise(r => chrome.runtime.sendMessage({type:'saveKeyword', text:'俯拍构图', pageUrl:'https://www.pinterest.com/x', pageTitle:'p'}, r))")
        await asyncio.sleep(3.5)
        kws = await sw.evaluate("async () => (await chrome.storage.local.get('keywords')).keywords || []")
        print("after classify:", [(k["text"], k["category"], k["en"], k["count"]) for k in kws])

        # ---------- reverse + variants ----------
        await panel.evaluate("() => new Promise(r => chrome.runtime.sendMessage({type:'capture', srcUrl:'http://localhost:8765/img/sample.jpg', pageUrl:'https://example.com/a', pageTitle:'木桌'}, r))")
        await panel.wait_for_timeout(1000)
        await panel.click("#btnReverse")
        await until(lambda: panel.input_value("#genPrompt"))
        await panel.wait_for_timeout(300)
        # +词 from dims
        await panel.locator("#dims [data-kw]").nth(1).click(); await panel.wait_for_timeout(400)
        await panel.click("#variantsBox summary")
        print("var dirs on:", await panel.eval_on_selector_all("#varDirs .chip.on","els=>els.map(e=>e.textContent.trim())"))
        await panel.click("#varDirs .chip:has-text('同体系系列图')")
        await panel.fill("#varExtra", "主体换成花瓶")
        await panel.click("#btnVariants")
        await until(lambda: panel.locator("#varList .var").count())
        print("variants:", await panel.locator("#varList .var").count(), "| first:", (await panel.locator("#varList .var-prompt").first.inner_text())[:40])
        await panel.click("#btnVarAll"); await panel.wait_for_timeout(300)
        print("batch count:", await panel.inner_text("#batchCount"), "| info:", await panel.inner_text("#batchInfo"))

        # ---------- product + wrap ----------
        await panel.click(".tabs button[data-tab=assets]")
        await panel.fill("#pName","黑色保温杯"); await panel.set_input_files("#pFiles", ["product.jpg"]); await panel.wait_for_timeout(600)
        await panel.click("#btnSaveProduct"); await panel.wait_for_timeout(400)
        await panel.click(".tabs button[data-tab=create]")
        await panel.click("#modeSeg button[data-mode=product]"); await panel.wait_for_timeout(200)
        print("batch badges in product mode:", await panel.locator("#batchList .tagx.accent").count())
        await panel.locator("#varList [data-var=editor]").first.click(); await panel.wait_for_timeout(200)
        ed = await panel.input_value("#genPrompt")
        print("editor wrapped:", "我的产品「黑色保温杯」" in ed and "一律换成我的产品" in ed)
        # save editor prompt to library, add editor to batch
        await panel.click("#btnSaveEditorPrompt"); await panel.wait_for_timeout(300)
        await panel.click("#btnBatchGo")
        await until(lambda: panel.evaluate("() => document.querySelector('#batchCount').textContent === ''"), n=40)
        print("batch after run:", repr(await panel.inner_text("#batchCount")), "| err:", repr(await panel.inner_text("#batchError")))
        await panel.click("#modeSeg button[data-mode=remake]")

        # ---------- deck ----------
        await panel.click(".tabs button[data-tab=inspire]"); await panel.wait_for_timeout(300)
        rows = await panel.eval_on_selector_all(".deck-row","rs=>rs.map(r=>r.querySelector('.deck-axis').childNodes[0].textContent+':'+(r.querySelector('.deck-card b')||{}).textContent)")
        print("deck:", rows)
        await panel.locator(".deck-row[data-axis=color] [data-deckact=lock]").click()
        locked = await panel.inner_text(".deck-row[data-axis=color] .deck-card b")
        for _ in range(3): await panel.click("#btnDeckAll")
        print("locked kept:", locked == await panel.inner_text(".deck-row[data-axis=color] .deck-card b"), locked)
        await panel.click("#btnDeckTemplate"); await panel.wait_for_timeout(100)
        print("template:", (await panel.inner_text("#deckPrompt"))[:70])
        await panel.click("#btnDeckAI"); await until(lambda: panel.evaluate("() => document.querySelector('#deckPrompt').textContent.startsWith('DECK')"))
        print("ai deck:", await panel.inner_text("#deckPrompt"))
        await panel.click("[data-deck=save]"); await panel.wait_for_timeout(200)
        await panel.select_option("#deckMulti","3"); await panel.click("#btnDeckMulti")
        await until(lambda: panel.evaluate("() => document.querySelector('#batchCount').textContent.includes('3')"))
        print("multi -> batch:", await panel.inner_text("#batchCount"))

        # ---------- wait tasks, save work ----------
        await until(lambda: panel.evaluate("() => document.querySelectorAll('#recent .mini [data-act=work]').length >= 2"), n=80)
        print("recent minis:", await panel.locator("#recent .mini").count(), "completed:", await panel.locator("#recent [data-act=work]").count())
        await panel.locator("#recent [data-act=work]").first.click()
        await until(lambda: sw.evaluate("async () => !!(await chrome.storage.local.get('worksRev')).worksRev"))
        await panel.wait_for_timeout(400)

        # ---------- assets ----------
        await panel.click(".tabs button[data-tab=assets]")
        await panel.click("#assetSeg button[data-a=works]"); await panel.wait_for_timeout(300)
        print("works:", await panel.inner_text("#wkCount"))
        await panel.click("#assetSeg button[data-a=prompts]"); await panel.wait_for_timeout(200)
        print("prompts:", await panel.inner_text("#prCount"), await panel.eval_on_selector_all(".pr b","bs=>bs.map(b=>b.textContent)"))
        await panel.click("#assetSeg button[data-a=keywords]"); await panel.wait_for_timeout(200)
        print("kw filter:", await panel.eval_on_selector_all("#kwFilter .chip","bs=>bs.map(b=>b.textContent)"))
        await panel.screenshot(path="v2_keywords.png", full_page=True)
        await panel.click("#assetSeg button[data-a=palettes]"); await panel.wait_for_timeout(200)
        print("palette section visible:", await panel.is_visible("#paletteList"))
        # settings text model
        await panel.click(".tabs button[data-tab=settings]")
        print("text model:", await panel.input_value("#sTextModel"), "selCapture:", await panel.is_checked("#sSelCapture"))
        # screenshots
        await panel.click(".tabs button[data-tab=create]"); await panel.wait_for_timeout(300)
        await panel.screenshot(path="v2_create.png", full_page=True)
        await panel.click(".tabs button[data-tab=inspire]"); await panel.wait_for_timeout(200)
        await panel.screenshot(path="v2_inspire.png", full_page=True)
        await panel.click(".tabs button[data-tab=assets]"); await panel.click("#assetSeg button[data-a=works]"); await panel.wait_for_timeout(200)
        await panel.screenshot(path="v2_works.png", full_page=True)
        print("ERRORS:", errors)
        await ctx.close()
asyncio.run(main())
