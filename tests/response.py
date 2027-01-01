"""Free-roam weapon input, live officer response, damage, arrest and checkpoint recovery."""

import argparse
import shutil
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--url", default="http://localhost:5173")
parser.add_argument("--swiftshader", action="store_true")
parser.add_argument("--screens", type=Path, default=Path("../response"))
parser.add_argument("--hd", action="store_true", help="Use 1280 by 720, Low detail")
args = parser.parse_args()
if args.screens:
    args.screens.mkdir(exist_ok=True, parents=True)

with sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path=shutil.which("chromium"),
        args=(
            ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] if args.swiftshader else []
        ),
    )
    page = browser.new_page(
        viewport=({"width": 1280, "height": 720} if args.hd else {"width": 640, "height": 360})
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
    js = page.evaluate

    page.locator("#explore").click()
    js("""()=>{
     const {roam:w,game:g,input,ui}=gt
     ui.blur=ui.detail='Low'
     window.w=w;window.c=w.c
     window.run=(n)=>{for(let i=0;i<n;i++)g.advance(1/120);return [w.mode,c.x,c.s,c.y,c.speed]}
     window.shot=()=>{gt.renderOnce();present(0)}
    }""")

    def draw(label):
        js("shot()")
        page.screenshot(path=args.screens / (label + ".png"))
        assert not errors

    js("run(400)")
    draw("street")
    page.keyboard.press("f")
    assert js("run(163)[0]==='ON_FOOT'")
    page.keyboard.press("q")
    js("run(50)")
    draw("equipped")
    page.mouse.move(325, 155)
    page.mouse.down(button="right")
    page.mouse.move(361, 123)
    js("run(35);for(let i=0;i<30;i++) w.view.driver.pose(w,c,0,1/60)")
    draw("aim")
    print("input", js("[w.aim,w.equipped,w.orbit,w.tilt]"))
    assert js("w.aim")
    page.mouse.click(361, 123)
    js("run(4)")
    draw("fire")
    page.mouse.up(button="right")
    assert js("w.wanted.level>=1&&w.wanted.ammo===7")
    page.keyboard.press("r")
    js("run(76)")
    draw("reload")
    assert js("run(112)&&w.wanted.ammo===8")
    js("w.orbit=Math.PI;w.manual=w.time+40")
    states = set()
    hp = []
    for i in range(188):
        data = js(
            """()=>{run(30);const l=w.wanted;return [l.level,l.hp,...l.officers.filter(o=>o.active).map(o=>o.state)]}"""
        )
        if data[1] not in hp:
            hp.append(data[1])
        if set(data[2:]) - states:
            print("unit", data)
            draw("unit" + str(i))
        states.update(data[2:])
        if not data[1]:
            draw("down")
            break
    print("AI, HP", states, hp, js("w.p.fleet.cars.slice(0,2).map(v=>[v.active,v.x,v.s,v.speed])"))
    if not data[1]:
        js("run(360)")
        draw("recovery")
        assert js("w.wanted.hp===100&&w.mode==='DRIVING'&&!w.wanted.level")
    js("w.resume();run(100);w.wanted.report(2)")
    for i in range(28):
        js("run(48)")
        if js("w.wanted.arrest>0"):
            draw("arrest")
            page.keyboard.down("z")
            break
    js("run(180)")
    page.keyboard.up("z")
    print("arrest", js("[w.save.data.money,w.wanted.level]"))
    assert js("w.save.data.money===630&&!w.wanted.level")
    assert "engage" in states and hp == [100, 87, 74, 61, 48, 35, 22, 9, 0]
    assert not errors
    browser.close()
