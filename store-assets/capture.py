import asyncio, shutil, base64, json, time
from playwright.async_api import async_playwright
EXT="/home/claude/lens"; UD="/tmp/pw-show"; shutil.rmtree(UD, ignore_errors=True)
ARGS=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}", "--headless=new", "--lang=en-US"]
b64 = lambda f: "data:image/jpeg;base64," + base64.b64encode(open(f,"rb").read()).decode()
async def until(fn, n=80, dt=250):
    for _ in range(n):
        v = await fn()
        if v: return v
        await asyncio.sleep(dt/1000)
async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(UD, headless=True, executable_path="/usr/bin/google-chrome", args=ARGS, device_scale_factor=2)
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker")
        ext = sw.url.split("/")[2]
        now = int(time.time()*1000)
        products=[{"id":"prod_1","name":"Terra Tumbler","desc":"Matte white steel body, dark green lid, small TERRA wordmark","images":[{"dataUrl":b64("art/product.jpg"),"thumb":b64("art/product.jpg")}],"updated":now}]
        kws=[{"id":f"k{i}","text":t,"en":t,"zh":t,"category":c,"classified":True,"count":4,"created":now-i*1000,"sources":[{"url":"https://example.com/journal","title":"Still Life Journal"}]} for i,(t,c) in enumerate([
            ("japandi minimal","style"),("soft window light","color"),("oat beige palette","color"),("ribbed ceramic vase","subject"),("low horizon","composition"),("shallow depth of field","composition"),("film grain","style"),("steam rising","motion")])]
        pals=[{"id":"pal1","name":"Oak & Oat","colors":[{"hex":"#ebdcc7"},{"hex":"#a0795a"},{"hex":"#f6f4ee"},{"hex":"#6f8c62"}],"created":now},
              {"id":"pal2","name":"Sage Study","colors":[{"hex":"#dfe7dc"},{"hex":"#8d9a7c"},{"hex":"#3f5a40"},{"hex":"#e7ece2"}],"created":now-1},
              {"id":"pal3","name":"Clay Rose","colors":[{"hex":"#f2dcd6"},{"hex":"#b98576"},{"hex":"#7a3f36"},{"hex":"#f6ece8"}],"created":now-2}]
        await sw.evaluate("(d) => chrome.storage.local.set(d)", {"settings":{"uiLang":"en","apiKey":"k","googleKey":"AIza-demo","openaiKey":"sk-demo","baseUrl":"http://localhost:8766","count":4,"resolution":"2k"},
            "products":products,"keywords":kws,"palettes":pals})

        # ---- 网页 + 悬浮按钮 ----
        page = await ctx.new_page()
        await page.set_viewport_size({"width":860,"height":720})
        await page.goto("http://localhost:8766/site"); await page.wait_for_timeout(800)
        box = await page.locator("#hero").bounding_box()
        await page.mouse.move(box["x"]+box["width"]*0.5, box["y"]+box["height"]*0.4); await page.wait_for_timeout(600)
        await page.screenshot(path="shots2/site_hover.png")

        panel = await ctx.new_page()
        await panel.set_viewport_size({"width":400,"height":760})
        async def vshot(name, sel=None, offset=0):
            if sel:
                await panel.evaluate("""([sel, off]) => { const el = document.querySelector(sel); const hd = document.querySelector('header.top');
                  window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - hd.offsetHeight - 10 + off); }""", [sel, offset])
            else:
                await panel.evaluate("() => window.scrollTo(0,0)")
            await panel.wait_for_timeout(250)
            await panel.screenshot(path=f"shots2/{name}.png")
        await panel.goto(f"chrome-extension://{ext}/sidepanel.html"); await panel.wait_for_timeout(800)
        await panel.evaluate("() => new Promise(r => chrome.runtime.sendMessage({type:'capture', srcUrl:'http://localhost:8766/img/ref.jpg', pageUrl:'http://localhost:8766/site', pageTitle:'Still Life Journal'}, r))")
        await panel.wait_for_timeout(1200)
        await panel.click("#btnReverse"); await until(lambda: panel.input_value("#genPrompt")); await panel.wait_for_timeout(500)
        await vshot("p_reverse_top")
        await vshot("p_reverse_dims", "#tab-create section.card:nth-of-type(2)")

        # ---- 套用到产品 + 生成 4 张 ----
        await panel.click("text=Apply to my product"); await panel.wait_for_timeout(400)
        await panel.click("#btnGenerate")
        await until(lambda: panel.evaluate("() => document.querySelectorAll('#recent img').length >= 4"), n=80)
        await panel.wait_for_timeout(800)
        await vshot("p_gen", "#tab-create section.card:nth-of-type(3)")
        await vshot("p_recent", "#recent", -40)

        # ---- 变体 + 批量 ----
        await panel.click("#variantsBox summary"); await panel.wait_for_timeout(200)
        await panel.click("#btnVariants"); await panel.wait_for_timeout(2500)
        await vshot("p_variants", "#variantsBox")
        await panel.locator("#variantsBox button:has-text('Add all to batch')").first.click(); await panel.wait_for_timeout(3500)
        await vshot("p_batch", "#batchCard")

        # ---- 视频（直接写入一条已完成的视频反推结果） ----
        frames=[{"t":t,"dataUrl":b64(f"art/frame{i}.jpg")} for i,t in enumerate([0,1.6,3.2,4.8,6.4,8.0])]
        rev={"type":"Product teaser","aspect":"16:9","summary":"A calm 9-second coffee pour onto a ceramic mug in warm morning light.","mode":"file",
             "dimensions":[{"name":"Pacing","value":"Slow, one continuous pour, gentle ease-out"},{"name":"Look","value":"Warm 4500K window light, oat and walnut tones"},{"name":"Sound","value":"Soft liquid pour, faint room tone, no music"}],
             "shots":[{"start":"0:00","end":"0:03","shot_size":"Medium","camera":"Static","content":"Empty mug on an oak table, plant on the left","transition":"Cut","text":"","audio":"Room tone","prompt_en":"Static medium shot of a matte ceramic mug on an oak table, soft window light"},
                      {"start":"0:03","end":"0:07","shot_size":"Close-up","camera":"Slow push in","content":"Coffee pours into the mug in a thin stream","transition":"Dissolve","text":"","audio":"Liquid pour","prompt_en":"Slow push-in close-up of black coffee pouring into a ceramic mug, steam rising"},
                      {"start":"0:07","end":"0:09","shot_size":"Medium","camera":"Static","content":"Full mug settles, steam curls upward","transition":"","text":"Slow mornings.","audio":"Soft exhale","prompt_en":"Full ceramic mug with steam curling up, warm light, caption 'Slow mornings.'"}],
             "prompt_en":"0–3s: static medium shot of a matte ceramic mug on an oak table, soft window light from the left. 3–7s: slow push-in as black coffee pours in a thin stream, steam rising. 7–9s: the full mug settles, caption 'Slow mornings.' Warm 4500K tones, japandi minimal, soft pour sound.","prompt_zh":"","script_zh":""}
        video={"id":"vid1","source":"web","status":"ready","pageUrl":"https://example.com/journal","pageTitle":"Still Life Journal — Slow mornings","duration":9.2,"width":1920,"height":1080,"frames":frames,"fileUrl":"x","fileProvider":"apimart","reverse":rev,"reverseStatus":"done"}
        await sw.evaluate("(v) => chrome.storage.local.set({video:v})", video)
        await panel.click("nav.tabs button[data-tab=video]"); await panel.wait_for_timeout(3000)
        await vshot("p_video_top")
        await vshot("p_video_shots", "#vidShots", -60)

        # ---- 素材库 ----
        await panel.click("nav.tabs button[data-tab=assets]"); await panel.wait_for_timeout(400)
        await panel.click("#assetSeg button[data-a=keywords]"); await panel.wait_for_timeout(400); await vshot("p_keywords")
        await panel.click("#assetSeg button[data-a=palettes]"); await panel.wait_for_timeout(400); await vshot("p_palettes")
        await panel.click("nav.tabs button[data-tab=settings]"); await panel.wait_for_timeout(400)
        await vshot("p_settings", "#tab-settings section.card:nth-of-type(2)")
        await ctx.close()
asyncio.run(main())
