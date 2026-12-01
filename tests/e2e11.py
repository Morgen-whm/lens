import asyncio, shutil, os
from playwright.async_api import async_playwright
EXT="/home/claude/lens"; UD="/tmp/pw-p11"; shutil.rmtree(UD, ignore_errors=True)
DL="/tmp/pw-dl11"; shutil.rmtree(DL, ignore_errors=True); os.makedirs(DL)
ARGS=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}", "--headless=new"]
async def until(fn, n=80, dt=250):
    for _ in range(n):
        v = await fn()
        if v: return v
        await asyncio.sleep(dt/1000)
async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(UD, headless=True, executable_path="/usr/bin/google-chrome", args=ARGS, accept_downloads=True, downloads_path=DL)
        errors=[]
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker")
        ext_id = sw.url.split("/")[2]
        await sw.evaluate("() => chrome.storage.local.set({settings:{apiKey:'', googleKey:'g-key', openaiKey:'sk-openai', googleBase:'http://localhost:8765', openaiBase:'http://localhost:8765', baseUrl:'http://localhost:8765'}})")
        panel = await ctx.new_page()
        panel.on("pageerror", lambda e: errors.append("panel:"+str(e)))
        panel.on("console", lambda m: errors.append("console:"+m.text) if m.type=="error" else None)
        panel.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
        await panel.set_viewport_size({"width":420,"height":2000})
        await panel.goto(f"chrome-extension://{ext_id}/sidepanel.html"); await panel.wait_for_timeout(800)
        print("key warning hidden:", not await panel.is_visible("#keyWarning"))
        opts = await panel.eval_on_selector_all("#reverseModel optgroup", "gs=>gs.map(g=>g.label+': '+[...g.children].map(o=>(o.disabled?'x ':'')+o.value).join(', '))")
        print("reverse groups:"); [print("  ", o) for o in opts]
        print("selected reverse:", await panel.input_value("#reverseModel"), "| gen:", await panel.input_value("#genModel"))
        st = await sw.evaluate("async () => (await chrome.storage.local.get('settings')).settings")
        print("auto-saved:", st.get("reverseModel"), st.get("genModel"), st.get("textModel"))

        await panel.evaluate("() => new Promise(r => chrome.runtime.sendMessage({type:'capture', srcUrl:'http://localhost:8765/img/sample.jpg', pageUrl:'https://x.com/a', pageTitle:'t'}, r))")
        await panel.wait_for_timeout(1000)
        await panel.click("#btnReverse"); await until(lambda: panel.input_value("#genPrompt"))
        print("reverse via google ok:", bool(await panel.input_value("#genPrompt")))
        # OpenAI reverse
        await panel.select_option("#reverseModel", "openai/gpt-6.2-sol"); await panel.click("#btnReverse"); await panel.wait_for_timeout(1500)
        print("openai reverse err:", repr(await panel.inner_text("#reverseError")))

        # OpenAI gen (no refs) then with ref
        await panel.select_option("#genModel", "openai/gpt-image-2.6-flare"); await panel.wait_for_timeout(100)
        await panel.click("#btnGenerate"); await panel.wait_for_timeout(400)
        await panel.check("#remakeUseRef"); await panel.click("#btnGenerate"); await panel.wait_for_timeout(400)
        await panel.uncheck("#remakeUseRef")
        # Google gen
        await panel.select_option("#genModel", "google/gemini-nano-banana-2.1"); await panel.check("#remakeUseRef"); await panel.click("#btnGenerate")
        await until(lambda: panel.evaluate("() => document.querySelectorAll('#recent img[data-idb][src^=\"data:\"]').length >= 3"), n=60)
        tasks = await sw.evaluate("async () => (await chrome.storage.local.get('tasks')).tasks")
        for t in tasks: print("TASK", t["model"], t["status"], t["urls"], len(t.get("files") or []), t.get("error"))
        print("hydrated imgs:", await panel.eval_on_selector_all("#recent img[data-idb]", "is=>is.map(i=>i.src.slice(0,22))"))
        # save work from idb task
        await panel.locator("#recent [data-act=work]").first.click()
        await until(lambda: sw.evaluate("async () => !!(await chrome.storage.local.get('worksRev')).worksRev"))
        # delete a task -> blob removed
        tid = tasks[0]["id"]; bid = tasks[0]["urls"][0][4:]
        await panel.evaluate("(id) => new Promise(r => chrome.runtime.sendMessage({type:'deleteTasks', ids:[id]}, r))", tid)
        blob_left = await panel.evaluate("async (id) => { const db = await import('./lib/db.js'); return !!(await db.getBlob(id)); }", bid)
        print("blob deleted with task:", not blob_left)

        # variants via google text model
        await panel.click("#variantsBox summary"); await panel.click("#btnVariants")
        await until(lambda: panel.locator("#varList .var").count(), n=40)
        print("variants:", await panel.locator("#varList .var").count(), "| err:", repr(await panel.inner_text("#varError")))

        # video local upload with google video model
        await panel.click(".tabs button[data-tab=video]")
        print("video model:", await panel.input_value("#videoModel"))
        await panel.set_input_files("#vidFile", "clip.webm")
        v = await until(lambda: sw.evaluate("async () => { const v=(await chrome.storage.local.get('video')).video; return v && v.status!=='loading' ? {s:v.status, fp:v.fileProvider, url:v.fileUrl, err:v.error} : null; }"), n=120)
        print("video upload:", v, "| status text:", (await panel.inner_text("#vidStatus"))[:30])
        await panel.click("#btnVidReverse")
        r = await until(lambda: sw.evaluate("async () => { const v=(await chrome.storage.local.get('video')).video; return v && ['done','error'].includes(v.reverseStatus) ? {rs:v.reverseStatus, mode:v.reverse&&v.reverse.mode, err:v.reverseError} : null; }"), n=80)
        print("video reverse:", r)
        # youtube simulated
        await sw.evaluate("() => chrome.storage.local.set({video:{id:'vy', source:'web', status:'ready', youtubeUrl:'https://www.youtube.com/watch?v=abc', frames:[], fileUrl:null, reverse:null, reverseStatus:'idle', pageTitle:'yt'}})")
        await panel.wait_for_timeout(300)
        print("yt status:", (await panel.inner_text("#vidStatus"))[:24])
        await panel.click("#btnVidReverse")
        r = await until(lambda: sw.evaluate("async () => { const v=(await chrome.storage.local.get('video')).video; return v && ['done','error'].includes(v.reverseStatus) ? {rs:v.reverseStatus, mode:v.reverse&&v.reverse.mode, err:v.reverseError} : null; }"), n=80)
        print("youtube reverse:", r)
        await panel.click(".tabs button[data-tab=settings]"); await panel.wait_for_timeout(200)
        await panel.screenshot(path="keys_settings.png", clip={"x":0,"y":0,"width":420,"height":700})
        print("downloads:", sorted(os.listdir(DL))[:8])
        print("ERRORS:", errors)
        await ctx.close()
asyncio.run(main())
