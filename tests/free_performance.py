"""Measure unstepped RAF intervals while holding W in a production free roam session."""

import argparse
import shutil
import statistics
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--url", default="http://127.0.0.1:4173")
parser.add_argument("--swiftshader", action="store_true")
args = parser.parse_args()

with sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path=shutil.which("chromium"),
        args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] if args.swiftshader else [],
    )
    page = browser.new_page(viewport={"width": 640, "height": 360})
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    page.goto(args.url)
    page.wait_for_function("!document.querySelector('#boot')", timeout=140000)
    print(
        page.evaluate("""()=>{
      const gl=document.getElementById('scene').getContext('webgl2')
      return [performance.now(),gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),typeof window.gt]
    }"""),
        flush=True,
    )
    page.locator("#explore").click()
    page.keyboard.down("w")
    samples = page.evaluate("""async()=>{
        const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
        for(let i=0;i<14;i++)await frame()
        let last=await frame()
        const out=[]
        for(let i=0;i<32;i++){
          const t=await frame()
          out.push(t-last)
          last=t
        }
        return out
    }""")
    page.keyboard.up("w")
    print("32 RAF intervals ms", [round(v, 1) for v in samples])
    print(
        "mean ms",
        statistics.mean(samples),
        "FPS",
        1000 / statistics.mean(samples),
        "median ms",
        statistics.median(samples),
    )
    assert not errors, errors
    browser.close()
