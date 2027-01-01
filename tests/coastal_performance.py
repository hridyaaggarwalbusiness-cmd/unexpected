"""Synchronized draws on the road and at two viewpoints on the beach."""

import argparse
import shutil
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--url", default="http://localhost:5173")
parser.add_argument("--swiftshader", action="store_true")
parser.add_argument("--screens", type=Path, default=Path("../coast"))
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

    js("""()=>{window.profile=(x,s,yaw,n)=>{
      if(s){Object.assign(c,{x,s,yaw,travelYaw:yaw});w.stop();c.suspension.sample(w.land,c,0,true);w.orbit=yaw; w.game.sync();gt.renderer.camera.position.set(0,0,0)}
      const r=gt.renderer.gl,gl=r.getContext(),pixel=new Uint8Array(4),out=[]
      for(let i=0;i<n+4;i++){
        run(2)
        const start=performance.now()
        shot()
        gl.readPixels(50,50,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
        if(i>=4)out.push([Math.round(performance.now()-start),r.info.render.calls,r.info.render.triangles,gl.getError()])
      }
      return out
    }}""")
    for name, pos in [
        ("street", [0, 0, 0]),
        ("beach", [-249, 13040, -1.57]),
        ("shore", [-255, 13040, -0.5]),
    ]:
        samples = js("p=>profile(...p,8)", pos)
        print(name, samples, flush=True)
        assert not any(row[-1] for row in samples)
        page.screenshot(path=args.screens / (name + ".png"))
    assert not errors
    browser.close()
