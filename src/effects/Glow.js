import * as T from 'three'

export function tailGlow(parent) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  gradient.addColorStop(0, '#ff2812b5')
  gradient.addColorStop(0.26, '#f704155a')
  gradient.addColorStop(0.6, '#ec021327')
  gradient.addColorStop(1, '#fe002200')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 128, 128)
  const material = new T.SpriteMaterial({
    map: new T.CanvasTexture(c),
    blending: T.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  })
  for (const sign of [-1, 1]) {
    const glow = new T.Sprite(material)
    glow.position.set(sign * 0.63, 0.67, 2.389)
    glow.scale.set(1.1, 0.49, 1)
    parent.add(glow)
  }
  return material
}
