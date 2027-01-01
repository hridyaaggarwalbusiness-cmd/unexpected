import { MathUtils as M } from 'three'
import { quarter, random, nearest, station, clamp } from '../city/Network.js'
import { waterHeight } from '../city/Marina.js'
import { distance, offset, ramps } from './Terrain.js'
import { character, body } from '../city/Humanoid.js'
import { actor } from './View.js'
import { seatPoint, doorPoint } from './Access.js'

const hotel = { x: -5, s: 12946 },
  port = { x: 491, s: 12942 },
  cafe = { x: -212, s: 13110 }
const marina = { x: -214, s: 12723 }
const pt = (x, s) => ({ x, s })
export const jobs = {
  fare: ['Passenger', 125, 450, 'Take me to my stop? A smooth ride earns a tip.'],
  stranded: ['Stranded driver', 150, 480, 'My hatchback broke down. Could you take me to the garage?'],
  priority: [
    'Priority courier',
    78,
    960,
    'Your name came up at the docks. Collect the priority shipment before the ferry leaves.',
  ],
  urgent: ['Urgent ride', 84, 500, 'I missed my bus. Can you get me there quickly?'],
  delivery: ['Express parcel', 104, 650, 'This parcel has to reach the waterfront.'],
  race: ['Street sprint', 95, 1450, 'First through the marked gates wins.'],
  luxury: ['Deliver a sports car', 128, 1300, 'Bring our silver Veloce to the garage without a scratch.'],
  rescue: [
    'Harbour rescue',
    165,
    950,
    'A swimmer is stranded offshore. Take a rescue craft and bring them back.',
  ],
  stunt: ['Ramp jump', 115, 680, 'Launch from a striped ramp and land on four wheels.'],
  speed: ['Speed test', 100, 880, 'Pass each gate above 72 km/h.'],
  vista: ['Scenic lookout', 8, 100, 'Take a moment above the city.'],
  vault: ['Bank robbery', 155, 1750, 'Use the terminal by the vault. Escape the police and reach the depot.'],
}
const routes = [
  [pt(0, 12690), pt(0, 12910), pt(0, 13080), pt(128, 13080)],
  [pt(128, 12910), pt(128, 12690), pt(316, 12690), pt(496, 12690)],
  [pt(496, 12910), pt(316, 12910), pt(316, 13080), pt(128, 13080)],
]
export const listOffers = ['fare', 'urgent', 'delivery', 'race', 'luxury', 'rescue', 'stunt', 'speed']
export class Activities {
  constructor(w) {
    this.w = w
    w.missions = this
    this.guest = character(body(2))
    w.view.group.add(this.guest)
    this.guest.visible = false
    this.rng = random(w.d.seed * 293 + 723)
    this.reset()
    for (const name of ['arrival', 'resume']) w.addEventListener(name, () => this.reset())
    w.addEventListener('impact', () => {
      if (this.active) this.active.penalty += w.c.crash
    })
  }
  reset() {
    this.offer = this.active = this.retry = null
    this.next = this.w.time + 8
    this.index = 0
    this.guest.visible = false
    this.state = 'AVAILABLE'
    this.ambient = null
  }
  get target() {
    return this.active?.goal || this.w.waypoint
  }
  get title() {
    const a = this.active
    if (!a) return this.w.waypoint ? 'Waypoint' : undefined
    return jobs[a.kind][0] + '  ·  ' + Math.ceil(a.remaining) + ' s'
  }
  locksExit() {
    return ['boarding', 'riding', 'leaving'].includes(this.active?.stage)
  }
  addCar(v) {
    v.y ??= this.w.land.getRoadHeight(v.x, -v.s)
    this.w.cars.push(v)
    this.w.kit.parked.push(v)
    return v
  }
  remove(v) {
    if (!v) return
    for (const list of [this.w.kit.parked, this.w.cars]) {
      const i = list.indexOf(v)
      if (i >= 0) list.splice(i, 1)
    }
  }
  director() {
    const w = this.w,
      c = w.c
    if (
      this.offer?.actor &&
      (this.offer.actor.fall || w.kit.population.pedestrians.get(this.offer.actor.id) !== this.offer.actor)
    ) {
      this.offer = null
      this.next = w.time + 7
    }
    if (w.time < this.next || this.active || w.wanted?.level || w.transition) return
    if (this.offer) {
      if (this.offer.actor && w.kit.population.pedestrians.has(this.offer.actor.id)) this.offer.actor.wait = 0
      this.offer = null
      this.next = w.time + 9
      return
    }
    const district = quarter(c.x, c.s)
    const first = this.index++ === 0
    const kind = first
      ? 'fare'
      : ['Waterfront', 'Beach'].includes(district) && this.rng() < 0.45
        ? 'rescue'
        : listOffers[(this.index - 1) % listOffers.length]
    const npc = [...w.kit.population.pedestrians.values()]
      .filter((a) => !a.fall && !a.hidden && !a.activity && !a.edge.cross && distance(a, c) < 47)
      .sort((a, b) => distance(a, c) - distance(b, c))[0]
    const ride = ['fare', 'urgent'].includes(kind)
    const point =
      ride && npc
        ? npc
        : kind === 'rescue'
          ? marina
          : kind === 'delivery'
            ? port
            : kind === 'stunt'
              ? ramps[0]
              : kind === 'luxury'
                ? pt(3, 12565)
                : hotel
    this.offer = { kind, actor: ride ? npc : null, point, title: jobs[kind][0] }
    this.next = w.time + 38
    if (!first && !this.ambient) {
      const road = nearest(c.x, c.s),
        u = station(road, c.x, c.s),
        dir = u > road.length / 2 ? -1 : 1
      const i = kind === 'race' ? 4 : this.index % 4
      const cars = [],
        placeCar = (model, lateral, along, police = false) => {
          const v = this.addCar({
            x: road.a.x + road.dx * (u + dir * along) + road.ds * lateral,
            s: road.a.s + road.ds * (u + dir * along) - road.dx * lateral,
            yaw: Math.atan2(-dir * road.dx, -dir * road.ds),
            id: 4,
            model,
            locked: true,
            police,
            braking: i === 0,
          })
          cars.push(v)
        }
      const lane = road.width - 1.4
      if (i === 0 || i === 4) {
        const along = Math.min(68, (dir > 0 ? road.length - u : u) - 9)
        if (along < 28) return
        const pos = pt(
          road.a.x + road.dx * (u + dir * along) + road.ds * lane,
          road.a.s + road.ds * (u + dir * along) - road.dx * lane,
        )
        const driver = pt(pos.x + road.ds * 2.25, pos.s - road.dx * 2.25)
        if (w.blocked(pos.x, pos.s, 1.35) || w.blocked(driver.x, driver.s, 0.35)) return
        placeCar(i === 4 ? 'sport' : 'hatch', lane, along)
        const job = i === 4 ? 'race' : 'stranded'
        this.offer = { kind: job, point: driver, title: jobs[job][0], roadside: true }
      }
      if (i === 1) {
        placeCar('sport', dir * 2, 65)
        placeCar('police', dir * 2, 80, true)
      }
      if (i === 2) placeCar('truck', dir * 2, 74)
      if (i === 3) placeCar('van', lane, 67)
      this.ambient = { cars, i, end: w.time + (this.offer.roadside ? 39 : 18), drop: w.time + 1 }
    }
  }
  ambientStep(dt) {
    const a = this.ambient,
      w = this.w
    if (!a) return
    const drive = a.i === 1 || a.i === 2
    for (const v of a.cars) {
      if (drive) {
        const speed = a.i === 1 ? 23 : 9
        const next = offset(v, 0, dt * speed)
        if (w.land.sample(next.x, next.s).kind !== 'asphalt') {
          a.end = 0
          break
        }
        Object.assign(v, next)
        v.y = w.land.getRoadHeight(v.x, -v.s)
        v.spin = (v.spin || 0) + (speed * dt) / 0.34
      }
      if (w.time >= a.drop && (a.i === 2 || a.i === 3)) {
        w.view.effects?.drop(offset(v, -1.7, -3), 'cargo')
        a.drop = w.time + 1.8
      }
    }
    if (w.time > a.end || distance(w.c, a.cars[0]) > 240) {
      for (const v of a.cars) this.remove(v)
      this.ambient = null
      if (this.offer?.roadside) this.offer = null
    }
  }
  // Freeze the route while its offer is on screen. Accepting the job uses
  // the exact same drop-off, even for a procedurally selected passenger.
  plan(kind, npc) {
    const choose = (arr) => arr[Math.floor(this.rng() * arr.length)]
    if (kind === 'fare' || kind === 'urgent') {
      const destination = choose(
        [port, cafe, marina, pt(4, 12568)].filter((p) => distance(npc || hotel, p) > 100),
      )
      return {
        destination,
        name:
          destination === port
            ? 'Porto Cargo'
            : destination === cafe
              ? 'Onda Bar'
              : destination === marina
                ? 'Porto Nautica'
                : 'Veloce GT',
      }
    }
    if (kind === 'delivery' || kind === 'priority') {
      const destination = choose([marina, cafe])
      return {
        destination,
        name: destination === marina ? 'Porto Cargo → Porto Nautica' : 'Porto Cargo → Onda Bar',
      }
    }
    if (kind === 'race' || kind === 'speed') {
      const route = choose(routes)
      return {
        route,
        name: quarter(route[0].x, route[0].s) + ' → ' + quarter(route.at(-1).x, route.at(-1).s),
      }
    }
    if (kind === 'stunt') {
      const ramp = choose(ramps)
      return { ramp, name: quarter(ramp.x, ramp.s) + ' ramp' }
    }
    return {
      name:
        { rescue: 'Porto Nautica → Outer bay → Pier', vista: 'Belvedere', vault: 'Banca Ligure → Depot' }[
          kind
        ] || 'Officina 08',
    }
  }
  start(kind, npc, plan = this.plan(kind, npc)) {
    const w = this.w
    if (!jobs[kind] || this.active || w.transition || w.wanted?.level) return false
    const variants = w.kit.population.variants
    if (variants) {
      this.guest.geometry = variants[(npc?.id ?? 2) % variants.length][1]
      this.guest.scale.fromArray(this.guest.geometry.userData.scale)
    }
    const id = w.save.issue()
    const a = (this.active = { id, kind, remaining: jobs[kind][1], stage: 'accepted', index: 0, penalty: 0 })
    const roadside = this.offer?.roadside ? this.offer.point : null
    this.state = 'ACCEPTED'
    this.retry = this.offer = null
    w.waypoint = null
    w.p.exploreNav = null
    if (w.panel) w.panel.next = 0
    if (kind === 'fare' || kind === 'urgent' || kind === 'stranded') {
      a.pickup = npc ? pt(npc.x, npc.s) : hotel
      a.goal = a.pickup
      a.text = 'Stop beside the passenger'
      a.destination = plan.destination
      if (kind === 'stranded') {
        a.goal = a.pickup = roadside || pt(4, 12568)
        a.destination = pt(490, 12724)
      }
      if (npc) {
        a.actor = npc
        npc.heldUntil = w.p.time + jobs[kind][1]
      }
    }
    if (kind === 'delivery' || kind === 'priority') {
      a.goal = port
      a.destination = plan.destination
      a.text = 'Collect the parcel at Porto Cargo'
    }
    if (kind === 'luxury') {
      const spot = w.parking(pt(6.6, 12567))
      if (!spot) {
        this.active = null
        w.notify('Showroom lane blocked')
        return false
      }
      a.car = this.addCar({ ...spot, yaw: 0, model: 'sport', id: 0, mods: { paint: 0xe2e4ef }, damage: 0 })
      a.goal = spot
      a.text = 'Enter the silver Veloce · F'
    }
    if (kind === 'race' || kind === 'speed') {
      a.route = plan.route
      a.goal = a.route[0]
      a.text = 'Drive to the start gate'
    }
    if (kind === 'rescue') {
      a.goal = pt(-268, 12723)
      a.text = 'Board a rescue craft at the pier · F'
      a.swimmer = pt(-314 - this.rng() * 31, 12758 + this.rng() * 82)
    }
    if (kind === 'stunt') {
      a.goal = plan.ramp
      a.text = 'Approach from the south · launch north'
    }
    if (kind === 'vista') {
      w.scenic = w.time + 5
      a.text = 'Coastal panorama'
      a.goal = pt(w.c.x, w.c.s)
    }
    if (kind === 'vault') {
      a.goal = pt(495, 13080)
      a.text = 'Escape the police and reach the depot'
      const bank = w.kit.locations.find((l) => l.type === 'bank')
      if (bank && distance(w.c, bank.terminal) < 1.8) {
        w.collectUntil = w.time + 1.7
        w.alarm = { ...bank.terminal, end: w.time + 28 }
        w.stop()
        for (const person of w.kit.population.pedestrians.values())
          if (distance(person, w.c) < 26) {
            person.heldUntil = 0
            person.delay = w.p.time + 0.15 + person.rng() * 0.42
            person.stimulus = 'alarm'
            person.source = { x: w.c.x, s: w.c.s }
          }
      }
      w.wanted.report(3)
    }
    this.state = 'ACTIVE'
    w.until = 0
    return true
  }
  finish(success, reason = 'Time expired') {
    const a = this.active,
      w = this.w
    if (!a) return
    this.active = null
    w.p.exploreNav = null
    if (w.panel) w.panel.next = 0
    w.scenic = w.collectUntil = 0
    this.state = success ? 'COMPLETED' : 'FAILED'
    if (success) {
      const base = jobs[a.kind][2],
        rep = w.save.data.rep[quarter(w.c.x, w.c.s)] || 0
      const fare = ['fare', 'urgent'].includes(a.kind)
      const reward = Math.round(
        base * (fare ? clamp(0.78 + (0.22 * a.remaining) / jobs[a.kind][1] - 0.17 * a.penalty, 0.46, 1) : 1) +
          Math.min(100, Math.max(0, rep) * 10),
      )
      if (w.save.reward(a.id, a.kind, reward, w.c)) {
        this.state = 'REWARD'
        w.notify(jobs[a.kind][0] + ' complete   +$' + reward)
      }
    } else {
      this.retry = reason === 'Cancelled' || a.kind === 'vault' || a.kind === 'vista' ? null : a.kind
      w.notify(reason + (this.retry ? '   ·   G  Retry' : ''))
    }
    if (a.actor) {
      a.actor.heldUntil = 0
      a.actor.hidden = false
    }
    if (a.car && a.car === w.vehicle) {
      w.vehicle.locked = false
      w.vehicle.temporary = true
    } else if (a.car && a.car === w.transition?.v) {
      this.remove(a.car)
      w.transition = null
      w.mode = 'ON_FOOT'
    } else this.remove(a.car)
    this.remove(a.rival)
    this.guest.visible = false
    this.next = w.time + 15
    this.state = 'CLEANUP'
  }
  tick(dt) {
    this.ambientStep(dt)
    this.director()
    const w = this.w,
      a = this.active,
      c = w.c
    if (!a) return
    if ((a.remaining -= dt) <= 0) return this.finish(false)
    const near = distance(c, a.goal) < 11,
      stop = near && Math.abs(c.speed) < 1.5
    switch (a.kind) {
      case 'fare':
      case 'stranded':
      case 'urgent': {
        if (
          a.stage === 'accepted' &&
          stop &&
          distance(c, a.goal) < 7.5 &&
          w.vehicle &&
          !w.transition &&
          w.land.grid.clear(c, a.goal)
        ) {
          if (!this.passengerDoor(a, false)) break
          a.stage = 'boarding'
          a.boardTime = clamp(distance(a.pickup, doorPoint(w.vehicle, a.side)) * 0.345 + 0.55, 1.65, 3.55)
          a.since = w.time
          a.carriage = w.vehicle
          a.text = 'Passenger boarding'
          if (a.actor) a.actor.hidden = true
        }
        if (a.stage === 'boarding' && w.time - a.since > a.boardTime) {
          a.stage = 'riding'
          a.goal = a.destination
          a.text = 'Drive smoothly · stop at the marker'
        } else if (a.stage === 'riding' && stop) {
          if (!this.passengerDoor(a, true)) break
          a.stage = 'leaving'
          a.since = w.time
          a.text = 'Dropping off passenger'
        } else if (a.stage === 'leaving' && w.time - a.since > 1.65) return this.finish(true)
        break
      }
      case 'priority':
      case 'delivery':
        if (stop) {
          if (a.stage === 'carrying') return this.finish(true)
          a.stage = 'carrying'
          a.goal = a.destination
          a.text = 'Deliver the parcel · stop at the marker'
        }
        break
      case 'luxury':
        if (a.car.damage > 0.28) return this.finish(false, 'Car damaged')
        if (w.vehicle === a.car) {
          if (a.stage === 'driving' && stop) return this.finish(true)
          a.stage = 'driving'
          a.goal = pt(490, 12724)
          a.text = 'Deliver to Officina 08 · avoid damage'
        }
        break
      case 'rescue':
        if (!w.boat) {
          if (a.stage !== 'accepted') return this.finish(false, 'Left the rescue craft')
          a.goal = pt(-268, 12723)
          a.text = 'Board at the pier · F'
          break
        }
        if (a.stage === 'accepted') {
          a.goal = a.swimmer
          a.stage = 'at sea'
          a.text = 'Slow down beside the swimmer'
        } else if (a.stage === 'at sea' && stop) {
          a.stage = 'rescued'
          a.goal = pt(-281, 12723)
          a.text = 'Stop at the pier with the survivor'
        } else if (a.stage === 'rescued' && stop) return this.finish(true)
        break
      case 'stunt':
        if (distance(c, a.goal) < 29 && c.s > a.goal.s + 8 && c.contacts === 0 && w.vehicle)
          a.air = (a.air || 0) + dt
        if (a.air > 0.19 && c.contacts === 4 && w.vehicle) return this.finish(c.impact < 0.92, 'Hard landing')
        break
      case 'race':
      case 'speed':
        if (a.rival) {
          const v = a.rival,
            goal = a.route[v.gate],
            d = distance(v, goal)
          v.yaw = Math.atan2(goal.x - v.x, goal.s - v.s)
          const step = dt * Math.min(29, 16 + (w.save.data.completed.race || 0) * 1.4)
          v.x += step * Math.sin(v.yaw)
          v.s += step * Math.cos(v.yaw)
          v.y = w.land.getRoadHeight(v.x, -v.s)
          v.spin += step / 0.34
          if (d < 2 && ++v.gate === a.route.length) return this.finish(false, 'Rival finished first')
        }
        if (near && w.vehicle) {
          if (a.index && a.kind === 'speed' && c.speed < 20) {
            a.text = 'Cross the gate above 72 km/h'
            break
          }
          if (!a.index && a.kind === 'race')
            a.rival = this.addCar({
              ...offset(c, 3, -5),
              model: 'sport',
              id: 5,
              yaw: c.yaw,
              gate: 1,
              spin: 0,
              locked: true,
            })
          if (++a.index === a.route.length) return this.finish(true)
          a.goal = a.route[a.index]
          a.text =
            'Gate ' + a.index + ' / 3' + (a.kind === 'speed' ? ' · 72 km/h minimum' : ' · beat the Veloce')
        }
        break
      case 'vault':
        a.text =
          w.collectUntil > w.time
            ? 'Collect the cash'
            : w.wanted.level
              ? 'Escape the police'
              : 'Go to the depot'
        if (near && !w.wanted.level) return this.finish(true)
        break
      case 'vista':
        if (w.scenic <= w.time) return this.finish(true)
    }
  }
  passengerDoor(a, leaving) {
    const w = this.w,
      v = w.vehicle
    const first =
      !leaving && distance(a.pickup, doorPoint(v, -1)) < distance(a.pickup, doorPoint(v, 1)) ? -1 : 1
    for (const side of [first, -first]) {
      const p = doorPoint(v, side)
      const approach = leaving ? offset(v, side * 2.65, 0) : a.pickup
      if (w.blocked(p.x, p.s, 0.27, v, false, undefined, a.actor) || !w.land.grid.clear(approach, p, 0.23))
        continue
      if (leaving && w.blocked(approach.x, approach.s, 0.27, v)) continue
      a.side = side
      return true
    }
    a.text = 'Move to a clear kerb'
    return false
  }
  draw() {
    const a = this.active,
      w = this.w,
      g = this.guest
    g.visible = false
    if (!a) {
      if (this.offer?.roadside && distance(this.offer.point, w.c) < 98) {
        const p = this.offer.point
        actor(
          g,
          { ...p, y: w.land.getRoadHeight(p.x, -p.s), yaw: Math.atan2(w.c.x - p.x, w.c.s - p.s) },
          'request',
          w.time,
        )
      }
      return
    }
    if (a.pickup) {
      if (
        a.stage === 'accepted' &&
        a.actor &&
        !a.actor.hidden &&
        w.kit.population.pedestrians.get(a.actor.id) === a.actor
      )
        return
      const v = a.carriage
      if (!v)
        return actor(
          g,
          { ...a.pickup, y: w.land.getRoadHeight(a.pickup.x, -a.pickup.s), yaw: 1.57 },
          'request',
          w.time,
        )
      const leaving = a.stage === 'leaving',
        u = leaving ? 1 - (w.time - a.since) / 1.65 : clamp((w.time - a.since) / a.boardTime, 0, 1)
      const p = doorPoint(v, a.side),
        seat = seatPoint(v, 1),
        outside = leaving ? offset(v, a.side * 2.65, 0) : a.pickup
      const t = M.smoothstep(u, 0.65, 1),
        f = clamp(u / 0.65, 0, 1)
      const x = M.lerp(M.lerp(outside.x, p.x, f), seat.x, t),
        s = M.lerp(M.lerp(outside.s, p.s, f), seat.s, t)
      actor(
        g,
        { x, s, y: M.lerp(w.land.getRoadHeight(x, -s), seat.y, t), yaw: v.yaw },
        t === 1 ? 'sit' : t ? 'entry' : 'walk',
        w.time,
        { progress: t, distance: f * distance(p, outside) },
      )
    }
    if (a.swimmer) {
      const onboard = a.stage === 'rescued' && w.boat
      const p = onboard ? offset(w.c, 0.28, -1) : a.swimmer
      actor(
        g,
        { ...p, y: waterHeight(p.x, p.s, w.time) + (onboard ? 0.14 : -1.25), yaw: w.c.yaw },
        onboard ? 'sit' : 'request',
        w.time,
      )
    }
  }
}
