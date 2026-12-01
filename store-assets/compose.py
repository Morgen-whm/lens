import asyncio
from playwright.async_api import async_playwright
S="file:///home/claude/store/shots2/"
CSS = """
*{box-sizing:border-box} body{margin:0;width:1280px;height:800px;overflow:hidden;font-family:-apple-system,'Inter','Helvetica Neue',Arial,sans-serif;
 background:radial-gradient(1200px 600px at 0% 0%,#e9f6ff 0%,transparent 60%),radial-gradient(900px 700px at 100% 100%,#efe9ff 0%,transparent 60%),#f6f5fb;color:#17162a}
.panel{border-radius:16px;overflow:hidden;box-shadow:0 18px 50px rgba(40,30,90,.18),0 2px 6px rgba(40,30,90,.08);background:#fff}
.panel img{display:block;width:100%}
.txt h1{font-size:46px;line-height:1.08;letter-spacing:-1px;margin:0 0 18px;font-weight:750}
.txt p{font-size:19px;line-height:1.5;color:#55536b;margin:0 0 22px}
.txt ul{list-style:none;padding:0;margin:0}.txt li{font-size:17px;color:#2d2b44;margin:0 0 12px;padding-left:28px;position:relative}
.txt li:before{content:'';position:absolute;left:0;top:5px;width:14px;height:14px;border-radius:50%;background:linear-gradient(135deg,#22d3ee,#6d4aff)}
.brand{display:flex;align-items:center;gap:10px;font-weight:700;font-size:20px;margin-bottom:34px}.brand img{width:34px;height:34px}
"""
def two_panel(title, sub, bullets, a, b):
    lis="".join(f"<li>{x}</li>" for x in bullets)
    return f"""<div style="display:flex;height:800px;padding:50px 56px;gap:44px;align-items:center">
 <div class="txt" style="width:400px"><div class="brand"><img src="{S}icon.png">Lens</div><h1>{title}</h1><p>{sub}</p><ul>{lis}</ul></div>
 <div style="display:flex;gap:22px;align-items:center"><div class="panel" style="width:356px">{img(a)}</div><div class="panel" style="width:356px;margin-top:40px">{img(b)}</div></div></div>"""
img=lambda n: f'<img src="{S}{n}.png">'
SHOTS={
"1_reverse": f"""<div style="padding:34px 40px 0"><div class="txt" style="display:flex;align-items:baseline;gap:18px"><h1 style="font-size:40px;margin:0">Turn any image into a prompt</h1><p style="margin:0;font-size:18px">Hover, click Reverse, get every detail.</p></div></div>
 <div class="panel" style="position:absolute;left:40px;top:118px;width:1200px;height:650px;display:flex;border-radius:14px">
  <div style="width:772px;height:650px;overflow:hidden;border-right:1px solid #e6e3ef"><img src="{S}site_hover.png" style="width:772px"></div>
  <div style="flex:1;height:650px;overflow:hidden"><img src="{S}p_reverse_dims.png" style="width:428px"></div></div>""",
"2_product": two_panel("Put any style on your product","Upload your product once. Lens keeps its shape, color and logo while it borrows the scene, light and palette you found.",
   ["Works with GPT-Image, Nano Banana, Seedream, FLUX and more","Add a palette or a pose reference","Results save to your Downloads automatically"],"p_gen","p_recent"),
"3_video": two_panel("Break any video into shots","Hover a video, upload a file or paste a YouTube link. Get timing, framing, camera moves and audio for every shot.",
   ["A ready-to-use prompt for each shot","One condensed prompt for AI video models","Click a keyframe to reverse it as an image"],"p_video_top","p_video_shots"),
"4_variants": two_panel("One prompt, many directions","Branch a prompt into new subjects, scenes, stories and product sets, then generate them all at once.",
   ["Six variation directions","Batch up to 30 prompts","Inspiration deck for random keyword mixes"],"p_variants","p_batch"),
"5_library": two_panel("Your library, your keys","Collect keywords from any page, save palettes and prompts, and keep a full history — all stored in your browser.",
   ["Bring your own Google, OpenAI or APIMart key","No account, no server in between","Export everything to one backup file"],"p_palettes","p_settings"),
}
TILE=f"""<div style="width:440px;height:280px;display:flex;flex-direction:column;justify-content:center;padding:0 36px;
 background:radial-gradient(300px 200px at 0% 0%,#dff5ff,transparent 70%),radial-gradient(300px 220px at 100% 100%,#e8e0ff,transparent 70%),#f7f6fc">
 <div style="display:flex;align-items:center;gap:14px;margin-bottom:16px"><img src="{S}icon.png" style="width:64px;height:64px"><b style="font-size:38px;letter-spacing:-.5px">Lens</b></div>
 <div style="font-size:21px;line-height:1.35;color:#3b3953;font-weight:600">Images &amp; videos → prompts.<br>Prompts → new images.</div></div>"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
        pg = await b.new_page(viewport={"width":1280,"height":800})
        for name, html in SHOTS.items():
            open("/home/claude/store/_c.html","w").write(f"<html><head><meta charset='utf-8'><style>{CSS}</style></head><body>{html}</body></html>")
            await pg.goto("file:///home/claude/store/_c.html"); await pg.wait_for_timeout(400)
            await pg.screenshot(path=f"out/screenshot_{name}.png")
        await pg.set_viewport_size({"width":440,"height":280})
        open("/home/claude/store/_c.html","w").write(f"<html><head><meta charset='utf-8'><style>{CSS} body{{width:440px;height:280px}}</style></head><body>{TILE}</body></html>")
        await pg.goto("file:///home/claude/store/_c.html"); await pg.wait_for_timeout(300)
        await pg.screenshot(path="out/promo_small_440x280.png")
        await b.close()
asyncio.run(main())
