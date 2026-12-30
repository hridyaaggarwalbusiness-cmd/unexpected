import { TextureLoader } from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { makeBridge } from './Bridge.js'
import { makeCoast } from './Coast.js'
import { Deck } from './Deck.js'
import { graphics } from '../config.js'

export async function createWorld({ scene }, road) {
  const [pano, texture] = await Promise.all([
    new HDRLoader().loadAsync('/environment/pacific.hdr'),
    new TextureLoader().loadAsync('/textures/track.jpg'),
  ])
  const { key, water, streamCity } = makeCoast(scene, pano)
  key.shadow.mapSize.setScalar(graphics.shadowMapSize)
  const show = makeBridge(scene, road, texture)
  const deck = new Deck(scene, road, texture)
  return {
    deck,
    update(car, renderer) {
      key.position.set(35, car.y + 28, -car.s - 66)
      key.target.position.set(car.x, car.y, -car.s - 5)
      water.material.uniforms.t.value = performance.now() * 0.001
      if (renderer.economy && key.shadow.mapSize.x > 1024) {
        key.shadow.mapSize.setScalar(1024)
        key.shadow.map?.dispose()
        key.shadow.map = null
        renderer.gl.shadowMap.needsUpdate = true
      }
      streamCity(car.s)
      show(car.s)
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
