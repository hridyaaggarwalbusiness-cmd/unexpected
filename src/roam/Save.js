import { specs } from './Motion.js'
import { quarter } from '../city/Network.js'

const key = 'coastline/bellavista/v1'
export const paints = [0xdb0617, 0xf0ede0, 0x225891, 0x167668, 0xe9a02d, 0x272a36]
export const fresh = () => ({
  version: 1,
  money: 750,
  bank: 0,
  rep: {},
  owned: { aurex: {} },
  active: 'aurex',
  completed: {},
  found: [],
  items: [],
  outfit: 0,
  trousers: 0,
  supplies: {},
  story: false,
  started: false,
  safe: null,
  serial: 0,
  paid: 0,
})
const amount = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 1e9
const record = (v) => v && typeof v === 'object' && !Array.isArray(v)
export function decode(raw) {
  try {
    const a = JSON.parse(raw)
    if (
      a.version !== 1 ||
      ![a.money, a.bank, a.serial, a.paid].every(amount) ||
      a.paid > a.serial ||
      !record(a.owned) ||
      !a.owned.aurex ||
      !Object.hasOwn(a.owned, a.active)
    )
      return fresh()
    for (const [name, m] of Object.entries(a.owned)) {
      if (!Object.hasOwn(specs, name) || !record(m) || (m.paint !== undefined && !paints.includes(m.paint)))
        return fresh()
      if (
        Object.entries(m).some(
          ([k, v]) =>
            k !== 'paint' && (!['tune', 'matte', 'wheels', 'tint'].includes(k) || typeof v !== 'boolean'),
        )
      )
        return fresh()
    }
    for (const arr of [a.found, a.items])
      if (
        !Array.isArray(arr) ||
        arr.length > 120 ||
        !arr.every((s) => typeof s === 'string' && s.length < 64)
      )
        return fresh()
    if (
      ![0, 1, 2, 3, 4].includes(a.outfit) ||
      ![0, 1, 2, 3, 4].includes(a.trousers ?? 0) ||
      (a.supplies !== undefined && (!record(a.supplies) || !Object.values(a.supplies).every(amount))) ||
      ![a.rep, a.completed].every((o) => record(o) && Object.values(o).every(Number.isSafeInteger))
    )
      return fresh()
    if (
      a.safe &&
      (![a.safe.x, a.safe.yaw, a.safe.s].every(Number.isFinite) ||
        Math.abs(a.safe.x) > 620 ||
        a.safe.s < 3505 ||
        a.safe.s > 13865 ||
        Math.abs(a.safe.yaw) > 1000)
    )
      a.safe = null
    return { ...fresh(), ...a }
  } catch {
    return fresh()
  }
}
export class Profile {
  constructor(storage) {
    try {
      this.storage = storage ?? globalThis.localStorage
      this.data = decode(this.storage.getItem(key))
    } catch {
      this.data = fresh()
    }
  }
  write() {
    try {
      this.storage.setItem(key, JSON.stringify(this.data))
      return true
    } catch {
      return false
    }
  }
  buy(cost, change) {
    if (!amount(cost) || this.data.money < cost) return false
    if (change(this.data) === false) return false
    this.data.money -= cost
    this.write()
    return true
  }
  issue() {
    const n = ++this.data.serial
    this.write()
    return n
  }
  reward(id, kind, money, c) {
    const a = this.data
    if (id !== a.serial || id <= a.paid || !amount(money)) return false
    a.paid = id
    a.money += money
    a.completed[kind] = (a.completed[kind] || 0) + 1
    const zone = quarter(c.x, c.s)
    a.rep[zone] = (a.rep[zone] || 0) + (kind === 'vault' ? -3 : 1)
    this.write()
    return true
  }
}
