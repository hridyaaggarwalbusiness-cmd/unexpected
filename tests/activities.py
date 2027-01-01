"""Staged live-world activity triggers and high-speed collision probes in Chromium."""

import argparse
import shutil
import time
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--url", default="http://127.0.0.1:5173")
parser.add_argument("--swiftshader", action="store_true")
parser.add_argument("--hd", action="store_true", help="Use 1280 by 720, Low detail")
args = parser.parse_args()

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

    js("""()=>{
      window.m=w.missions
      window.at=(x,s,yaw=0)=>{
        Object.assign(w.aurex,{x,s,yaw})
        w.take(w.aurex)
        w.game.sync()
      }
      window.goal=()=>at(m.active.goal.x,m.active.goal.s)
      window.startJob=k=>{if(!m.start(k))throw Error('could not start '+k)}
      w.save.data.rep.Downtown=3
      run(50)
    }""")
    for name in [
        "fare",
        "urgent",
        "stranded",
        "priority",
        "delivery",
        "luxury",
        "speed",
        "race",
        "stunt",
        "vista",
    ]:
        data = js(
            """name=>{
          startJob(name)
          const before=w.save.data.completed[name]||0
          switch(name){
            case 'urgent':case 'fare':case 'stranded':
              goal();run(476)
              if(m.active.stage!=='riding')throw Error(name+' '+m.active.stage)
              goal();run(230);break
            case 'delivery':case 'priority':
              goal();run(4);goal();run(6);break
            case 'luxury':
              w.take(m.active.car);run(3);Object.assign(m.active.car,m.active.goal);w.take(m.active.car);run(3);break
            case 'speed':case 'race':
              for(const p of m.active.route){at(p.x,p.s);c.speed=25;run(1)}
              break
            case 'stunt':
              at(m.active.goal.x,m.active.goal.s-11);c.speed=19
              run(345);break
            case 'vista':
              run(622);break
          }
          return [(w.save.data.completed[name]||0)-before,m.active?.stage,w.message,c.x,c.s]
        }""",
            name,
        )
        print(name, data, flush=True)
        assert data[0] == 1
    js("shot()")
    page.keyboard.press("Tab")
    page.locator("#contents button").filter(has_text="Available jobs").click()
    page.locator("#contents button").filter(has_text="Express parcel").first.click()
    page.locator("#contents button").filter(has_text="Accept").first.click()
    assert js("m.active.kind==='delivery'")
    js("m.active.remaining=.01;run(6)")
    page.keyboard.press("g")
    assert js("m.active.kind==='delivery'")
    page.keyboard.press("x")
    assert js("!m.active")
    print("Job selection, failure, retry and cancellation passed")
    # A thin wall and an obstructed door in an otherwise clear road segment.
    js("""()=>{
      at(2,12559);w.land.grid.add(0,12578,25,.08)
      window.hits=0
      w.addEventListener('impact',()=>hits++)
      c.speed=80
    }""")
    page.keyboard.down("w")
    js("run(270);shot()")
    page.keyboard.up("w")
    print("wall", js("[c.s,hits,w.stuck]"))
    assert js("c.s<12575.8&&hits===1")
    page.keyboard.down("s")
    js("run(75);shot()")
    page.keyboard.up("s")
    assert js("c.speed<-.5&&c.s<12575.5")
    js("at(2,12559);w.land.grid.add(.28,12558.87,.6,.6);run(3)")
    page.keyboard.press("f")
    js("run(165);shot()")
    assert js("w.mode==='ON_FOOT'&&c.x>w.aurex.x")
    page.keyboard.press("f")
    js("run(160);shot()")
    assert js("w.mode==='DRIVING'")
    print("Wall, reverse and alternate door passed")
    assert not errors
    browser.close()
