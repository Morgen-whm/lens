import asyncio, shutil, os, glob, json
from playwright.async_api import async_playwright
OLD="/tmp/mig/viko-lite"; shutil.rmtree("/tmp/mig", ignore_errors=True); os.makedirs("/tmp/mig")
shutil.copytree("/home/claude/viko-lite", OLD)
UDP="/tmp/pw-old"; shutil.rmtree(UDP, ignore_errors=True)
UDQ="/tmp/pw-new"; shutil.rmtree(UDQ, ignore_errors=True)
DL="/tmp/pw-mig-dl"; shutil.rmtree(DL, ignore_errors=True); os.makedirs(DL)
def args(ext): return [f"--disable-extensions-except={ext}", f"--load-extension={ext}", "--headless=new"]
async def launch(p, ud, ext):
    ctx = await p.chromium.launch_persistent_context(ud, headless=True, executable_path="/usr/bin/google-chrome", args=args(ext), accept_downloads=True, downloads_path=DL)
    sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event("serviceworker")
    return ctx, sw, sw.url.split("/")[2]
SEED = """async () => {
  await chrome.storage.local.set({
    settings: {apiKey:'sk-REAL-KEY', baseUrl:'http://localhost:8765', saveFolder:'反推生图', modelsVersion:4},
    products: [{id:'p1', name:'黑色保温杯', desc:'磨砂', images:[{dataUrl:'data:image/jpeg;base64,AAAA', thumb:'data:image/jpeg;base64,AAAA'}]}],
    keywords: [{id:'k1', text:'暖色窗光', category:'color', classified:true, sources:[], count:2, created:1}],
    prompts: [{id:'pr1', title:'好用的提示词', prompt:'a mug', created:1}],
    palettes: [{id:'pal1', name:'日系暖木', colors:[{hex:'#ebdcc7'}], created:1}],
    tasks: [{id:'t1', model:'gpt-image-2.6-flare', prompt:'x', status:'completed', urls:[], files:[], created:1}]
  });
  const db = await import('./lib/db.js');
  await db.addReverse({id:'r1', captureId:'c1', created:1, thumb:'', result:{type:'产品图', prompt_en:'old reverse'}}, 'data:image/jpeg;base64,BBBB');
  await db.addWork({id:'w1', created:1, prompt:'work prompt', dataUrl:'data:image/jpeg;base64,CCCC', thumb:'data:image/jpeg;base64,CCCC'});
  await db.addVideoRecord({id:'v1', created:1, frames:[], result:{type:'口播', prompt_en:'video p'}});
  return 'seeded';
}"""
async def main():
    async with async_playwright() as p:
        # 1. old v2.1 install, seed data
        ctx, sw, old_id = await launch(p, UDP, OLD)
        pg = await ctx.new_page(); await pg.goto(f"chrome-extension://{old_id}/sidepanel.html"); await pg.wait_for_timeout(600)
        print("old id:", old_id, await pg.evaluate(SEED))
        await ctx.close()
        # 2. overwrite old folder with migration copy (same path), relaunch
        for f in os.listdir("/home/claude/build/迁移旧数据用"):
            src=os.path.join("/home/claude/build/迁移旧数据用", f); dst=os.path.join(OLD, f)
            if os.path.isdir(src): shutil.rmtree(dst, ignore_errors=True); shutil.copytree(src, dst)
            else: shutil.copy(src, dst)
        ctx, sw, mig_id = await launch(p, UDP, OLD)
        print("migration copy id same as old:", mig_id == old_id)
        pg = await ctx.new_page(); errs=[]
        pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto(f"chrome-extension://{mig_id}/sidepanel.html"); await pg.wait_for_timeout(800)
        print("brand:", await pg.inner_text(".brand"), "| key still there:", (await sw.evaluate("async()=>(await chrome.storage.local.get('settings')).settings.apiKey")))
        await pg.click(".tabs button[data-tab=settings]")
        async with pg.expect_download() as dl:
            await pg.click("#btnExport")
        d = await dl.value
        path = "/tmp/mig/backup.json"; await d.save_as(path)
        await pg.wait_for_timeout(500)
        print("export msg:", await pg.inner_text("#backupMsg"))
        print("suggested filename:", d.suggested_filename, "| size:", os.path.getsize(path))
        await ctx.close()
        # 3. new keyed install, import
        ctx, sw, new_id = await launch(p, UDQ, "/home/claude/lens")
        print("new id:", new_id, "| matches key-derived:", new_id == open('/home/claude/keys/id.txt').read().strip())
        pg = await ctx.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("dialog", lambda dlg: asyncio.ensure_future(dlg.accept()))
        await pg.set_viewport_size({"width":420,"height":1000})
        await pg.goto(f"chrome-extension://{new_id}/sidepanel.html"); await pg.wait_for_timeout(800)
        await pg.screenshot(path="brand_header.png", clip={"x":0,"y":0,"width":420,"height":140})
        await pg.click(".tabs button[data-tab=settings]")
        await pg.set_input_files("#importFile", path)
        await pg.wait_for_timeout(2500)
        st = await sw.evaluate("async () => { const s = await chrome.storage.local.get(null); return {key:s.settings.apiKey, folder:s.settings.saveFolder, products:(s.products||[]).length, kw:(s.keywords||[]).length, prompts:(s.prompts||[]).length, pal:(s.palettes||[]).length, tasks:(s.tasks||[]).length}; }")
        print("after import storage:", st)
        await pg.click(".tabs button[data-tab=history]"); await pg.wait_for_timeout(300)
        print("reverse history:", await pg.inner_text("#revCount"))
        await pg.click("#histSeg button[data-h=video]"); await pg.wait_for_timeout(200)
        print("video history:", await pg.inner_text("#vrevCount"))
        await pg.click(".tabs button[data-tab=assets]"); await pg.click("#assetSeg button[data-a=works]"); await pg.wait_for_timeout(200)
        print("works:", await pg.inner_text("#wkCount"))
        # stable ID across folder move
        await ctx.close()
        shutil.rmtree("/tmp/moved", ignore_errors=True); shutil.copytree("/home/claude/lens", "/tmp/moved/另一个名字")
        ctx, sw, moved_id = await launch(p, UDQ, "/tmp/moved/另一个名字")
        kw = await sw.evaluate("async () => ((await chrome.storage.local.get('keywords')).keywords||[]).length")
        print("moved folder id same:", moved_id == new_id, "| data still there (keywords):", kw)
        await ctx.close()
        print("ERRORS:", errs)
asyncio.run(main())
