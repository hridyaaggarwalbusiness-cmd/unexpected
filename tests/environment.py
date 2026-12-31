"""Inspect pedestrian sightlines and entrances with the active renderer."""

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


    js("""async()=>{
      const {game:g,world,rig,renderer:r}=gt
      const {place}=await import('/src/world/Path.js')
      const c=g.car,d=g.director,p=d.pursuit
      g.retryPursuit()
      g.pause()
      gt.model.root.visible=false
      document.querySelector('#scene').style.cssText='filter:none;position:fixed;inset:0;z-index:200'
      window.shoot=(x,s,h,tx,ts,th,fov=58)=>{
        Object.assign(c,{x,s,speed:0,yaw:0,y:g.road.elevation(s)})
        Object.assign(g.view,c)
        p.finished=s>12350;p.chasing=false;p.tunnel=Number(s>8075&&s<9200)
        rig.disaster=()=>{
          const cam=r.camera
          place(cam.position,x,g.road.elevation(s)+h,s)
          cam.lookAt(place(rig.target,tx,g.road.elevation(ts)+th,ts))
          cam.fov=fov;cam.updateProjectionMatrix()
        }
        return drawFrame()
      }
    }""")
    print(js("gt.world.kit.locations.map(l=>[l.id,l.entrance.x,l.entrance.s])"),flush=True)
    for name,position in {
       'azure':[1,3709,1.7,11,3750,4],
       'downtown':[0,12812,1.6,9,12840,4],
       'beach':[-215,12970,1.7,-241,12994,-1],
       'marina':[-215,12764,1.6,-249,12795,0],
       'residential':[315,12990,1.6,332,13018,4],
       'mountain':[1,13440,1.7,0,13490,4],
       'freight':[496,12944,1.65,530,12975,6],
       'tunnel':[2,8500,1.6,2,8560,3],
       'forest':[3,7410,1.7,5,7440,3],
       'beachClose':[-240,12986,.1,-267,13010,-2],
    }.items():
        print(name,js("shoot(..."+str(position)+")"),flush=True)
        page.screenshot(path=args.screens/(name+'.png'))
        assert not errors
    for item in js("gt.world.kit.locations.map(l=>[l.id,l.entrance.x,l.entrance.s,Math.sign(l.entrance.x-l.vehicleSpawns[0].x)])"):
        name,x,s,k=item
        print(name,js("shoot(..."+str([x-12*k,s-5,1.65,x,s,2.7])+ ")"),flush=True)
        page.screenshot(path=args.screens/(name+'.png'))
        assert not errors
    js("shoot(1,12816,1.7,5,12845,2)")
    for i in range(6):
        print(js("""i=>{
          const k=gt.world.kit, c=gt.game.car
          const a=[...k.population.pedestrians.values()].find(a=>a.id%6===i&&!a.activity)
          if(!a)return false
          const u=Math.sin(a.yaw),v=Math.cos(a.yaw)
          return shoot(a.x+u*2.45,a.s+v*2.45,1.53,a.x,a.s,1.1,46)
        }""",i),flush=True)
        page.screenshot(path=args.screens/('adult'+str(i)+'.png'))
    browser.close()
