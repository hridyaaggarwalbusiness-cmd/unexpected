"""Bellavista fixed-step play sequence and multi-angle character inspection."""

import argparse
import shutil
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--url", default="http://127.0.0.1:5173")
parser.add_argument("--quick", action="store_true")
parser.add_argument("--swiftshader", action="store_true")
parser.add_argument("--screens", type=Path, default=Path("../roam"))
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

    def draw(label):
        js("shot()")
        page.screenshot(path=args.screens / (label + ".png"))
        assert not errors

    def click(text):
        page.locator("#contents button").filter(has_text=text).first.click(timeout=10500)

    js("run(450)")
    draw("start")
    page.keyboard.press("f")
    js("run(60)")
    draw("door")
    assert js("run(100)")[0] == "ON_FOOT"
    draw("idle")
    # The road shader must leave the vehicle shadow and lamp glow at the car.
    assert js(
        "Math.abs(gt.world.deck.uniforms.car.value.x-w.aurex.x)<0.01 && Math.abs(c.x-w.aurex.x)>1"
    )
    if not args.quick:
        page.keyboard.press("f")
        for i in range(6):
            js("run(24);w.orbit=1.18;gt.renderer.camera.position.set(0,0,0)")
            draw("enter" + str(i))
        assert js("run(20)")[0] == "DRIVING"
        page.keyboard.press("f")
        assert js("run(160)")[0] == "ON_FOOT"
    page.keyboard.down("w")
    for angle, name in [(0, "back"), (1.57, "side"), (3.14, "front")]:
        for i in range(1 if args.quick else 4):
            js("w.orbit=0;run(15)")
            js("angle=>{w.orbit=angle;gt.renderer.camera.position.set(0,0,0)}", angle)
            draw(name + str(i))
    print(
        "Walking samples",
        js("""()=>{
      const driver=w.view.driver, leg=driver.b.LeftFoot
      let start,max=0,count=0
      w.orbit=0
      for(let i=0;i<90;i++){
       run(2)
       driver.pose(w,c,0,1/60)
       driver.root.updateMatrixWorld(true)
       const u=w.walker.phase/w.walker.stance
       if(u>.2&&u<.72&&w.walker.blend>.98&&w.walker.pace>1.6){
        const foot=leg.getWorldPosition(driver.root.position.clone())
        if(!start)start=foot
        max=Math.max(max,Math.hypot(start.x-foot.x,start.z-foot.z))
        count++
       }else start=null
      }
      return {samples:count,maxMidStanceAnkleMm:max*1000}
    }"""),
    )
    print(
        "Mean CPU ms per call",
        js("""async()=>{
      const {navigation}=await import('/src/roam/Map.js')
      const d=w.view.driver,stream=w.kit.stream,cam=gt.renderer.camera
      const measure=(n,fn)=>{
        for(let i=0;i<25;i++)fn(i)
        const start=performance.now()
        for(let i=0;i<n;i++)fn(i)
        return +((performance.now()-start)/n).toFixed(4)
      }
      const old=w.waypoint
      w.waypoint={x:490,s:13080}
      const times={
       driver:measure(1200,()=>{d.pose(w,c,0,1/60);d.root.updateMatrixWorld(true)}),
       navigation:measure(1500,()=>navigation(w)),
       stream:measure(100,i=>stream.update({...c,s:c.s+11*(i%52)},true,cam,false))
      }
      w.waypoint=old
      stream.update(c,true,cam,false)
      return times
    }"""),
    )
    page.keyboard.down("Shift")
    for i in range(1 if args.quick else 5):
        js("w.orbit=0;run(13);w.orbit=-1.6;gt.renderer.camera.position.set(0,0,0)")
        draw("run" + str(i))
    js("w.orbit=0")
    page.keyboard.press("Space")
    assert js("run(39);w.walker.vy>0")
    draw("jump")
    page.keyboard.up("w")
    page.keyboard.up("Shift")
    assert js("run(120);w.walker.grounded")
    draw("land")
    page.keyboard.press("m")
    draw("city")
    page.keyboard.press("Escape")
    assert js("w.panel.sheet.hidden && getComputedStyle(w.panel.sheet).display==='none'")
    print("Walk, sprint, jump and map passed")

    # Place the player at known approach points to isolate interior interactions.
    js("""()=>{
      window.visit=type=>{
       let l=w.kit.locations.find(l=>l.type===type)
       const {x,s}=l.approach[3],yaw=Math.sign(l.entrance.x-l.vehicleSpawns[0].x)*Math.PI/2
       Object.assign(c,{x,s,y:l.interior.floor,yaw})
       w.orbit=yaw;w.stop();w.game.sync();run(8)
       return w.panel.context()?.[0]
      }
      w.missions.offer=null;w.missions.next=1e6
      w.save.data.money=5100
    }""")
    print(js("visit('dealership')"))
    draw("inside")
    page.keyboard.press("e")
    click("Pico")
    page.locator(".swatches button").nth(2).click()
    draw("dealer")
    click("Purchase")
    assert js("w.save.data.owned.hatch.paint===0x225891 && w.save.data.money===4250")
    js("visit('garage')")
    page.keyboard.press("e")
    click("Pico")
    click("Retrieve")
    page.keyboard.press("e")
    click("Pico")
    click("Bronze")
    draw("garage")
    click("Apply")
    assert js("w.save.data.owned.hatch.wheels&&w.save.data.money===4125")
    js("visit('clothing')")
    page.keyboard.press("e")
    draw("clothing")
    click("Marina blue")
    draw("fitting")
    click("Buy and wear")
    assert js("w.save.data.outfit===1")
    draw("outfit")
    js("visit('cafe');w.walker.stamina=19")
    page.keyboard.press("e")
    click("Espresso")
    click("Buy and use")
    assert js("w.walker.stamina===41")
    print("Showroom, purchase, garage, clothing, cafe passed")
    for location, item in [
        ("beach-cafe", "Fruit cup"),
        ("convenience", "Trail mix"),
        ("marina-rental", "First aid kit"),
    ]:
        js("type=>visit(type)", location)
        page.keyboard.press("e")
        click(item)
        click("Buy for later")
        assert js("name=>w.save.data.supplies[name]===1", item)
    page.keyboard.press("Tab")
    click("Use Trail mix")
    assert js("!w.save.data.supplies['Trail mix']")
    js("visit('beach-entrance')")
    page.keyboard.press("e")
    click("Sage trousers")
    page.keyboard.press("Escape")
    assert js("w.save.data.trousers===1")
    page.keyboard.press("e")
    click("Sage trousers")
    click("Buy and wear")
    assert js("w.save.data.trousers===3")
    for loc, action in [("delivery", "Courier desk"), ("passenger-pickup", "Passenger desk")]:
        js("type=>visit(type)", loc)
        page.keyboard.press("e")
        click(action)
        click("Accept")
        assert js("!!w.missions.active")
        page.keyboard.press("x")
        assert js("!w.missions.active")
    js("visit('marina-rental')")
    page.keyboard.press("e")
    click("Find a jet-ski")
    assert js("!!w.waypoint && !w.save.data.items.includes('jet-ski')")
    js("""()=>{Object.assign(c,{x:-268,s:12724,y:61.59,yaw:0});w.orbit=0;w.game.sync();run(8)}""")
    draw("dock")
    page.keyboard.press("f")
    assert js("run(150);w.boat?.type==='jet-ski'")
    page.keyboard.down("w")
    js("run(180)")
    draw("jetski")
    # Read the real additive wake target, then verify both display modes.
    values = js("""()=>{
      const {wake,uniforms}=w.kit.water, r=gt.renderer.gl, target=wake.target
      const data=new Uint8Array(4*target.width*target.height)
      r.readRenderTargetPixels(target,0,0,target.width,target.height,data)
      let rg=0,b=0
      for(let i=0;i<data.length;i+=4){
        rg+=data[i]+data[i+1]
        b+=data[i+2]
      }
      return [rg,b,uniforms.useDepth.value,uniforms.reflection.value,r.getContext().getError()]
    }""")
    print("Wake displacement, foam, depth, planar, GL error", values)
    assert min(values[:2]) > 0 and not values[-1]
    for mode in ["High", "Off"]:
        js("mode=>{gt.ui.detail='High';gt.ui.blur=mode;run(4);shot()}", mode)
        assert js("""!gt.renderer.gl.getContext().getError() &&
          (!gt.renderer.blur.supported || w.kit.water.uniforms.useDepth.value===1) &&
          (gt.ui.blur!=='Off' || !gt.renderer.blur.u.strength.value)""")
    js("gt.ui.detail=gt.ui.blur='Low'")
    page.keyboard.up("w")
    assert js("c.speed>5")
    js("w.stop()")
    page.keyboard.press("f")
    assert js("run(130)")[0] == "SWIMMING"
    draw("swim")
    js(
        """()=>{Object.assign(c,{x:-257,s:12724,y:61.59,yaw:0});w.orbit=0;w.game.sync();run(8);w.missions.start('rescue')}"""
    )
    page.keyboard.press("f")
    assert js("run(150);w.boat?.type==='speedboat'")
    page.keyboard.down("w")
    assert js("run(165);c.speed>4")
    page.keyboard.up("w")
    draw("speedboat")
    assert js(
        """()=>{w.stop();Object.assign(c,w.missions.active.swimmer);run(4);
     Object.assign(c,{x:-281,s:12723});run(5);return w.save.data.completed.rescue===1}"""
    )
    print("Boarding, both boats, swimming and staged rescue passed")
    js(
        """()=>{w.boat.controlled=false;w.take(w.aurex);Object.assign(c,{x:-245,s:13040,yaw:-Math.PI/2,travelYaw:-Math.PI/2,speed:23});c.suspension.sample(w.land,c,0,true);w.game.sync();w.orbit=c.yaw}"""
    )
    page.keyboard.down("w")
    js("run(60)")
    draw("sand")
    js("run(1200)")
    page.keyboard.up("w")
    assert js("c.y<60")
    page.keyboard.press("f")
    assert js("run(245)")[0] == "SWIMMING"
    draw("escape")
    print("Submerged exit passed")
    js("visit('bank')")
    page.keyboard.press("e")
    click("Deposit")
    assert js("w.save.data.bank===100")
    click("Withdraw")
    assert js("w.save.data.bank===0")
    click("Find the bank terminal")
    draw("bank")
    js("Object.assign(c,{x:w.waypoint.x-0.67,s:w.waypoint.s});w.game.sync();run(3)")
    draw("terminal")
    page.keyboard.press("e")
    pattern = page.locator("#roam section p").inner_text().split()[-4:]
    for icon in pattern:
        click(icon)
    assert js("w.wanted.level===3 && w.missions.active.kind==='vault'")
    js("run(60)")
    draw("alarm")
    assert js("w.collectUntil>w.time && w.alarm.end>w.time")
    js("run(165);Object.assign(c,{x:495,s:13080});w.game.sync();run(2000)")
    assert js("!w.missions.active && w.save.data.completed.vault===1")
    print("Bank, terminal, collection, police escape and payout passed")
    page.reload()
    page.wait_for_function("!!(window.gt&&window.present)", timeout=120000)
    page.locator("#explore").click()
    assert js(
        "gt.roam.save.data.outfit===1&&gt.roam.save.data.trousers===3&&gt.roam.save.data.owned.hatch.wheels&&gt.roam.save.data.supplies['Fruit cup']===1"
    )
    assert not errors
    print("Reload passed")
    browser.close()
