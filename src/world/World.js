import { crowd } from '../city/Crowd.js'
import { reflection } from '../vehicle/Finishes.js'
import { Group, Vector4, Vector3 } from 'three'
import { loadKit } from '../city/Materials.js'
import { scenery } from '../city/Scenery.js'
import { actors } from '../city/Actors.js'
import { place } from '../world/Path.js'
import { landing } from './Landing.js'
import { TextureLoader } from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { Effects } from '../disaster/Effects.js'
import { cargoMaterial, makeShip } from '../disaster/Ship.js'
import { makeVehicles } from '../disaster/Vehicles.js'
import { makeBridge } from './Bridge.js'
import { makeCoast } from './Coast.js'
import { Deck } from './Deck.js'
import { graphics } from '../config.js'

export async function createWorld(renderer, road, d) {
  const { scene } = renderer
  const shadowX = new Vector3(),
    shadowY = new Vector3()
  const cargo = cargoMaterial()
  const [pano, texture, ship, kit] = await Promise.all([
    new HDRLoader().loadAsync('/environment/pacific.hdr'),
    new TextureLoader().loadAsync('/textures/track.jpg'),
    makeShip(scene, cargo),
    loadKit(renderer),
  ])
  const { key, water, streamCity, lighting } = makeCoast(scene, pano, kit.sky)
  key.shadow.mapSize.setScalar(graphics.shadowMapSize)
  const show = makeBridge(scene, road, kit.concrete)
  const vehicles = makeVehicles(scene, cargo, kit)
  const shore = landing(scene, road)
  const effects = new Effects(scene, water)
  effects.reset(d)
  const deck = new Deck(scene, road, texture, kit)
  kit.light = { value: new Vector4() }
  reflection.road.value = deck.reflection.texture
  // Keep the city out of the critical path of both bridge shader passes.
  // Three traverses children even when their group is invisible in compile().
  const city = new Group()
  const district = scenery(city, road, kit)
  const ocean = kit.water.uniforms
  water.material.uniforms.wind = ocean.wind
  ocean.mirror.value = deck.reflection.texture
  ocean.projector = deck.uniforms.reflection
  const people = crowd(city, road, kit, d.pursuit)
  const traffic = actors(city, road, d.pursuit, kit, deck.uniforms)
  return {
    city,
    kit,
    preloadCity: streamCity.preload,
    deck,
    effects,
    director: d,
    update(car, renderer) {
      place(key.target.position, car.x, car.y, car.s)
      const p = d.pursuit
      reflection.amount.value = renderer.constrained
        ? 0
        : Math.min(1, Math.max(0, (car.s - 3400) / 180)) * (1 - p.tunnel)
      p.low = renderer.low
      const incident = p.events.active
      const dip =
        incident?.kind === 'tunnel' && incident.fired
          ? 0.07 * Math.max(0, 1 - Math.abs(car.s - incident.s) / 38)
          : 0
      // Quantize the light-space origin to one shadow texel.
      lighting(car.s, p.tunnel + dip)
      const sun = deck.uniforms.sunlight.value.subVectors(key.position, key.target.position).normalize()
      const tx = 52 / key.shadow.mapSize.x
      const across = shadowX.crossVectors(sun, key.up).normalize()
      const vertical = shadowY.crossVectors(across, sun)
      for (const axis of [across, vertical]) {
        const d = key.target.position.dot(axis)
        const snap = Math.round(d / tx) * tx - d
        key.position.addScaledVector(axis, snap)
        key.target.position.addScaledVector(axis, snap)
      }
      const coastal =
        (car.s > 12520 && car.s < 13310 && car.x < -192) || (car.s > 3504 && car.s < 4620 && car.x < -5)
      deck.coastal = coastal
      renderer.blur.coastal = coastal
      kit.water.near = coastal && !renderer.constrained
      ocean.reflection.value = coastal && !renderer.constrained ? 1 : 0
      // Advance the shared wave clock before drawing impulses created this frame.
      district(car, renderer.low, d.clock, renderer.camera, d.rear || !!p.events.camera.shot)
      if (coastal) kit.water.wake.update(renderer.gl, car, d.clock, renderer.low)
      traffic(car, renderer.camera)
      people(car, renderer.low)
      water.visible = car.s < 3900
      ship(d)
      effects.update(renderer)
      vehicles(d, renderer.camera)
      const size = renderer.constrained && renderer.low ? 512 : renderer.low ? 1024 : graphics.shadowMapSize
      if (key.shadow.mapSize.x !== size) {
        key.shadow.mapSize.setScalar(size)
        key.shadow.map?.dispose()
        key.shadow.map = null
        renderer.gl.shadowMap.needsUpdate = true
      }
      shore(car.s)
      streamCity(car.s, renderer.low)
      show(car.s, d, renderer.low)
      deck.update(car, renderer, d)
    },
    dispose() {
      road.onSegmentChange = null
      kit.water.dispose()
      kit.disposeCrowd()
      streamCity.dispose()
      for (const map of [pano, kit.sky, kit.rough, kit.normal, kit.rock, kit.rockNormal, kit.concrete])
        map.dispose()
      texture.dispose()
      deck.reflection.dispose()
    },
  }
}
