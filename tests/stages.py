"""Compare matched WebGL draws using the development build and a GPU readback fence.

This controls the clock so even a software rasterizer renders contiguous airborne
frames. Use performance.py separately for real production presentation timing.
"""
import argparse
import shutil
import statistics

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--url", default="http://127.0.0.1:5173")
parser.add_argument("--swiftshader", action="store_true")
parser.add_argument("--frames", default=8, type=int)
args = parser.parse_args()

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=shutil.which("chromium"),
        args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] if args.swiftshader else [],
    )
    page = browser.new_page(viewport={"width": 640, "height": 360})
    page.on("pageerror", lambda err: print(err, flush=True))
    page.add_init_script("""
        const schedule = requestAnimationFrame.bind(window);
        window.requestAnimationFrame = callback => {
          if (callback.name === 'render') { window.present=callback; return 1; }
          return schedule(callback);
        };
    """)
    page.goto(args.url)
    page.wait_for_function("!!(window.gt && window.present)", timeout=75000)
    print(page.evaluate("""()=>{
        const {game:g,renderer:r,rig,input}=gt
        const d=g.director,c=g.car,gl=r.gl.getContext()
        const pixel=new Uint8Array(4)
        window.sample=(stage,mode,n)=>{
           const camera=rig.mode=0
           d.seed=1
           g.restart()
           gt.ui.blur=mode
           gt.ui.detail="Low"
           input.held.add('KeyW')
           for(let i=0;i<9000;i++){
             const sign=d.seed%2?1:-1
             const goal=(c.s<1290?-1:c.s<1850?sign:c.s<2310?-sign:sign)*1.85
             const e=goal-c.x-.367*c.vx-.57*c.steer
             input.held.delete('KeyD')
             input.held.delete('KeyA')
             if(!d.won&&Math.abs(e)>.18)input.held.add(e>0?'KeyD':'KeyA')
             g.advance(1/120)
             rig.update(g.view,1/120)
             if(c.s>=stage)break
           }
           if(c.s<stage)throw new Error("Could not reach sample point")
           const rows=[]
           for(let i=0;i<n+3;i++){
              const begin=performance.now()
              g.advance(1/60)
              rig.update(g.view,1/60)
              const start=performance.now()
              present(0)
              const submit=performance.now()
              gl.readPixels(50,50,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
              const ms=performance.now()-start
              const info=r.gl.info
              if(i>=3)rows.push([ms,info.render.calls,d.state,r.blur.active,info.render.triangles,info.memory.textures,info.programs.length,submit-start,start-begin,performance.memory?.usedJSHeapSize])
           }
           return rows
        }
        return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL)
    }"""),flush=True)
    session=page.context.new_cdp_session(page)
    session.send("Performance.enable")
    for stage in [340, 1400, 910, 2200, 3000,3101,3143,3185,3260,3436]:
        for mode in ["Low"]:
            rows=page.evaluate("args=>sample(...args)",[stage, mode, args.frames])
            assert all(v[3]==(mode!="Off") for v in rows)
            ms=[v[0] for v in rows]
            calls=[v[1] for v in rows]
            m={v["name"]:v["value"] for v in session.send("Performance.getMetrics")["metrics"]}
            print("tri/tex/programs/submit/physics+camera/heap",*[round(statistics.mean(v[i] for v in rows),2) for i in range(4,10)],"JS heap",int(m["JSHeapUsedSize"]),flush=True)
            print(stage,rows[0][2],mode,len(rows),f"avg {statistics.mean(ms):.1f} ms, median {statistics.median(ms):.1f} ms, p95 {statistics.quantiles(ms,n=100,method='inclusive')[94]:.1f} ms, max {max(ms):.1f} ms, {min(calls)}-{max(calls)} calls",flush=True)
    browser.close()
