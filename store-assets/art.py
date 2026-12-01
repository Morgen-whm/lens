# 用 SVG 画几张简单的静物插画，当作商店截图里的样图（之后换成真实生成的图）
import asyncio
from playwright.async_api import async_playwright

def scene(wall1, wall2, table1, table2, light, obj, w=900, h=1200, extra=""):
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 900 1200">
<defs>
 <linearGradient id="wall" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{wall1}"/><stop offset="1" stop-color="{wall2}"/></linearGradient>
 <linearGradient id="table" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{table1}"/><stop offset="1" stop-color="{table2}"/></linearGradient>
 <radialGradient id="light" cx="0.15" cy="0.25" r="0.8"><stop offset="0" stop-color="{light}" stop-opacity=".75"/><stop offset="1" stop-color="{light}" stop-opacity="0"/></radialGradient>
 <filter id="blur"><feGaussianBlur stdDeviation="18"/></filter>
 <filter id="soft"><feGaussianBlur stdDeviation="4"/></filter>
</defs>
<rect width="900" height="1200" fill="url(#wall)"/>
<rect width="900" height="1200" fill="url(#light)"/>
<g opacity=".18" filter="url(#blur)"><path d="M60 80 L330 80 L250 760 L-20 760Z" fill="#fff"/><path d="M380 80 L560 80 L470 760 L300 760Z" fill="#fff"/></g>
<rect y="780" width="900" height="420" fill="url(#table)"/>
<g opacity=".12">{''.join(f'<path d="M0 {800+i*38} Q450 {790+i*38+ (i%3)*6} 900 {806+i*38}" stroke="#3a2412" stroke-width="2" fill="none"/>' for i in range(11))}</g>
{extra}
{obj}
</svg>'''

def mug(body="#f6f4ee", shade="#d9d4c8", handle="#8a5a35", x=450, y=560):
    return f'''<ellipse cx="{x+20}" cy="{y+330}" rx="210" ry="34" fill="#2b1a0e" opacity=".28" filter="url(#blur)"/>
<path d="M{x+150} {y+70} q120 0 120 110 q0 110 -120 110" stroke="{handle}" stroke-width="34" fill="none" stroke-linecap="round"/>
<path d="M{x-170} {y} h320 v290 q0 45 -45 45 h-230 q-45 0 -45 -45z" fill="{body}"/>
<path d="M{x+60} {y} h90 v290 q0 45 -45 45 h-45z" fill="{shade}" opacity=".7"/>
<path d="M{x-170} {y} h40 v335 q-40 -5 -40 -45z" fill="#fff" opacity=".6"/>
<ellipse cx="{x-10}" cy="{y}" rx="160" ry="22" fill="{shade}"/><ellipse cx="{x-10}" cy="{y+2}" rx="146" ry="16" fill="#5b3a22" opacity=".85"/>'''

def tumbler(body="#eceae4", accent="#2f3a33", x=450, y=360, shadow=True):
    s = f'<ellipse cx="{x+25}" cy="{y+565}" rx="190" ry="30" fill="#1d140c" opacity=".3" filter="url(#blur)"/>' if shadow else ""
    return s + f'''<path d="M{x-130} {y+60} h260 l-22 500 q-3 30 -33 30 h-150 q-30 0 -33 -30z" fill="{body}"/>
<path d="M{x+40} {y+60} h90 l-22 500 q-3 30 -33 30 h-35z" fill="#000" opacity=".1"/>
<path d="M{x-130} {y+60} h36 l20 530 q-30 0 -34 -30z" fill="#fff" opacity=".55"/>
<rect x="{x-142}" y="{y}" width="284" height="72" rx="14" fill="{accent}"/>
<rect x="{x-60}" y="{y-28}" width="120" height="36" rx="10" fill="{accent}"/>
<rect x="{x-142}" y="{y+52}" width="284" height="10" fill="#000" opacity=".15"/>
<text x="{x}" y="{y+330}" text-anchor="middle" font-family="Helvetica, Arial" font-size="30" letter-spacing="8" fill="{accent}" opacity=".85">TERRA</text>'''

def plant(x=170, y=520):
    return f'''<ellipse cx="{x}" cy="{y+275}" rx="80" ry="14" fill="#1d140c" opacity=".25" filter="url(#blur)"/>
<path d="M{x-62} {y+150} h124 l-14 126 h-96z" fill="#c9b8a0"/>
{''.join(f'<path d="M{x} {y+150} q{dx} -{90+abs(dx)} {dx*1.6} -{170+abs(dx)//2}" stroke="#56704f" stroke-width="7" fill="none"/><ellipse cx="{x+dx*1.6}" cy="{y+150-170-abs(dx)//2}" rx="26" ry="12" fill="#6f8c62" transform="rotate({dx} {x+dx*1.6} {y+150-170-abs(dx)//2})"/>' for dx in (-60,-25,10,45,75))}'''

ART = {
 "ref":     scene("#ece1d1", "#d8c6ad", "#a77b57", "#6e4a2f", "#fff7e6", mug(), extra=plant()),
 "product": f'''<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200" viewBox="0 0 900 1200"><defs><filter id="blur"><feGaussianBlur stdDeviation="18"/></filter></defs><rect width="900" height="1200" fill="#f3f3f1"/>{tumbler(y=300)}</svg>''',
 "gen1":    scene("#ece1d1", "#d8c6ad", "#a77b57", "#6e4a2f", "#fff7e6", tumbler(), extra=plant(130, 520)),
 "gen2":    scene("#dfe7dc", "#b9c9b4", "#8d9a7c", "#5e6b52", "#fbfff3", tumbler(body="#e7ece2", accent="#3f5a40"), extra=plant(720, 520)),
 "gen3":    scene("#d7dbe9", "#9aa3c3", "#6a6f8f", "#3c405a", "#e9edff", tumbler(body="#eef0f6", accent="#28304f")),
 "gen4":    scene("#f2dcd6", "#e2b9ad", "#b98576", "#7e5146", "#fff1ea", tumbler(body="#f6ece8", accent="#7a3f36"), extra=plant(150, 520)),
}
# 视频关键帧：倒咖啡的几个阶段（颜色逐渐变化）
for i in range(6):
    pour = f'<path d="M{430+i*4} 120 q10 {200+i*60} 0 {440}" stroke="#4a2c17" stroke-width="{14-i}" fill="none" opacity="{1-i*0.15:.2f}"/>' if i < 5 else ""
    ART[f"frame{i}"] = scene("#e9dccb", "#cdb597", "#9c7051", "#5f3f28", "#fff3de", mug(x=450 + (i-3)*12) + pour, w=960, h=540).replace('viewBox="0 0 900 1200"', 'viewBox="0 200 900 1000" preserveAspectRatio="xMidYMid slice"')

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
        pg = await b.new_page()
        for name, svg in ART.items():
            w, h = (960, 540) if name.startswith("frame") else (900, 1200)
            await pg.set_viewport_size({"width": w, "height": h})
            await pg.set_content(f'<html><body style="margin:0">{svg}</body></html>')
            await pg.screenshot(path=f"art/{name}.jpg", type="jpeg", quality=90)
        await b.close()
asyncio.run(main())
