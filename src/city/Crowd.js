import { fallPose, fallStep } from './Impacts.js'
import { overlaps } from '../roam/Motion.js'
import * as T from 'three'
import { Pool } from '../disaster/Pool.js'
import { place, heading } from '../world/Path.js'
import {
  cameraClearance,
  roads,
  green,
  random,
  quarter,
  clamp,
  delta,
  MOTORWAY,
  BORDER,
  START,
} from './Network.js'
import { body, character, pose } from './Humanoid.js'

const sq = (x, s) => x * x + s * s
const cell = (x, s, size) => Math.floor(x / size) + 4096 * Math.floor(s / size)
function insert(map, key, value) {
  if (!map.has(key)) map.set(key, [])
  map.get(key).push(value)
}
function nearby(map, point, size, visit) {
  const key = cell(point.x, point.s, size)
  for (let a = -1; a < 2; a++)
    for (let b = -1; b < 2; b++) {
      const list = map.get(key + a * 4096 + b)
      if (list) for (const entry of list) visit(entry)
    }
}

// Separate nodes for each corner and each end of a zebra. A crossing
// carries the same phase reference as the fleet's approaching lane.
export function pavements() {
  const nodes = [],
    edges = [],
    corners = new Map()
  function link(a, b, cross = null) {
    const length = Math.hypot(a.x - b.x, a.s - b.s)
    const edge = { a, b, length, cross }
    edges.push(edge)
    a.links.push(edge)
    b.links.push(edge)
  }
  for (const road of roads) {
    if (road.highway) continue
    const { a, b, dx, ds, width } = road
    let previous
    for (const n of [a, b]) {
      const k = n === a ? 1 : -1
      const end = [-1, 1].map((side) => {
        const point = {
          x: n.x + k * dx * (n.radius + 4) + side * ds * (width + 1.98),
          s: n.s + k * ds * (n.radius + 4) - side * dx * (width + 1.98),
          links: [],
          angle: Math.atan2(k * dx, k * ds),
          side: side * k,
        }
        insert(corners, n, point)
        nodes.push(point)
        return point
      })
      if (n.lanes.length >= 3) link(end[0], end[1], { node: n, ds })
      if (previous) for (let i = 0; i < 2; i++) link(previous[i], end[i])
      previous = end
    }
  }
  for (const [n, ends] of corners) {
    if (ends.length < 4) continue
    const approaches = ends.filter((p) => p.side > 0).sort((a, b) => a.angle - b.angle)
    for (let i = 0; i < approaches.length; i++) {
      const start = approaches[i],
        next = approaches[(i + 1) % approaches.length]
      const end = ends.find((p) => p.side < 0 && p.angle === next.angle)
      if ((next.angle - start.angle + Math.PI * 2) % (Math.PI * 2) < 2) link(start, end)
      else if (n.lanes.length === 2) link(start, end)
    }
  }
  return { nodes, edges }
}

