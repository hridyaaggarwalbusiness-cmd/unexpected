"""Fixed-step full drive with synchronized Chromium draws and retry resource checks."""

import argparse
import shutil
import time
import statistics
from pathlib import Path
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--url", default="http://127.0.0.1:5173")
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
    page.keyboard.press("Enter")
    js = page.evaluate
    print(
        js("""()=>{
      const {game:g,ui,renderer:r,rig,input}=gt,c=g.car,d=g.director,p=d.pursuit,gl=r.gl.getContext()
      ui.detail=ui.blur=innerWidth>=1280?'High':'Low'
      d.seed=1;p.seed=0
      g.restart()
      const pixel=new Uint8Array(4)
      window.advanceTo=s=>{
        for(let i=0;i<18000&&c.s<s&&g.phase==='driving';i++){
          input.held.add('KeyW')
          input.held.delete('KeyD')
          input.held.delete('KeyA')
          const sign=d.seed%2?1:-1
          const goal=(c.s<1290?-1:c.s<1850?sign:c.s<2310?-sign:sign)*1.85
          const e=goal-c.x-.367*c.vx-.57*c.steer
          if(!d.won&&Math.abs(e)>.18)input.held.add(e>0?'KeyD':'KeyA')
          g.advance(1/120);rig.update(g.view,1/120)
        }
        if(c.s<s)throw new Error([s,c.s,d.state,d.reason].join(' '))
        return [p.state||d.state,p.events.active?.kind,p.heli.active,p.events.fire]
      }
      window.drawFrame=()=>{
        const start=performance.now()
        g.advance(1/60)
        gt.renderOnce()
        present(0)
        gl.readPixels(1,1,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
        const t=performance.now()-start
        if(!r.camera.position.toArray().every(Number.isFinite))throw new Error('Invalid camera matrix')
        return [t,r.gl.info.render.calls,r.gl.info.render.triangles]
      }
      window.resources=()=>[r.gl.info.memory.geometries,r.gl.info.memory.textures,r.gl.info.programs.length,r.scene.children.length]
      return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
    }"""),
        flush=True,
    )
    for label, s in [
        ("start", 18),
        ("bridge", 1550),
        ("jump", 3107),
        ("entry", 3432),
        ("roam", 3690),
        ("frontage", 3770),
        ("alert", 4280),
        ("chase", 4580),
        ("flight", 5060),
        ("truck", 6240),
        ("cliff", 7340),
        ("rockfall", 7525),
        ("tunnel", 8540),
        ("roll", 11155),
        ("block", 12020),
        ("impact", 12065),
        ("fire", 12147),
        ("escape", 12425),
        ("safe", 12830),
    ]:
        status = js("advanceTo(" + str(s) + ")")
        if label == "fire":
            assert status[3] > 0
        first = js("drawFrame()")
        if args.screens:
            page.screenshot(path=args.screens / (label + ".png"))
        rows = js("n=>Array.from({length:n},drawFrame)", args.frames)
        samples = [r[0] for r in rows]
        mean = statistics.mean(samples)
        print(
            label,
            status,
            "first",
            round(first[0], 1),
            "mean",
            round(mean, 1),
            "max",
            round(max(samples), 1),
            "ms",
            round(1000 / mean, 2),
            "draws/s",
            rows[0][1:],
            "calls/triangles",
            flush=True,
        )
        assert not errors
    assert js("gt.game.director.pursuit.state==='SECOND_CITY_FREE_ROAM'")
    page.keyboard.press("Escape")
    js("gt.renderOnce();present(0)")
    page.locator("#retry").click()
    assert js("gt.game.director.pursuit.state==='STOLEN_VEHICLE_ALERT'&&gt.game.car.s===3850")
    # Collect after the draw fence so transient JS allocation is comparable.
    session = page.context.new_cdp_session(page)
    counts, heap = [], []
    for _ in range(8):
        counts.append(js("""()=>{
          gt.game.retryPursuit()
          advanceTo(4460)
          drawFrame()
          return resources()
        }"""))
        session.send("HeapProfiler.collectGarbage")
        heap.append(round(session.send("Runtime.getHeapUsage")["usedSize"] / 1048576, 2))
    print("Live JS heap after GC (MiB)", heap, flush=True)
    print("Retry resources", counts, flush=True)
    assert all(count == counts[-1] for count in counts[2:])
    assert js("Object.keys(gt.audio.patrol.clips).length===5")
    # Exercise the captured menu via actual keyboard and button input.
    js("""()=>{
      gt.game.retryPursuit()
      gt.input.held.clear()
      const g=gt.game
      for(let i=0;i<7800&&g.phase==='driving';i++)g.advance(1/120)
      gt.renderOnce()
      present(0)
    }""")
    assert js("gt.game.phase==='failed'&&gt.game.director.pursuit.failed")
    assert page.locator("#resume").inner_text().lower() == "retry pursuit"
    page.locator("#resume").click()
    assert js("gt.game.phase==='driving'&&gt.game.director.pursuit.state==='STOLEN_VEHICLE_ALERT'")
    page.keyboard.press("KeyR")
    assert js("!gt.game.director.pursuit.active&&gt.game.car.s===16")
    print("Capture, retry and full restart passed", flush=True)
    assert not errors
    browser.close()
