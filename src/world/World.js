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
  const cargo = cargoMaterial()
  const [pano, texture, ship] = await Promise.all([
    new HDRLoader().loadAsync('/environment/pacific.hdr'),
    new TextureLoader().loadAsync('/textures/track.jpg'),
    makeShip(scene, cargo),
  ])
  const { key, water, streamCity } = makeCoast(scene, pano)
  key.shadow.mapSize.setScalar(graphics.shadowMapSize)
  const show = makeBridge(scene, road, texture)
  const vehicles = makeVehicles(scene, cargo)
  const shore = landing(scene, road)
  const effects = new Effects(scene, water)
  effects.reset(d)
  const deck = new Deck(scene, road, texture)
  return {
    preloadCity: streamCity.preload,
    deck,
    effects,
    director: d,
    update(car, renderer) {
      place(key.target.position, car.x, car.y, car.s)
      key.position.copy(key.target.position)
      key.position.x += 35
      key.position.y += 28
      key.position.z -= 66
      ship(d)
      effects.update(renderer)
      vehicles(d)
      const size = renderer.low ? 1024 : graphics.shadowMapSize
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
      streamCity.dispose()
      pano.dispose()
      texture.dispose()
      deck.reflection.dispose()
    },
  }
}
