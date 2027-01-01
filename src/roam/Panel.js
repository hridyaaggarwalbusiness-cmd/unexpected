import { quarter } from '../city/Network.js'
import { interiorContains } from '../city/Places.js'
import { jobs } from './Activities.js'
import { distance } from './Terrain.js'
import { nearestAccess } from './Access.js'
import { specs } from './Motion.js'
import { chart, navigation } from './Map.js'
import { paints, fresh } from './Save.js'

const snacks = {
  Espresso: [8, 22],
  Focaccia: [16, 60],
  'Iced tea': [7, 28],
  'Fruit cup': [13, 47],
  Water: [4, 19],
  'Trail mix': [11, 43],
  'First aid kit': [35, 40, 'hp'],
}
const el = (id) => document.getElementById(id)
function label(id, value) {
  const node = el(id)
  if (node.textContent !== value) node.textContent = value
  node.hidden = !value
}
export class Panel {
  constructor(w) {
    this.w = w
    w.panel = this
    const root = document.createElement('div')
    root.id = 'roam'
    root.innerHTML =
      '<div id="damage"></div><div id="defeat"></div><div id="account"></div><div id="task"></div><div id="prompt"></div><div id="toast"></div><div id="reticle" hidden></div><section hidden><small></small><h3></h3><p></p><div id="contents"></div><button class="back">Close  ·  Esc</button></section>'
    document.querySelector('main').append(root)
    this.sheet = root.querySelector('section')
    this.content = el('contents')
    this.sheet.querySelector('button').onclick = () => this.close()
    this.title()
    w.game.addEventListener('phase', () => {
      if (w.active && w.game.phase !== 'driving') this.close()
    })
    window.addEventListener('pagehide', () => {
      if (w.active) w.remember()
    })
  }
  title() {
    const w = this.w,
      d = w.save.data
    if (d.started) el('explore').textContent = 'Continue free roam'
    if (!d.story) return
    el('ignite').textContent = 'Replay bridge escape'
    for (const [text, fn] of [
      ['Replay police pursuit', () => w.game.retryPursuit()],
      [
        'New adventure',
        (e) => {
          if (e.target.textContent !== 'Confirm reset') return (e.target.textContent = 'Confirm reset')
          w.save.data = fresh()
          w.save.write()
          w.game.restart()
        },
      ],
    ]) {
      const b = document.createElement('button')
      b.textContent = text
      b.onclick = fn
      b.className = 'story'
      el('start').append(b)
    }
  }
  close() {
    this.restore?.()
    this.restore = null
    this.preview = this.fitting = null
    this.sheet.hidden = true
    this.open = false
    document.body.classList.remove('menu')
    this.w.input.held.clear()
    if (this.npc) {
      this.npc.heldUntil = this.w.p.time + 0.45
      this.npc = null
    }
  }
  show(title, text = '', map = false) {
    this.close()
    document.exitPointerLock?.()
    this.w.aim = false
    this.age = 0
    this.open = true
    this.sheet.hidden = false
    document.body.classList.add('menu')
    this.sheet.classList.toggle('atlas', map)
    this.sheet.querySelector('small').textContent =
      'Bellavista   /   $' + this.w.save.data.money.toLocaleString()
    this.sheet.querySelector('h3').textContent = title
    this.sheet.querySelector('p').textContent = text
    this.content.replaceChildren()
    this.sheet.scrollTop = 0
  }
  button(name, fn, disabled = false) {
    const b = document.createElement('button')
    b.textContent = name
    b.disabled = disabled
    b.onclick = () => {
      if (b.isConnected) fn()
    }
    this.content.append(b)
    return b
  }
  map(bella = this.w.c.s > 8000) {
    this.show(
      bella ? 'Bellavista' : 'Port Azure',
      'Select a place to set a waypoint. Visited locations appear in teal.',
      true,
    )
    chart(this, bella)
  }
  inventory() {
    const w = this.w,
      d = w.save.data
    this.show(
      'Inventory',
      quarter(w.c.x, w.c.s) +
        ' reputation  ' +
        (d.rep[quarter(w.c.x, w.c.s)] || 0) +
        '   ·   Stamina ' +
        Math.round(w.walker.stamina) +
        '%',
    )
    if (w.missions.active)
      this.button('Cancel ' + jobs[w.missions.active.kind][0], () => {
        this.close()
        w.missions.finish(false, 'Cancelled')
      })
    else this.button('Available jobs', () => this.board())
    this.button('Garage  ·  ' + Object.keys(d.owned).length + ' owned', () => {
      this.show('Owned vehicles', 'Select a car to locate it. Retrieve stored cars at the dealer or garage.')
      for (const key of Object.keys(d.owned))
        this.button(specs[key][0], () => {
          w.waypoint =
            w.cars.find((v) => v.key === key) || w.kit.locations.find((l) => l.type === 'garage').entrance
          this.close()
        })
    })
    if (w.mode === 'ON_FOOT')
      this.button((w.equipped ? 'Stow' : 'Equip') + ' pistol  ·  Q', () => {
        w.equipped = !w.equipped
        this.close()
      })
    for (const [item, count] of Object.entries(d.supplies)) {
      if (!count || !Object.hasOwn(snacks, item)) continue
      const [, energy, hp] = snacks[item]
      this.button(
        'Use ' + item + '  ×' + count + '  ·  +' + energy + (hp ? ' HP' : ' stamina'),
        () => {
          if (hp) w.wanted.hp = Math.min(100, w.wanted.hp + energy)
          else w.walker.stamina = Math.min(100, w.walker.stamina + energy)
          d.supplies[item]--
          w.save.write()
          this.close()
          w.notify(item + ' used')
        },
        (hp ? w.wanted.hp : w.walker.stamina) >= 100,
      )
    }
    if (d.items.length)
      this.button('Wardrobe', () => {
        this.show('Wardrobe', 'Select an item to wear it.')
        this.clothes(true)
      })
    this.button('City map  ·  M', () => this.map())
    this.button(
      w.boat ? 'Return craft to berth' : w.stuck ? 'Recover nearby' : 'Recover owned car on a street',
      () => {
        this.close()
        w.recover()
      },
      !!w.missions.active || !!w.wanted.level,
    )
    this.button('Controls', () =>
      this.show(
        'Free roam',
        'WASD jog or drive · Hold C to walk · Mouse drag or click to capture · Shift sprint · Space jump or handbrake · F board / exit · E interact · H horn · Q equip · Right mouse aim · Left mouse fire · R reload · Hold Z to surrender · X cancel · G retry · Escape pause or close.',
      ),
    )
  }
  board() {
    this.show('City jobs', 'Choose a job to review the route and reward.')
    const w = this.w
    const category = (title, keys = []) => {
      const label = document.createElement('h4')
      label.textContent = title
      this.content.append(label)
      for (const k of keys) this.button(jobs[k][0] + '   ·   $' + jobs[k][2], () => this.offer(k))
    }
    category('Passenger transport', ['fare', 'urgent'])
    category('Delivery contracts', ['delivery', 'luxury'])
    if ((w.save.data.rep[quarter(w.c.x, w.c.s)] || 0) >= 2)
      this.button('Priority courier   ·   $960', () => this.offer('priority'))
    category('Street challenges', ['race', 'speed', 'stunt'])
    category('Police pursuits')
    this.button(
      'Highway escape',
      () => {
        this.show(
          'Highway escape',
          'Replay the pursuit to Bellavista. Your purchases and balance are kept. No cash reward.',
        )
        this.button('Accept', () => {
          this.close()
          w.remember()
          w.game.retryPursuit()
        })
        this.button('Decline', () => this.close())
      },
      !!w.wanted.level,
    )
    category('Marina activities', ['rescue'])
    category('Special missions')
    for (const [type, k] of [
      ['bank', 'vault'],
      ['viewpoint', 'vista'],
    ]) {
      const l = w.kit.locations.find((o) => o.type === type)
      if (l)
        this.button(jobs[k][0] + '   ·   $' + jobs[k][2], () => {
          this.show(jobs[k][0], jobs[k][3] + '   Visit ' + l.title + ' to start.')
          this.button('Set waypoint', () => {
            w.waypoint = l.entrance
            this.close()
          })
          this.button('Decline', () => this.close())
        })
    }
  }
  offer(kind, npc) {
    const w = this.w,
      [name, seconds, pay, text] = jobs[kind]
    const plan = w.missions.plan(kind, npc)
    this.show(name, text + '   ·   ' + plan.name + '   ·   ' + seconds + ' s  ·  $' + pay + ' base')
    this.npc = npc
    this.button(
      'Accept',
      () => {
        this.close()
        if (!w.missions.start(kind, npc, plan)) w.notify('Finish your current activity first')
      },
      !!w.missions.active || !!w.wanted.level,
    )
    this.button('Decline', () => {
      if (w.missions.offer?.kind === kind) w.missions.offer = null
      this.close()
    })
  }
  context() {
    const w = this.w,
      c = w.c
    if (
      w.transition ||
      w.boat ||
      w.mode === 'SWIMMING' ||
      w.wanted.defeat ||
      w.wanted.level ||
      w.collectUntil > w.time
    )
      return
    const offer = w.missions.offer
    const nearby =
      offer &&
      !w.wanted.level &&
      Math.abs(c.speed) < 3 &&
      distance(offer.point, c) < (w.vehicle ? 8 : 3.4) &&
      w.land.grid.clear(c, offer.point)
    const action = nearby
      ? [
          offer.actor ? 'Talk' : offer.kind === 'delivery' ? 'Accept delivery' : offer.title,
          () => this.offer(offer.kind, offer.actor),
        ]
      : undefined
    if (w.vehicle) return action
    let closest = 2.85,
      npc
    for (const a of w.kit.population.pedestrians.values()) {
      const d = distance(c, a)
      if (d > closest || a.fall || a.hidden || a === w.missions.active?.actor) continue
      if (
        (a.x - c.x) * Math.sin(w.orbit) + (a.s - c.s) * Math.cos(w.orbit) < -0.23 * d ||
        !w.land.grid.clear(c, a)
      )
        continue
      closest = d
      npc = a
    }
    if (w.equipped)
      return npc && w.time >= w.wanted.robbable ? ['Demand cash', () => w.wanted.demand(npc)] : null
    for (const l of w.kit.locations) {
      if (distance(l.entrance, c) > 32) continue
      const inside = l.interior && interiorContains(l, c.x, c.s, 0.08)
      if (!inside && distance(l.entrance, c) > 2.8) continue
      if (l.type === 'viewpoint') return ['Take in the view', () => this.offer('vista')]
      if (!inside && !w.land.grid.clear(c, l.entrance)) continue
      if (l.terminal && w.waypoint === l.terminal && distance(c, l.terminal) >= 1.8) return
      if (l.terminal && inside && distance(c, l.terminal) < 1.8 && !w.missions.active)
        return ['Rob bank at terminal', () => this.puzzle(l)]
      return [l.label || l.title, () => this.business(l)]
    }
    if (action) return action
    if (npc) return ['Talk', () => this.talk(npc)]
  }
  interact() {
    this.context()?.[1]()
  }
  talk(a) {
    const w = this.w,
      again = w.time - w.recent.get(a.id) < 40
    const lines = [
      'Have you seen the view from the north loop?',
      'The fastest way to the water is past the marina.',
      'I hear they need couriers at Porto Cargo.',
      'I could use a lift across town.',
    ]
    this.show(a.district, again ? 'Back already?' : lines[(a.id + Math.floor(w.time / 17)) % lines.length])
    this.npc = a
    a.state = 'talk'
    a.yaw = Math.atan2(w.c.x - a.x, w.c.s - a.s)
    w.recent.set(a.id, w.time)
    if (!again && !w.missions.active)
      this.button('Offer a lift', () => this.offer(a.id % 3 ? 'fare' : 'urgent', a))
    this.button('Ask about the marina', () => {
      w.waypoint = w.kit.locations.find((l) => l.type === 'marina-rental').entrance
      this.close()
    })
    this.button('Goodbye', () => this.close())
  }
  purchase(cost, change) {
    if (!this.w.save.buy(cost, change)) {
      this.sheet.querySelector('p').textContent = 'Insufficient funds or already owned.'
      return false
    }
    this.close()
    this.w.notify('Purchased   −$' + cost)
    return true
  }
  business(l) {
    const w = this.w,
      d = w.save.data
    if (w.wanted.level || w.equipped) return
    this.show(l.title, l.label + '   ·   Choose an option')
    this.npc = [...w.kit.population.pedestrians.values()].find((a) => a.shop === l)
    switch (l.type) {
      case 'dealership':
        for (const [k, [name, price]] of Object.entries(specs))
          this.button(name + (d.owned[k] ? '  ·  Owned' : '  $' + price), () => this.dealer(l, k))
        break
      case 'garage':
        for (const k of Object.keys(d.owned)) this.button(specs[k][0], () => this.garage(l, k))
        break
      case 'bank':
        this.sheet.querySelector('p').textContent = 'Savings   $' + d.bank
        this.button(
          'Deposit $100',
          () => {
            if (
              w.save.buy(100, (d) => {
                d.bank += 100
              })
            )
              this.business(l)
          },
          d.money < 100,
        )
        this.button(
          'Withdraw $100',
          () => {
            if (d.bank >= 100) {
              d.bank -= 100
              d.money += 100
              w.save.write()
              this.business(l)
            }
          },
          d.bank < 100,
        )
        this.button(
          'Find the bank terminal',
          () => {
            w.waypoint = l.terminal
            this.close()
            w.notify('Walk to the lit terminal by the vault')
          },
          !!w.missions.active,
        )
        break
      case 'marina-rental':
        this.sheet.querySelector('p').textContent = 'Boats are free. Walk to a pier and press F.'
        for (const type of ['jet-ski', 'speedboat']) {
          this.button('Find a ' + type, () => {
            const b = w.kit.boats.find((b) => b.type === type && b.s > 12000 && distance(b, b.boarding) < 6)
            if (b) w.waypoint = b.boarding
            this.close()
            w.notify(b ? 'Press F at the pier' : 'All craft are out')
          })
        }
        this.button('Rescue a swimmer', () => this.offer('rescue'), !!w.missions.active)
        this.food(['Water', 'First aid kit'])
        break
      case 'passenger-pickup':
        this.button('Passenger desk', () => this.offer('fare'))
        break
      case 'delivery':
        this.button('Courier desk', () => this.offer('delivery'))
        break
      case 'clothing':
      case 'beach-entrance':
        this.clothes()
        break
      default:
        this.food(
          l.type === 'convenience'
            ? ['Water', 'Trail mix', 'First aid kit']
            : l.type === 'beach-cafe'
              ? ['Iced tea', 'Fruit cup']
              : ['Espresso', 'Focaccia'],
        )
    }
  }
  food(items) {
    const w = this.w
    for (const name of items) {
      const [cost, value, hp] = snacks[name]
      this.button(name + '   ·   $' + cost, () => {
        const stat = hp ? 'HP' : 'stamina'
        this.show(name, 'Restores ' + value + ' ' + stat + '. Use now or save for later in Tab.')
        this.button(
          'Buy and use   ·   $' + cost,
          () => {
            if (
              this.purchase(cost, () => {
                if (hp) w.wanted.hp = Math.min(100, w.wanted.hp + value)
                else w.walker.stamina = Math.min(100, w.walker.stamina + value)
              })
            )
              w.notify(name + '   ·   ' + Math.ceil(hp ? w.wanted.hp : w.walker.stamina) + ' ' + stat)
          },
          (hp ? w.wanted.hp : w.walker.stamina) >= 100,
        )
        this.button('Buy for later   ·   $' + cost, () =>
          this.purchase(cost, (d) => {
            d.supplies[name] = (d.supplies[name] || 0) + 1
          }),
        )
      })
    }
  }
  clothes(ownedOnly = false) {
    const w = this.w,
      d = w.save.data
    const show = (name, price, change, owned = d.items.includes(name)) => {
      if (ownedOnly && !owned) return
      this.button(name + (owned ? '   ·   Owned' : '   ·   $' + price), () => {
        const draft = { ...d }
        change(draft)
        this.show(name, owned ? 'Try on your selection.' : 'Try it on before you buy.')
        this.fitting = draft
        this.button(owned ? 'Apply' : 'Buy and wear   ·   $' + price, () => {
          if (
            this.purchase(owned ? 0 : price, (data) => {
              change(data)
              if (!owned) data.items.push(name)
            })
          )
            w.notify('Wearing ' + name)
        })
        this.button('Back to wardrobe', () => {
          this.show('Wardrobe')
          this.clothes(ownedOnly)
        })
      })
    }
    for (const [i, name] of ['Original', 'Marina blue', 'Sunset ochre'].entries())
      show(
        name,
        110,
        (data) => {
          data.outfit = data.trousers = i
        },
        !i || d.items.includes(name),
      )
    for (const [i, color] of ['Classic', 'Navy', 'Tan', 'Sage', 'Burgundy'].entries()) {
      for (const [key, type, price] of [
        ['outfit', 'jacket', 65],
        ['trousers', 'trousers', 45],
      ]) {
        const name = color + ' ' + type
        show(
          name,
          price,
          (data) => {
            data[key] = i
          },
          !i || d.items.includes(name),
        )
      }
    }
    for (const item of ['Leather trainers', 'Aviator shades'])
      show(item, 70, (data) => {
        data[item] = !data[item]
      })
  }
  puzzle(l) {
    if (this.w.wanted.level || this.w.missions.active || distance(this.w.c, l.terminal) > 1.8) return
    const seq = Array.from({ length: 4 }, () => Math.floor(Math.random() * 3))
    const keys = ['◆', '●', '▲']
    this.show(
      'Bank robbery',
      'Copy these four symbols in order to open the vault. The alarm will alert police.  ' +
        seq.map((i) => keys[i]).join('   '),
    )
    let n = 0
    for (const [i, k] of keys.entries())
      this.button(k, () => {
        if (seq[n++] !== i) {
          this.close()
          this.w.wanted.report(1)
          this.w.notify('Wrong code · Escape the police before trying again')
          return
        }
        this.sheet.querySelector('small').textContent = n + ' / 4'
        if (n === 4) {
          this.close()
          this.w.missions.start('vault')
        }
      })
  }
  swatches(mods) {
    const row = document.createElement('div')
    row.className = 'swatches'
    for (const paint of paints) {
      const b = this.button('', () => {
        mods.paint = paint
      })
      b.style.background = '#' + paint.toString(16).padStart(6, '0')
      b.setAttribute('aria-label', 'Paint ' + b.style.background)
      row.append(b)
    }
    this.content.append(row)
  }
  delivery(l, k) {
    const w = this.w,
      v = w.retrieve(k, l.vehicleSpawns[0])
    if (v) {
      this.close()
      w.notify('Parked outside · F to enter')
    } else this.sheet.querySelector('p').textContent = 'Parking blocked. Try again in a moment.'
  }
  dealer(l, k) {
    const w = this.w,
      d = w.save.data,
      [name, cost, p, g, b] = specs[k]
    this.show(
      name,
      'Power ' +
        Math.round(100 * p) +
        '   /   Grip ' +
        Math.round(100 * g) +
        '   /   Brakes ' +
        Math.round(100 * b),
    )
    const display = w.cars.find((v) => v.display && distance(v, l.entrance) < 14)
    const mods = { paint: paints[0], ...d.owned[k] }
    if (display && k !== 'aurex') {
      const old = { ...display }
      display.model = k === 'performance' ? 'sport' : k
      display.mods = mods
      display.y = l.interior.floor + 0.09
      this.preview = display
      this.restore = () => {
        Object.assign(display, old)
        display.mods = old.mods
        display.y = old.y
      }
      this.swatches(mods)
    }
    if (d.owned[k]) this.button('Retrieve outside', () => this.delivery(l, k))
    else
      this.button('Purchase  ·  $' + cost, () => {
        if (d.owned[k]) return
        if (
          this.purchase(cost, (d) => {
            d.owned[k] = { ...mods }
          })
        )
          this.delivery(l, k)
      })
    this.button('Compare vehicles', () => this.business(l))
  }
  garage(l, key) {
    const w = this.w,
      v = w.cars.find((v) => v.key === key)
    this.show(specs[key][0], 'Select a finish to preview your car.')
    this.button('Retrieve / recover outside', () => this.delivery(l, key))
    if (!v || distance(w.c, v) > 55 || v.flood) return
    const old = v.mods,
      draft = { ...old }
    this.preview = v
    v.mods = draft
    this.restore = () => {
      v.mods = old
    }
    this.swatches(draft)
    for (const [k, label] of [
      ['matte', 'Matte paint'],
      ['wheels', 'Bronze wheels'],
      ['tint', 'Privacy glass'],
      ['tune', 'Sport tune'],
    ]) {
      const b = this.button(label + (draft[k] ? '  ✓' : ''), () => {
        draft[k] = !draft[k]
        b.textContent = label + (draft[k] ? '  ✓' : '')
      })
    }
    this.button('Apply changes  ·  $125', () => {
      if (Object.keys(draft).some((k) => draft[k] !== old[k]))
        this.purchase(125, () => {
          Object.assign(old, draft)
        })
    })
    this.button(
      'Repair  ·  $75',
      () =>
        this.purchase(75, () => {
          v.damage = 0
        }),
      !v.damage,
    )
  }
  draw() {
    const w = this.w
    document.body.classList.toggle('exploring', w.active)
    if (!w.active || this.open) return
    const m = w.missions,
      t = w.wanted,
      d = w.save.data
    w.inside = null
    for (const l of w.kit.locations) {
      if (distance(w.c, l.entrance) > 32) continue
      if (l.interior && interiorContains(l, w.c.x, w.c.s, 0.01)) w.inside = l
      if (!d.found.includes(l.id)) {
        d.found.push(l.id)
        w.save.write()
      }
    }
    const cash = '$' + d.money.toLocaleString()
    label(
      'account',
      cash +
        '   ' +
        Math.ceil(t.hp) +
        ' HP' +
        (t.level
          ? '  ' +
            '★'.repeat(t.level) +
            '\n' +
            (t.contact && t.arrest
              ? 'Arrest ' + Math.min(100, Math.floor((100 * t.arrest) / 2.6)) + '%'
              : t.search
                ? 'Searching'
                : t.near
                  ? 'Police nearby'
                  : 'Pursuit')
          : '') +
        (w.equipped ? '\n' + (t.reload ? 'Reloading' : t.ammo + ' / 8') : ''),
    )
    label('toast', w.p.evaded >= 5 && w.time < w.until ? w.message : '')
    const cross = el('reticle')
    cross.hidden = !w.equipped
    const spread = 1 + t.kick * 18 + (w.aim ? 0 : 0.42) + Math.abs(w.c.speed) * 0.032
    cross.style.transform = 'translate(-50%,-50%) scale(' + spread + ')'
    cross.style.borderColor = t.reload ? '#ffbe65' : 'white'
    const damage = el('damage')
    damage.style.opacity = Math.max(0, 1 - (w.time - t.damageAt) * 2)
    damage.style.transform = 'rotate(' + (t.direction || 0) + 'rad)'
    el('defeat').style.opacity = t.defeat ? Math.min(0.97, (w.time + 2.8 - t.defeat) * 0.49) : 0
    const task = m.target
    label(
      'task',
      task
        ? m.title +
            '   ·   ' +
            Math.round(distance(task, w.c)) +
            ' m' +
            (m.active ? '\n' + m.active.text + '   ·   X cancel' : '')
        : '',
    )
    if (!this.next || w.time >= this.next || w.time < this.next - 1) {
      w.p.exploreNav = navigation(w)
      this.next = w.time + 0.22
    }
    const context = this.context()
    const access =
      !w.transition &&
      Math.abs(w.c.speed) < (w.vehicle || w.boat ? 2.6 : 4.5) &&
      (w.mode !== 'ON_FOOT' || w.walker.grounded) &&
      nearestAccess(w)
    const prompt =
      w.transition || t.defeat
        ? ''
        : w.collectUntil > w.time
          ? 'Collecting cash…'
          : w.stuck
            ? 'B   Recover'
            : t.level && t.near && Math.abs(w.c.speed) < 0.86 && !t.surrender
              ? 'Hold Z   Surrender'
              : w.equipped && !t.ammo && !t.reload
                ? 'R   Reload'
                : w.aim
                  ? ''
                  : access && !w.vehicle
                    ? 'F   ' + (access.boat?.type || 'Enter vehicle')
                    : context
                      ? 'E   ' + context[0]
                      : access
                        ? 'F   Exit'
                        : ''
    label('prompt', prompt)
  }
}