export function perceived(agent, vehicle, chasing) {
  const dx = vehicle.x - agent.x,
    ds = vehicle.s - agent.s
  const d = Math.hypot(dx, ds)
  if (d > 48) return
  // Sound travels around corners. Visual stimuli require a forward cone
  // and a clear strip on one of the adjacent streets.
  if (vehicle.noise && d < 38) return 'alarm'
  if (vehicle.equipped && d < 16 && dx * Math.sin(agent.yaw) + ds * Math.cos(agent.yaw) > 0) return 'threat'
  if (vehicle.police && chasing && d < 46) return 'siren'
  if (vehicle.horn && d < 31) return 'horn'
  if (d > 24 || dx * Math.sin(agent.yaw) + ds * Math.cos(agent.yaw) < -0.22 * d) return
  if (Math.min(Math.abs(dx), Math.abs(ds)) > 12) return
  if (vehicle.impact > 0.25 || vehicle.crash > 0.25 || vehicle.hit > 0.2 || vehicle.damage > 0.45)
    return 'accident'
  const closing =
    -(
      dx * (vehicle.vx || vehicle.speed * Math.sin(vehicle.yaw)) +
      ds * (vehicle.vs || vehicle.speed * Math.cos(vehicle.yaw))
    ) / Math.max(0.1, d)
  if ((d < 7 && Math.abs(vehicle.speed) > 3) || (closing > 8 && d < closing * 1.3)) return 'traffic'
}
const spacing = { Downtown: 15, Waterfront: 17, Residential: 32, Industrial: 45, Mountain: 61, Beach: 14 }
export class Population {
  sites = new Map()
  pedestrians = new Map()
  graph = pavements()
  constructor(kit) {
    const rng = random(92)
    let id = 0
    const add = (site) => {
      site.id = id++
      site.seed = rng() * 121
      insert(this.sites, cell(site.x, site.s, 128), site)
    }
    for (const edge of this.graph.edges) {
      if (edge.length < 45) continue
      const { a, b, length } = edge
      const count = Math.max(1, Math.round(length / spacing[quarter(a.x, (a.s + b.s) * 0.5)]))
      for (let i = 0; i < count; i++) {
        const u = (i + 0.18 + 0.64 * rng()) / count,
          x = a.x + (b.x - a.x) * u,
          s = a.s + (b.s - a.s) * u
        if (rng() < 0.16) {
          for (const k of [-1, 1])
            add({
              x: x + (k * 0.64 * (b.x - a.x)) / length,
              s: s + (k * 0.64 * (b.s - a.s)) / length,
              yaw: Math.atan2(-k * (b.x - a.x), -k * (b.s - a.s)),
              activity: 'talk',
            })
        } else add({ x, s, edge, forward: rng() < 0.5 })
      }
    }
    // Friends share a destination and pace until their paths diverge.
    for (const e of this.graph.edges) {
      if (e.length < 105 || e.a.s < BORDER) continue
      const q = quarter(e.a.x, e.a.s)
      if (!['Waterfront', 'Beach', 'Downtown'].includes(q)) continue
      const group = id,
        n = 2 + Math.floor(rng() * 3)
      for (let i = 0; i < n; i++) {
        const u = 0.43 + (Math.floor(i / 2) * 1.32) / e.length,
          k = ((i % 2 ? 1 : -1) * 0.39) / e.length
        add({
          x: e.a.x + (e.b.x - e.a.x) * u + (e.b.s - e.a.s) * k,
          s: e.a.s + (e.b.s - e.a.s) * u - (e.b.x - e.a.x) * k,
          group,
          edge: e,
          forward: true,
        })
      }
    }
    for (let s = 12926; s < 13272; s += 16)
      add({ x: -230 - rng() * 17, s, activity: rng() < 0.5 ? 'photo' : 'look', yaw: -1.57, beach: true })
    for (const p of kit.benches) add({ ...p, activity: 'sit' })
    for (const p of kit.locations) {
      if (p.interior) {
        const side = Math.sign(p.entrance.x - p.vehicleSpawns[0].x)
        for (const k of [-1, 1]) {
          const guard = p.type === 'bank' && k < 0
          add({
            x: p.entrance.x + side * (guard ? 1.21 : 3.3),
            s: p.entrance.s + side * k * (guard ? 2.15 : 1.07),
            yaw: guard ? -side * Math.PI * 0.5 : side * Math.PI * 0.5,
            activity: guard ? 'idle' : 'shop',
            visitor: p,
            floor: p.interior.floor,
            guard,
          })
        }
      }
      if (p.shopkeeper)
        add({
          ...p.shopkeeper,
          yaw: (Math.sign(p.vehicleSpawns[0].x - p.entrance.x) * Math.PI) / 2,
          activity: 'idle',
          shop: p,
          floor: p.interior.floor,
        })
      else add({ ...p.npcSpawns[0], yaw: -1.57, activity: 'look' })
    }
  }
  populate(c, limit) {
    const choices = []
    nearby(this.sites, c, 128, (site) => {
      const live = this.pedestrians.get(site.id)
      const d = sq((live || site).x - c.x, (live || site).s - c.s)
      if (d < 102 ** 2) choices.push({ site, d: live ? d * 0.67 : d })
    })
    choices.sort((a, b) => a.d - b.d)
    const chosen = new Set(choices.slice(0, limit).map((a) => a.site.id))
    for (const id of this.pedestrians.keys()) if (!chosen.has(id)) this.pedestrians.delete(id)
    for (const { site } of choices) {
      if (!chosen.has(site.id) || this.pedestrians.has(site.id)) continue
      const { edge, forward } = site,
        to = forward ? edge?.b : edge?.a
      this.pedestrians.set(site.id, {
        ...site,
        to,
        yaw: site.yaw ?? Math.atan2(to.x - site.x, to.s - site.s),
        rng: random(site.id + 439),
        district: quarter(site.x, site.s),
        nextGoal: this.time + (site.seed % 11),
        jog: site.id % 5 === 0 && !site.group && ['Waterfront', 'Beach'].includes(quarter(site.x, site.s)),
        speed: site.group ? 1.28 : 1.13 + (site.seed % 1) * 0.51,
        state: site.activity || 'walk',
        distance: site.seed,
        look: 0,
        blend: site.activity ? 0 : 1,
        next: 0,
        cooldown: 0,
        wait: 0,
        delay: 0,
        offset: 0,
      })
    }
  }
  step(c, p, t, dt, limit) {
    if (t < this.time || !this.time) {
      this.pedestrians.clear()
      this.lastCell = null
    }
    if (this.limit !== limit) this.lastCell = null
    this.time = t
    this.limit = limit
    const key = cell(c.x, c.s, 12)
    if (this.lastCell !== key || t > this.check) {
      this.populate(c, limit)
      this.lastCell = key
      this.check = t + 1.6
    }
    const people = new Map(),
      traffic = new Map()
    for (const a of this.pedestrians.values()) insert(people, cell(a.x, a.s, 2), a)
    const world = p.roam
    for (const v of [c, ...p.fleet.cars]) if (v === c || v.active) insert(traffic, cell(v.x, v.s, 48), v)
    for (const a of this.pedestrians.values()) {
      const { rng } = a
      let unsafe = false
      const d2 = sq(a.x - c.x, a.s - c.s)
      if (world) {
        const guest = world.missions?.active?.actor
        if (guest && a !== guest && a.id === guest.id) {
          a.hidden = true
          continue
        }
        if (a.hidden) a.hidden = a === guest
        if (a.hidden) continue
        if (a.fall) {
          fallStep(world, a, dt, t)
          continue
        }
        if (world.vehicle && !a.floor && d2 < 420 && Math.abs(c.speed) > 3 && perceived(a, c, false)) {
          const speed = Math.hypot(c.vx, c.vs) || 1,
            sn = c.vx / speed,
            cs = c.vs / speed
          const ahead = (a.x - c.x) * sn + (a.s - c.s) * cs,
            side = (a.x - c.x) * cs - (a.s - c.s) * sn
          if (ahead > 1 && ahead < speed * 1.18 + 2 && Math.abs(side) < 2 && world.land.grid.clear(a, c)) {
            const step = dt * (3.2 + (a.seed % 1)) * (Math.sign(side) || 1)
            const x = a.x + cs * step,
              s = a.s - sn * step
            if (!world.blocked(x, s, 0.26, null, false, undefined, a)) {
              a.x = x
              a.s = s
              a.state = 'flee'
              a.blend = 1
              a.distance += Math.abs(step)
              a.yaw += delta(Math.atan2(cs * step, -sn * step) - a.yaw) * (1 - Math.exp(-15 * dt))
              a.escapeUntil = t + 1.2
              continue
            }
          }
        }
        if (a.visitor && !a.guard && !a.stimulus && !(t < a.reactUntil) && !(a.heldUntil > t)) {
          const door = a.visitor.entrance,
            side = Math.sign(door.x - a.visitor.vehicleSpawns[0].x)
          const flee = t < a.escapeUntil || a.fleeShop > t
          if (t < a.escapeUntil) a.fleeShop = t + 4
          const f = (t + a.seed) % 24
          const x = door.x + side * (flee ? -5 : f < 9 ? 4.83 : f < 15 ? -2 : 2.39)
          const s = door.s + side * (a.id % 2 ? 0.69 : -0.69)
          const d = Math.hypot(x - a.x, s - a.s)
          if (d > 0.14) {
            const step = Math.min(d, dt * (flee ? 3.73 : 1.12))
            const nx = a.x + ((x - a.x) * step) / d,
              ns = a.s + ((s - a.s) * step) / d
            if (!world.blocked(nx, ns, 0.235, null, false, undefined, a)) {
              a.yaw += delta(Math.atan2(x - a.x, s - a.s) - a.yaw) * Math.min(1, dt * 9)
              a.x = nx
              a.s = ns
              a.distance += step
              a.state = flee ? 'flee' : 'walk'
              a.blend = T.MathUtils.damp(a.blend, 1, 9, dt)
              continue
            }
          }
          a.activity = f < 12 ? 'shop' : 'phone'
        }
        if (a.heldUntil > t || a === world.panel?.npc) {
          a.yaw += delta(Math.atan2(c.x - a.x, c.s - a.s) - a.yaw) * Math.min(1, dt * 8)
          a.state = a.scared ? 'react' : 'talk'
          a.blend = 0
          continue
        }
        if (a === world.missions?.offer?.actor) {
          a.state = 'request'
          a.blend = 0
          a.yaw = Math.atan2(c.x - a.x, c.s - a.s)
          continue
        }
        if (d2 > 90 ** 2) continue
      }
      if (t >= a.next) {
        a.next = t + (d2 < 35 ** 2 ? 0.1 : 0.29) + rng() * 0.09
        if (world && t > a.nextGoal && a.edge && !a.edge.cross && !a.stimulus && !(t < a.escapeUntil)) {
          a.nextGoal = t + 11 + 17 * rng()
          a.goal =
            {
              Industrial: 'load',
              Waterfront: 'photo',
              Downtown: 'shop',
              Residential: 'talk',
              Beach: 'photo',
            }[a.district] || 'look'
          if (!a.group && !a.jog && rng() < 0.55) a.wait = t + 2 + 3 * rng()
        }
        nearby(traffic, a, 48, (v) => {
          if (t < a.cooldown || a.stimulus || (a.floor && !v.equipped && !v.noise)) return
          const stimulus = perceived(a, v, p.chasing)
          if (!stimulus) return
          if (world && ['threat', 'traffic', 'accident'].includes(stimulus) && !world.land.grid.clear(a, v))
            return
          if (stimulus === 'traffic' || stimulus === 'accident') {
            // Reject sightlines passing behind a block, beyond the widest
            // footway. Audio remains audible outside the forward cone.
            for (let i = 1; i < 5; i++)
              if (cameraClearance(a.x + ((v.x - a.x) * i) / 5, a.s + ((v.s - a.s) * i) / 5) > 5) return
          }
          a.stimulus = stimulus
          a.delay = t + 0.14 + rng() * 0.46
          a.source = { x: v.x, s: v.s }
        })
      }
      if (a.stimulus && t >= a.delay) {
        a.look = clamp(delta(Math.atan2(a.source.x - a.x, a.source.s - a.s) - a.yaw), -1, 1)
        a.reactUntil = t + 0.21 + rng() * 0.56 + (a.stimulus === 'alarm' && rng() < 0.25 ? 1.1 : 0)
        a.escapeUntil = a.reactUntil + (a.stimulus === 'siren' ? 0.52 : 1.31 + rng())
        a.cooldown = t + 4 + rng() * 5
        if (
          a.stimulus === 'threat' &&
          world?.wanted &&
          !world.wanted.level &&
          world.equipped &&
          !world.panel?.open
        )
          world.wanted.report(1)
        a.stimulus = null
        if (a.edge && !a.edge.cross) {
          const { a: start, b: end } = a.edge
          const toward = (a.source.x - a.x) * (a.to.x - a.x) + (a.source.s - a.s) * (a.to.s - a.s)
          if (toward > 0) a.to = a.to === end ? start : end
        } else if (a.edge?.cross) {
          const { a: start, b: end } = a.edge
          a.to = sq(a.x - start.x, a.s - start.s) < sq(a.x - end.x, a.s - end.s) ? start : end
        }
      }
      const startled = t < a.reactUntil,
        flee = t < a.escapeUntil
      if (!flee)
        a.look = Math.sin(a.seed + t * 0.91) * 0.21 + (a.activity === 'look' ? 0.53 * Math.sin(t * 0.58) : 0)
      if (world && !flee && d2 < 16) a.look = clamp(delta(a.yaw - Math.atan2(c.x - a.x, c.s - a.s)), -1, 1)
      if (startled || a.activity || t < a.wait) {
        a.state =
          startled && a.activity !== 'sit'
            ? 'react'
            : a.activity || (a.id % 5 === 1 ? 'phone' : a.goal) || 'look'
        a.blend = T.MathUtils.damp(a.blend, 0, 12, dt)
        continue
      }
      const edge = a.edge,
        to = a.to
      let dx = to.x - a.x,
        ds = to.s - a.s
      const distance = Math.hypot(dx, ds)
      if (distance < 0.11) {
        a.x = to.x
        a.s = to.s
        // A startled walker can retreat to the nearer kerb. Never
        // send them out into another traffic lane to escape a hazard.
        const options = to.links.filter((l) => l !== edge && !(flee && l.cross))
        a.edge = options[a.group ? a.group % options.length : Math.floor(rng() * options.length)] || edge
        a.to = a.edge.a === to ? a.edge.b : a.edge.a
        a.entered = false
        if (!flee && !a.group && rng() < 0.13) a.wait = t + 1 + rng() * 3.7
        continue
      }
      dx /= distance
      ds /= distance
      if (edge.cross && !a.entered) {
        const { node, ds: axis } = edge.cross
        unsafe = green(node, axis, t)
        nearby(traffic, a, 48, (v) => {
          const vx = v.vx || v.speed * Math.sin(v.yaw),
            vs = v.vs || v.speed * Math.cos(v.yaw)
          const u = (a.x - v.x) * ds - (a.s - v.s) * dx
          const rate = vx * ds - vs * dx
          const near = clamp(u / (Math.abs(rate) > 0.01 ? rate : 0.01), 0, 2.8)
          const along = (v.x + near * vx - a.x) * dx + (v.s + near * vs - a.s) * ds
          if (Math.abs(u - near * rate) < 4 && along > -1 && along < edge.length + 1) unsafe = true
        })
        if (unsafe) {
          a.state = 'wait'
          a.look = 0.81 * Math.sin(t * 2 + a.seed)
          a.blend = 0
          continue
        }
        a.entered = true
      }
      let dodge = 0,
        pace = flee ? 3.17 : edge.cross ? 1.88 : a.jog ? 2.92 : a.speed
      nearby(people, a, 2, (b) => {
        if (a === b) return
        const x = b.x - a.x,
          s = b.s - a.s
        const ahead = x * dx + s * ds
        if (ahead > 0 && ahead < 1.64 && Math.abs(x * ds - s * dx) < 0.61) {
          dodge = 0.69
          if (ahead < 0.69) pace *= 0.42
        }
      })
      if (world && d2 < 40 ** 2) {
        const gap = Math.sqrt(d2)
        if (gap < 2 && gap > 0.05) dodge = ((c.x - a.x) * ds - (c.s - a.s) * dx > 0 ? -1 : 1) * 0.91
        if (a.group && !dodge) dodge = a.id % 2 ? 0.38 : -0.38
      }
      const along = Math.min(distance, pace * dt)
      const steer = T.MathUtils.damp(a.offset, dodge, 5, dt) - a.offset
      if (world) {
        const x = a.x + along * dx + steer * ds,
          s = a.s + along * ds - steer * dx
        let blocked = world.land.grid.hit(x, s, 0.235) || sq(x - c.x, s - c.s) < 0.56 ** 2
        nearby(people, a, 2, (b) => {
          if (a !== b && sq(x - b.x, s - b.s) < 0.49 ** 2 && sq(x - b.x, s - b.s) < sq(a.x - b.x, a.s - b.s))
            blocked = true
        })
        nearby(traffic, a, 48, (v) => {
          if ((v !== c || world.vehicle) && overlaps(v, x, s, 0.3)) blocked = true
        })
        if (!blocked) blocked = world.cars.some((v) => Math.abs(v.x - x) < 4 && overlaps(v, x, s, 0.25))
        if (blocked) {
          a.blocked = (a.blocked || 0) + dt
          a.state = 'look'
          a.blend = 0
          if (a.blocked > 1 + (a.seed % 1)) {
            a.to = a.to === edge.b ? edge.a : edge.b
            a.blocked = 0
            a.offset = 0
          }
          continue
        }
        a.blocked = 0
      }
      a.offset += steer
      a.x += along * dx + steer * ds
      a.s += along * ds - steer * dx
      a.distance += Math.hypot(along, steer)
      a.yaw += delta(Math.atan2(dx, ds) - a.yaw) * Math.min(1, dt * 8)
      a.state = flee ? 'flee' : edge.cross ? 'cross' : a.jog ? 'run' : 'walk'
      a.blend = T.MathUtils.damp(a.blend, 1, 10, dt)
    }
  }
}

