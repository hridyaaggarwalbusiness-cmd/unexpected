"""Optional Chromium integration checks and reproducible, full-resolution stills.

Run against npm run dev. The clock is advanced explicitly between captures.
Measure real performance in a fresh tab with F3, without this harness.
"""
import argparse
import shutil
from pathlib import Path

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--url", default="http://127.0.0.1:5173")
parser.add_argument("--screens", type=Path, help="Output directory for PNG captures")
parser.add_argument("--swiftshader", action="store_true", help="Use software WebGL")
args = parser.parse_args()
if args.screens:
    args.screens.mkdir(parents=True, exist_ok=True)


def verify(page):
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    # Leave the boot and browser callbacks alone, then take control of presentation.
    page.add_init_script("""
        const schedule = requestAnimationFrame.bind(window);
        window.requestAnimationFrame = callback => {
          if (callback.name === 'render') { window.present=callback; return 1; }
          return schedule(callback);
        };
    """)
    page.goto(args.url)
    page.wait_for_function("!!(window.gt && window.present)", timeout=60000)
    js = page.evaluate
    keys = page.keyboard
    js("""() => {
        window.step = ticks => {
          for (let i=0; i<ticks; ++i) {
            gt.game.advance(1/120);
            gt.rig.update(gt.game.view, 1/120);
          }
        };
        window.reach = speed => {
          for(let i=0; i<6000; ++i){
            if(gt.game.car.speed*3.6 >= speed) return;
            step(1);
          }
          throw new Error("Unreachable speed");
        };
        window.draw = () => { gt.renderOnce(); present(0); };
    }""")

    def shot(name):
        js("draw()")
        if args.screens:
            page.screenshot(path=args.screens / f"{name}.png", timeout=60000)

    shot("01-opening")
    page.locator("#controls").click()
    assert js("document.body.classList.contains('help')")
    keys.press("Escape")
    keys.press("Enter")
    shot("02-stationary")
    assert js("gt.game.phase==='driving' && gt.audio.ctx.state==='running'")
    keys.down("w")
    js("reach(100)")
    shot("03-100-kmh")
    assert js("document.getElementById('speed').innerText==='100'")
    js("reach(250)")
    shot("04-250-kmh")
    assert js("document.getElementById('speed').innerText==='250'")
    keys.press("c")
    js("step(75)")
    shot("05-sport")
    assert js("gt.rig.mode===1")
    keys.press("c")
    js("step(115)")
    shot("06-bonnet")
    assert js("gt.rig.mode===2")
    keys.press("c")
    js("reach(310)")
    shot("07-maximum")
    assert js("gt.game.car.gear===7 && gt.game.car.contacts===4")
    keys.up("w")
    if args.screens:
        # One overview shot from an inspection camera outside the three driving modes.
        js("""() => {
           const {renderer,world,game}=gt;
           const c=game.view, cam=renderer.camera;
           cam.fov=54;
           cam.position.set(c.x-46,c.y+28,-c.s+65);
           cam.lookAt(15,c.y+22,-c.s-95);
           cam.updateProjectionMatrix();
           renderer.draw(world,c);
           document.querySelector('main').hidden=true;
        }""")
        page.screenshot(path=args.screens / "08-bridge.png", timeout=60000)
        js("document.querySelector('main').hidden=false")

    keys.down("ArrowDown")
    js("step(735); draw()")
    assert js("gt.game.car.speed>=0 && gt.game.car.speed<10 && gt.game.car.brake>.9")
    js("step(390)")
    keys.up("ArrowDown")
    assert js("gt.game.car.reverse && gt.game.car.speed < -8.2")
    keys.press("r")
    keys.down("ArrowUp")
    js("reach(100)")
    keys.down("d")
    js("step(48)")
    assert js("gt.game.car.roll>0 && gt.game.car.vx>0")
    keys.up("d")
    js("step(230)")
    keys.down("Space")
    keys.down("a")
    js("step(58);draw()")
    assert js("gt.game.car.slip < -.15")
    keys.up("Space")
    keys.up("a")
    js("step(230)")
    assert js("Math.abs(gt.game.car.slip)<.01")
    keys.down("ArrowRight")
    js("step(230);draw()")
    assert js("gt.game.car.x>6 && gt.game.car.x<8.2")
    keys.up("ArrowRight")
    keys.press("m")
    keys.press("F3")
    js("draw()")
    assert js("gt.audio.muted && !document.querySelector('#debug').hidden")
    js("window.dispatchEvent(new Event('blur'))")
    assert js("gt.game.phase==='paused' && !gt.input.gas")
    keys.up("ArrowUp")
    keys.press("Escape")
    keys.press("r")
    page.set_viewport_size({"width": 1024, "height": 680})
    page.wait_for_function("gt.renderer.camera.aspect===1024/680")
    js("draw()")
    assert js("gt.renderer.size.x===1024 && gt.game.car.s===16")
    keys.down("w")
    js("step(7800);draw()")
    keys.up("w")
    assert js("gt.game.phase==='complete'")
    page.locator("#resume").click()
    assert js("gt.game.car.speed===0 && gt.game.phase==='driving'")
    assert not errors, errors
    print("Chromium integration checks passed")


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=shutil.which("chromium"),
        args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] if args.swiftshader else [],
    )
    verify(browser.new_page(viewport={"width": 1440, "height": 810}))
    browser.close()
