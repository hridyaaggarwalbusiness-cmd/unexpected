"""Time actual presentation intervals on a running production build, without stepping the game."""

import argparse
import shutil
import statistics

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--url", default="http://127.0.0.1:4173")
parser.add_argument("--swiftshader", action="store_true")
args = parser.parse_args()

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=shutil.which("chromium"),
        args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] if args.swiftshader else [],
    )
    page = browser.new_page(viewport={"width": 1280, "height": 720})
    page.on("pageerror", lambda err: print(err))
    page.goto(args.url)
    page.wait_for_function("!document.querySelector('#boot')", timeout=80000)
    print(
        page.evaluate("""()=>{
        const gl=document.getElementById('scene').getContext('webgl2')
        return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL)
    }"""),
        flush=True,
    )
    page.locator("#ignite").click()
    page.keyboard.press("F3")
    page.keyboard.down("w")
    page.set_default_timeout(110000)
    samples = page.evaluate("""async()=>{
       const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
       const debug=document.querySelector('#debug')
       const rows=[]
       for(let i=0;i<10;i++)await frame()
       let previous=await frame()
       for(let i=0;i<5000 && document.body.dataset.phase==='driving';i++){
          const t=await frame()
          if(document.body.dataset.phase!=='driving')break
          const info=debug.innerText
          const value=key=>Number.parseFloat(info.split(key)[1])
          const percent=value('Bridge')
          rows.push([t-previous,value('Draw calls'),percent,info.split('Render')[1].trim()])
          previous=t
          if(percent>=67)break
       }
       return rows
    }""")
    page.keyboard.up("w")
    browser.close()
    for stage, low, high in [("Approach", 0, 28), ("Impact", 28, 37), ("Emergency", 28, 100)]:
        part = [row for row in samples if low <= row[2] < high]
        if not part:
            continue
        ms = statistics.mean(x[0] for x in part)
        calls = [x[1] for x in part]
        print(
            f"{stage}: {len(part)} frames, {1000 / ms:.2f} fps, {ms:.2f} ms/frame, "
            f"p95 {statistics.quantiles([x[0] for x in part],n=100,method='inclusive')[94]:.2f} ms, worst {max(x[0] for x in part):.2f} ms, {min(calls)}–{max(calls)} calls, median {statistics.median(calls):g}, "
            f"progress {part[0][2]} to {part[-1][2]}%, buffers {sorted({x[3] for x in part})}"
        )
