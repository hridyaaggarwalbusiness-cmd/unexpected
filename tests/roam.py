"""Bellavista fixed-step play sequence and multi-angle character inspection."""

import argparse
import shutil
import time
import statistics
from pathlib import Path
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--url", default="http://localhost:5173")
parser.add_argument("--frames", type=int, default=6)
parser.add_argument("--swiftshader", action="store_true")
parser.add_argument("--screens", type=Path)
parser.add_argument("--hd", action="store_true", help="Use 1280 by 720, High detail and High motion blur")
args = parser.parse_args()
if args.screens:
    args.screens.mkdir(exist_ok=True, parents=True)

with sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path=shutil.which("chromium"),
        args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] if args.swiftshader else [],
    )
    page = browser.new_page(
        viewport={"width": 1280, "height": 720} if args.hd else {"width": 640, "height": 360}
    )
    errors = []

    def error(msg):
        errors.append(str(msg))
        print(str(msg)[:1400], flush=True)

    page.on("pageerror", error)
    page.on("console", lambda msg: error(msg.text) if msg.type == "error" else None)
    page.add_init_script("""
        const schedule=requestAnimationFrame.bind(window)
        window.requestAnimationFrame=callback=>{
          if(callback.name==='render'){window.present=callback;return 1}
          return schedule(callback)
        }
        window.setInterval=((set)=> (cb,ms,...rest)=> ms===20?0:set(cb,ms,...rest))(window.setInterval.bind(window))
    """)
    start = time.monotonic()
    page.goto(args.url)
    page.wait_for_function("!!(window.gt&&window.present)", timeout=120000)
    print("Boot to title", round(time.monotonic() - start, 2), "s", flush=True)
    js=page.evaluate
    
    page.locator('#explore').click()
    js("""()=>{
     const {roam:w,game:g,input,ui}=gt
     ui.blur=ui.detail='Low'
     window.w=w;window.c=w.c
     window.run=(n)=>{for(let i=0;i<n;i++)g.advance(1/120);return [w.mode,c.x,c.s,c.y,c.speed]}
     window.shot=()=>{gt.renderOnce();present(0)}
    }""")
    def draw(label):
     js("shot()")
     page.screenshot(path=args.screens / (label+".png"))
     assert not errors
    draw('start')
    page.keyboard.press('f')
    js('run(60)')
    draw('door')
    assert js('run(100)')[0]=='ON_FOOT'
    draw('idle')
    page.keyboard.down('w')
    for angle,name in [(0,'back'),(1.57,'side'),(3.14,'front')]:
        for i in range(4):
            js('w.orbit=0;run(15)')
            js('angle=>{w.orbit=angle;gt.renderer.camera.position.set(0,0,0)}',angle)
            draw(name+str(i))
    js("w.orbit=0;run(100)")
    page.keyboard.down('Shift')
    for i in range(5):
        js("w.orbit=0;run(13);w.orbit=-1.6;gt.renderer.camera.position.set(0,0,0)")
        draw('run'+str(i))
    js("w.orbit=0")
    page.keyboard.press('Space')
    assert js('run(39);w.walker.vy>0')
    draw('jump')
    page.keyboard.up('w')
    page.keyboard.up('Shift')
    assert js('run(120);w.walker.grounded')
    draw('land')
    page.keyboard.press('m')
    draw('city')
    page.keyboard.press('Escape')
    print('Walk, sprint, jump and map passed')
    browser.close()
