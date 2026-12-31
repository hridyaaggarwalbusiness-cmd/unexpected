"""Pursuit cinematics and isolated multi-angle checks of the active vehicle renderer."""

import argparse
import shutil
import time

from pathlib import Path
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--url", default="http://127.0.0.1:5173")

parser.add_argument("--swiftshader", action="store_true")
parser.add_argument("--screens", type=Path, required=True)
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
        viewport={"width": 1280, "height": 720} if args.hd else {"width": 960, "height": 540}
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

    js("""()=>{
      const {game:g,ui,renderer:r,rig,input}=gt,c=g.car,d=g.director,p=d.pursuit
      p.seed=0;g.retryPursuit();input.held.add("KeyW")
      window.at=(kind,age)=>{
        for(let i=0;i<20000;i++){
          let shot=p.events.camera.shot
          if(shot?.kind===kind&&shot.age>=age)return [c.s,shot.target?.s,shot.target?.roll,p.events.fire]
          if(p.finished)throw Error("missed "+kind)
          g.advance(1/120);rig.update(g.view,1/120)
        }
        throw Error('timeout '+c.s)
      }
    }""")
    for label, kind, age in [
        ("wheel", "wheel", 0.28),
        ("truck", "jackknife", 1.03),
        ("truckRoll", "jackknife", 2.67),
        ("escape", "jackknife", 4.2),
        ("close", "reveal", 0.24),
        ("stone", "rockfall", 0.43),
        ("roll", "rockfall", 2.5),
        ("tunnel", "tunnel", 1.03),
        ("pile", "pileup", 2.26),
        ("approach", "blockade", 0.37),
        ("impact", "blockade", 0.86),
        ("air", "blockade", 2.19),
        ("ground", "blockade", 3.75),
        ("fire", "blockade", 4.23),
    ]:
        status = js(f"at('{kind}',{age})")
        print(label, status, js("drawFrame()"), flush=True)
        page.screenshot(path=args.screens / (label + ".png"))
        assert not errors
    js("""async()=>{
        const {game:g,rig,renderer:r}=gt
        const {place} = await import('/src/world/Path.js')
        const p=g.director.pursuit,c=g.car
        g.retryPursuit()
        gt.input.held.add('KeyW')
        for(let i=0;i<6000&&c.s<5510;i++)g.advance(1/120)
        gt.input.held.clear()
        for(const v of p.fleet.cars)v.active=false
        const v=p.fleet.cars[0]
        g.pause()
        document.querySelector('#scene').style.cssText='filter:none;position:fixed;inset:0;z-index:200'

        window.inspectModel=(model,x,y,z)=>{
          Object.assign(v,{active:true,x:0,s:c.s+30,yaw:0,pitch:0,roll:0,steer:0,damage:0,lift:y<0?3.9:0,
             model,police:['police','patrolSUV','interceptor'].includes(model)})
          rig.disaster=()=>{
            const cam=r.camera,base=g.road.elevation(v.s)+v.lift
            place(cam.position,x,base+y,v.s+z)
            cam.lookAt(place(rig.target,0,base+.79,v.s))
            cam.fov=32;cam.updateProjectionMatrix()
          }
          drawFrame()
        }
    }""")
    for name, model, x, y, z in [
        ("front", "police", 0.1, 1.14, 7),
        ("sport", "sport", 5, 1.3, 5),
        ("side", "police", 7, 1, 0),
        ("rear", "police", -1, 1, -7),
        ("under", "police", 4, -3.56, -3),
        ("suv", "patrolSUV", 5, 1, 5),
        ("interceptor", "interceptor", -5, 1, 5),
        ("sedan", "sedan", -5, 1, 5),
        ("van", "van", -6, 1.7, 6),
        ("truckCab", "truck", -6, 1.72, 6),
        ("bus", "bus", 10, 2, 5),
        ("hatch", "hatch", 5, 1, -5),
        ("utility", "suv", 5, 1, -5),
    ]:
        js(f"inspectModel('{model}',{x},{y},{z})")
        page.screenshot(path=args.screens / (name + ".png"))
        assert not errors
    for model in ["police", "interceptor", "patrolSUV", "sedan", "hatch", "suv"]:
        for name, x, y, z in [
            ("front", 0, 1.2, 7),
            ("side", 7, 1, 0),
            ("rear", 0, 1.2, -7),
            ("corner", 5, 1.4, 5),
        ]:
            js(f"inspectModel('{model}',{x},{y},{z})")
            page.screenshot(path=args.screens / (model + name + ".png"))
            assert not errors
    browser.close()