export function crowd(parent, road, kit, pursuit) {
  const population = new Population(kit)
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.79 })
  const variants = Array.from({ length: 12 }, (_, i) => [body(i, false), body(i, true)])
  const security = body(0, true, true)
  population.variants = variants
  const group = new T.Group()
  parent.add(group)
  const handset = new T.BoxGeometry(0.077, 0.154, 0.012)
  const screen = new T.MeshStandardMaterial({ color: 0x213441, metalness: 0.58, roughness: 0.21 })
  const pool = Array.from({ length: 32 }, () => {
    const mesh = character(variants[0][0], material)
    const phone = new T.Mesh(handset, screen)
    phone.layers.set(1)
    phone.visible = false
    mesh.skeleton.bones[10].add(phone)
    mesh.userData.phone = phone
    mesh.frustumCulled = true
    mesh.boundingSphere = new T.Sphere(new T.Vector3(0, 0.96, 0), 1.68)
    group.add(mesh)
    return mesh
  })
  const shadows = new Pool(
    group,
    new T.PlaneGeometry(),
    new T.ShaderMaterial({
      vertexShader:
        'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec2 v;void main(){gl_FragColor=vec4(.021,.017,.015,.28*(1.-smoothstep(.03,.49,length(v-.5))));}',
      transparent: true,
      depthWrite: false,
    }),
    pool.length,
  )
  kit.population = pursuit.population = population
  kit.disposeCrowd = () => {
    security.dispose()
    for (const pair of variants) for (const g of pair) g.dispose()
  }
  let last = -1
  return (c, low) => {
    group.visible = c.s > START - 105 && (c.s < MOTORWAY + 88 || c.s > BORDER - 85)
    if (!group.visible) {
      last = -1
      return
    }
    const t = pursuit.time
    if (last < 0 || t < last) {
      population.time = 0
      last = t
    }
    const dt = clamp(t - last, 0, 0.5)
    const steps = Math.max(1, Math.ceil(dt * 15))
    if (!pursuit.roam)
      for (let i = 1; i <= steps; i++)
        population.step(c, pursuit, t - dt + (dt * i) / steps, dt / steps, low ? 13 : 32)
    last = t
    for (const mesh of pool) mesh.visible = false
    shadows.count = 0
    let i = 0
    for (const a of population.pedestrians.values()) {
      if (a.hidden) continue
      const mesh = pool[i++]
      const dist = sq(a.x - c.x, a.s - c.s)
      const near = dist < (low ? 13 : 26) ** 2
      mesh.visible = true
      mesh.castShadow = near
      const changed = mesh.userData.id !== a.id
      mesh.userData.id = a.id
      mesh.geometry = a.guard ? security : variants[a.id % variants.length][Number(near)]
      mesh.scale.fromArray(mesh.geometry.userData.scale)
      const crossing = a.edge?.cross && a.entered
      const curb = crossing
        ? Math.abs((a.edge.cross.ds ? a.x : a.s) - (a.edge.cross.ds ? a.edge.a.x : a.edge.a.s))
        : 0
      const footway = crossing
        ? 0.025 + 0.127 * (1 - T.MathUtils.smoothstep(Math.min(curb, a.edge.length - curb), 1.66, 2.2))
        : 0.152
      const h =
        a.floor ??
        (pursuit.roam && (a.beach || a.fall || a.immune)
          ? pursuit.roam.land.getRoadHeight(a.x, -a.s)
          : road.elevation(a.s) + footway)
      place(mesh.position, a.x, h, a.s)
      mesh.rotation.y = heading(a.s) + Math.PI - a.yaw
      if (changed || near || t >= mesh.userData.next || last === 0) {
        pose(mesh, {
          ...a,
          time: t + a.seed + (pursuit.roam?.panel?.npc === a ? pursuit.roam.panel.age : 0),
          state: a.state === 'cross' ? 'walk' : a.state,
        })
        if (a.fall) fallPose(mesh, a.fall)
        mesh.userData.next = t + (dist > 50 ** 2 ? 0.16 : 0.069)
      }
      const phone = mesh.userData.phone
      phone.visible = near && !a.fall && (a.state === 'photo' || a.state === 'phone')
      if (phone.visible) {
        phone.position.set(0.025, -0.046, 0.018)
        phone.rotation.set(2.74, 0, a.state === 'photo' ? Math.PI * 0.5 : 0)
      }
      if (dist < 47 ** 2)
        shadows.box(
          mesh.position.x,
          h + 0.023,
          mesh.position.z,
          0.79,
          1.06,
          1,
          0xffffff,
          -Math.PI / 2,
          mesh.rotation.y,
        )
    }
    shadows.flush()
  }
}
