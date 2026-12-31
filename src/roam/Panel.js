import { quarter } from '../city/Network.js'
import { interiorContains } from '../city/Places.js'
import { jobs } from './Activities.js'
import { distance } from './Terrain.js'
import { nearestAccess } from './Access.js'
import { specs } from './Motion.js'
import { chart, navigation } from './Map.js'
import { paints, fresh } from './Save.js'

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
      '<div id="account"></div><div id="task"></div><div id="prompt"></div><div id="toast"></div><div id="reticle" hidden></div><section hidden><small></small><h3></h3><p></p><div id="contents"></div><button class="back">Close  ·  Esc</button></section>'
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
    this.preview = null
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
      this.button((w.equipped ? 'Stow' : 'Equip') + ' signal launcher  ·  Q', () => {
        w.equipped = !w.equipped
        this.close()
      })
    if (d.items.length)
      this.button('Wardrobe & passes', () => {
        this.show('Personal kit', d.items.join('  /  '))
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
        'WASD jog or drive · Hold C to walk · Mouse drag or click to capture · Shift sprint · Space jump or handbrake · F board / exit · E interact · H horn · Q equip · Right mouse aim · Left mouse fire · R reload · X cancel · G retry · Escape pause or close.',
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
    if (w.transition || w.boat || w.mode === 'SWIMMING') return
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
    if (npc && w.equipped) return ['Demand cash', () => w.wanted.demand(npc)]
    for (const l of w.kit.locations) {
      if (distance(l.entrance, c) > 19) continue
      const inside = l.interior && interiorContains(l, c.x, c.s, 0.08)
      if (!inside && distance(l.entrance, c) > 2.8) continue
      if (l.type === 'viewpoint') return ['Take in the view', () => this.offer('vista')]
      if (!inside && !w.land.grid.clear(c, l.entrance)) continue
      return [l.title, () => this.business(l)]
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
    this.show(l.title, 'Welcome in. How can I help?')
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
          'Midnight ledger  ·  Special job',
          () => this.puzzle(),
          !!w.missions.active || !!w.wanted.level || !interiorContains(l, w.c.x, w.c.s),
        )
        break
      case 'marina-rental':
        for (const [k, price] of [
          ['jet-ski', 850],
          ['speedboat', 1900],
        ]) {
          this.button(
            'Rent ' + k + '  ·  $60',
            () => {
              if (this.purchase(60, () => w.rentals.add(k)))
                w.waypoint = { x: k === 'jet-ski' ? -268 : -257, s: 12723 }
            },
            w.permit(k),
          )
          this.button(
            'Buy ' + k + '  ·  $' + price,
            () => {
              if (!d.items.includes(k) && this.purchase(price, (d) => d.items.push(k)))
                w.waypoint = { x: k === 'jet-ski' ? -268 : -257, s: 12723 }
            },
            d.items.includes(k),
          )
        }
        this.button('Rescue call', () => this.offer('rescue'))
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
        for (const [name, cost, energy] of [
          ['Espresso', 8, 22],
          ['Focaccia', 16, 60],
        ])
          this.button(
            name + '  ·  $' + cost,
            () =>
              this.purchase(cost, () => {
                w.walker.stamina = Math.min(100, w.walker.stamina + energy)
              }),
            w.walker.stamina >= 100,
          )
    }
  }
  clothes(ownedOnly = false) {
    const w = this.w,
      d = w.save.data
    for (const [i, name] of ['Original', 'Marina blue', 'Sunset ochre'].entries()) {
      const owned = !i || d.items.includes(name)
      if (ownedOnly && !owned) continue
      this.button(
        name + (owned ? '' : '  ·  $110'),
        () =>
          this.purchase(owned ? 0 : 110, (d) => {
            d.outfit = i
            if (!owned) d.items.push(name)
          }),
        d.outfit === i,
      )
    }
    for (const item of ['Leather trainers', 'Aviator shades']) {
      const owned = d.items.includes(item)
      if (!ownedOnly || owned)
        this.button(item + (owned ? ' · Toggle' : ' · $70'), () =>
          this.purchase(owned ? 0 : 70, (d) => {
            if (!owned) d.items.push(item)
            d[item] = !d[item]
          }),
        )
    }
  }
  puzzle() {
    const seq = Array.from({ length: 4 }, () => Math.floor(Math.random() * 3))
    const keys = ['◆', '●', '▲']
    this.show('Midnight ledger', 'Repeat the pattern  ' + seq.map((i) => keys[i]).join('   '))
    let n = 0
    for (const [i, k] of keys.entries())
      this.button(k, () => {
        if (seq[n++] !== i) {
          this.close()
          this.w.wanted.report(1)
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
      if (distance(w.c, l.entrance) > 17) continue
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
        (t.level
          ? '  ' +
            '★'.repeat(t.level) +
            '\n' +
            (t.arrest ? 'Detained in ' + Math.ceil(4 - t.arrest) + ' s' : t.search ? 'Searching' : 'Pursuit')
          : '') +
        (w.equipped ? '\n' + (t.reload ? 'Reloading' : t.ammo + ' / 8') : ''),
    )
    label('toast', w.p.evaded >= 5 && w.time < w.until ? w.message : '')
    el('reticle').hidden = !w.aim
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
    label(
      'prompt',
      w.transition
        ? ''
        : [
            w.stuck ? 'B   Recover' : '',
            context ? 'E   ' + context[0] : '',
            access ? 'F   ' + (w.boat || w.vehicle ? 'Exit' : access.boat?.type || 'Enter vehicle') : '',
          ]
            .filter(Boolean)
            .join('    /    '),
    )
  }
}
