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

export async function createWorld({ scene }, road, d) {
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
    deck,
    effects,
    director: d,
    update(car, renderer) {
      key.position.set(35, car.y + 28, -car.s - 66)
      key.target.position.set(car.x, car.y, -car.s - 5)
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
      streamCity(car.s)
      show(car.s, d, renderer.economy)
      deck.update(car, renderer)
    },
    dispose() {
      road.onSegmentChange = null
      pano.dispose()
      texture.dispose()
      deck.reflection.dispose()
    },
  }
}
