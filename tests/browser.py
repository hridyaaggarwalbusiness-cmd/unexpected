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
    page.wait_for_function("!!(window.gt && window.present)", timeout=120000)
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
            page.wait_for_timeout(310)
            print(name,flush=True)
            page.screenshot(path=args.screens / f"{name}.png", timeout=120000)

    js("gt.game.director.seed=1")
    shot("01-opening")
    page.locator("#controls").click()
    assert js("document.body.classList.contains('help')")
    keys.press("Escape")
    keys.press("Enter")
    js("gt.game.restart()")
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
    js("reach(310);draw();step(2)")
    shot("07-maximum")
    assert js("gt.game.car.gear===7 && gt.game.car.contacts===4")
    assert js("gt.renderer.blur.active&&gt.renderer.blur.u.strength.value>.9")
    js("gt.ui.blur='Off'")
    shot("07-maximum-no-blur")
    assert js("!gt.renderer.blur.active")
    js("gt.ui.blur='Auto'")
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
        page.screenshot(path=args.screens / "08-bridge.png", timeout=120000)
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
    keys.press("m")
    keys.press("F3")
    keys.press("Escape")
    page.locator("#shake").click()
    assert js("document.getElementById('shake').ariaPressed==='true'")
    page.locator("#shake").click()
    keys.press("Escape")
    page.set_viewport_size({"width": 1280, "height": 720})
    page.wait_for_function("gt.renderer.camera.aspect===1280/720")
    js("""() => {
       gt.game.director.seed=1
       gt.game.restart()
       window.drive=dist=>{
         const {game,input}=gt
         let count=0
         while(game.car.s<dist&&game.phase==='driving'&&count++<9500){
           const c=game.car, sign=game.director.seed%2?1:-1
           const goal=(c.s<1290?-1:c.s<1850?sign:c.s<2310?-sign:sign)*1.85
           const e=goal-c.x-.367*c.vx-.57*c.steer
           input.held.delete('KeyD');input.held.delete('KeyA')
           if(!game.director.won&&Math.abs(e)>.18)input.held.add(e>0?'KeyD':'KeyA')
           step(1)
         }
       }
    }""")

    def external(name, eye, target, fov):
        if not args.screens:
            return
        js(
            """([eye,target,fov])=>{
           const {renderer,world,game}=gt
           const cam=renderer.camera
           cam.fov=fov
           cam.position.set(...eye)
           cam.lookAt(...target)
           cam.updateProjectionMatrix()
           // This pass is solely for inspecting the exterior meshes.
           renderer.gl.info.reset()
           renderer.gl.render(renderer.scene,cam)
           document.querySelector('main').hidden=true
        }""",
            [eye, target, fov],
        )
        page.screenshot(path=args.screens / f"{name}-external.png", timeout=120000)
        js("document.querySelector('main').hidden=false")

    keys.down("w")
    for pos, name in [
        (310, "09-peaceful"),
        (832, "10-approach"),
        (902, "11-contact"),
        (960, "13-eruption"),
        (1015, "15-alert"),
        (1119, "16-traffic"),
        (1255, "17-tower"),
        (1480, "19-pole"),
        (1628, "20-cargo"),
        (2158, "21-cables"),
        (2209, "22-partial-collapse"),
        (2525, "24-fracture"),
        (2732, "25-tower-failure"),
        (3005, "26-severed"),
        (3062, "27-lip"),
        (3094, "28-takeoff"),
        (3107, "29-airborne"),
        (3143,"29-reveal"),
        (3166, "30-return"),
        (3184, "31-landing"),
        (3436, "32-recovery"),
        (3560,"32-notice"),
        (3750, "33-city"),
    ]:
        js(f"drive({pos})")
        shot(name)
        print(
            name, js("[gt.game.phase,Math.round(gt.game.car.s),gt.renderer.gl.info.render.calls]"), flush=True
        )
        assert js("gt.game.phase==='driving'")
        if pos <= 960:
            assert js("document.getElementById('incident').hidden")
        if pos == 902:
            assert js("gt.game.director.active")
            external("12-foundation", [77, 26, -984], [30, 16, -1050], 42)
        if pos == 960:
            external("14-spray", [88, 34, -973], [34, 16, -1050], 43)
        if pos == 1015:
            assert js("!document.getElementById('incident').hidden")
        if pos == 1255:
            external("18-snapped-hangers", [59, 100, -975], [0, 102, -1050], 58)
        if pos == 1628:
            assert js("gt.game.director.rear && document.querySelector('#nav').classList.contains('show')")
            for width,height,scale in [(1080,607,.81),(780,448,.65),(1280,720,1)]:
                page.set_viewport_size({"width":width,"height":height})
                js("scale=>{gt.renderer.scale=scale;gt.renderer.resize();draw()}",scale)
                assert js("""()=>{
                  const gl=gt.renderer.gl.getContext(),v=gl.getParameter(gl.VIEWPORT)
                  const canvas=gl.canvas.getBoundingClientRect()
                  return v[0]===0 && v[1]===0 && v[2]===gl.drawingBufferWidth &&
                         v[3]===gl.drawingBufferHeight && canvas.width===innerWidth && canvas.height===innerHeight
                }""")
        if pos == 2209:
            external("23-falling-deck", [-43, 78, -2154], [0, 54, -2221], 45)
        if pos == 3005:
            assert js("document.querySelector('#launch').classList.contains('ready')")
            external("26-fracture", [-36, 76, -3060], [0, 59, -3099], 55)
        if pos == 3107:
            assert js("gt.game.car.contacts===0 && gt.game.director.scale<.5")
        if pos == 3143:
            assert js("gt.game.director.cinema.shot==='JUMP_REVERSE_REVEAL'")
        if pos == 3560:
            assert js("gt.game.director.cinema.notice>=0 && gt.game.director.scale===1")
        if pos == 3184:
            assert js("gt.game.director.won && gt.game.car.contacts>0")
        if pos == 3436:
            assert js("gt.game.director.state==='RECOVERY_DRIFT' && Math.abs(gt.game.car.slip)>.03")
    assert js("gt.game.director.state==='SAFE_DRIVE' && gt.game.phase==='driving' && gt.game.director.remainingTime>0")
    js("step(5100)")
    assert js("gt.game.car.s>4850 && Math.abs(gt.game.view.s-gt.game.car.s)<1 && gt.game.car.contacts===4 && gt.game.director.pursuit.chasing")
    keys.up("w")
    # Standalone speed-hold test fixture in the browser, never shipped.
    for speed in [150,180,210,250,310]:
        js("""speed=>{
            const g=gt.game,d=g.director,c=g.car
            g.restart(true)
            d.active=true;d.time=d.structure.time=22;d.structure.shockTime=1;d.horns=2
            c.s=d.furthest=2620;c.gear=6;c.speed=c.vs=speed/3.6
            c.suspension.sample(g.road,c,0,true);g.sync()
            window.until=condition=>{for(let i=0;i<4800&&!condition()&&g.phase==='driving';i++)step(1)}
            window.hold=condition=>until(()=>{c.speed=c.vs=speed/3.6;return condition()})
            hold(()=>c.s>=2960)
        }""",speed)
        if speed==150:
            shot("34-accelerate")
            assert js("document.querySelector('#pace').textContent.includes('210')")
        js("hold(()=>!!gt.game.director.flight);until(()=>!!gt.game.director.reason || gt.game.director.won)")
        assert js("gt.game.director.won")== (speed>=210)
        if speed==150:
            js("until(()=>gt.game.car.y<45)")
            shot("35-falling")
            js("until(()=>gt.game.director.sinking>.38)")
            shot("36-water")
            js("until(()=>gt.game.phase==='failed')")
            shot("37-failure")
            page.locator("#resume").click()
            assert js("gt.game.car.s===710 && gt.game.phase==='driving'")
        if speed==180:
            keys.press("r")
            assert js("gt.game.car.s===710 && !gt.game.director.reason")
    js("gt.game.director.seed=1;gt.game.restart()")
    keys.down("w")
    js("drive(900)")
    keys.up("w")
    keys.down("s")
    js("step(760)")
    keys.up("s")
    js("step(443)")
    shot("38-rear-collapse")
    external("39-progressive-collapse", [-102, 88, -1190], [0, 44, -1060], 58)
    js("until(()=>gt.game.director.state==='FALLING');step(122)")
    shot("40-caught")
    js("step(1800)")
    assert js("gt.game.phase==='failed' && gt.game.director.reason.includes('Collapse')")
    page.locator("#resume").click()
    keys.down("w")
    js("drive(2750)")
    keys.up("w")
    keys.down("s")
    js("until(()=>gt.game.car.speed<=.1)")
    keys.up("s")
    js("step(7400)")
    shot("41-timeout")
    assert js("gt.game.phase==='failed' && gt.game.director.reason.includes('expired')")
    page.locator("#again").click()
    assert js("gt.game.car.s===16 && !gt.game.director.active && gt.game.director.scale===1")
    # Check renderer resource counts after repeated resets on the same page.
    totals = []
    for _ in range(6):
        js("""() => {
          gt.game.restart(true)
          gt.input.held.add("KeyW")
          step(945)
          draw()
          gt.game.restart(true)
          draw()
        }""")
        assert js("""gt.game.car.contacts===4 && Number.isFinite(gt.game.car.y)
          && gt.audio.fx.events.size===0 && gt.world.effects.plumes.head<=1
          && gt.world.deck.slabs.surface.attributes.failure.array.every(n=>n===0)
          && gt.world.deck.slabs.surface.attributes.position.array.every(Number.isFinite)""")
        totals.append(
            js("""[gt.renderer.gl.info.memory.geometries,gt.renderer.gl.info.memory.textures,
          gt.renderer.gl.info.programs.length,gt.renderer.scene.children.length]""")
        )
    print("Restart counts [geometries, textures, programs, scene children]", totals, flush=True)
    assert totals[-1] == totals[1]
    assert not errors, errors
    print("Chromium integration checks passed")


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=shutil.which("chromium"),
        args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] if args.swiftshader else [],
    )
    verify(browser.new_page(viewport={"width": 1280, "height": 720}))
    browser.close()
