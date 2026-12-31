import * as T from 'three'
import { car } from '../config.js'
import { Shapes, group } from './Shapes.js'

export function wheels(root, mat) {
  const rig = []
  const tire = new T.MeshStandardMaterial({ color: 0x101115, roughness: 0.78, side: T.DoubleSide })
  tire.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      float groove=step(.79,fract(vWheelUV.x*86.+abs(vWheelUV.y-.5)*2.2));
      diffuseColor.rgb*=1.35-.4*groove-.19*sin(vWheelUV.y*140.);
    `,
    )
    shader.vertexShader =
      'varying vec2 vWheelUV;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWheelUV=uv;')
    shader.fragmentShader = 'varying vec2 vWheelUV;\n' + shader.fragmentShader
  }
  const blurFace = new T.RingGeometry(0.057, 0.245, 48)
  const streak = new T.MeshBasicMaterial({
    color: 0x71747b,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  })
  const rim = new T.MeshStandardMaterial({
    color: 0x787978,
    roughness: 0.25,
    metalness: 0.83,
    side: T.DoubleSide,
  })
  const caliper = new T.MeshStandardMaterial({ color: 0xff8800, roughness: 0.28 })
  const parts = new Shapes()
  const prototype = new T.Group()
  function ring(m, section) {
    parts.add(
      m,
      new T.LatheGeometry(
        section.map((p) => new T.Vector2(...p)),
        48,
      ),
      0,
      0,
      0,
      0,
      0,
      -Math.PI / 2,
    )
  }
  ring(tire, [
    [0.247, -0.151],
    [0.315, -0.151],
    [0.345, -0.128],
    [0.35, -0.09],
    [0.35, 0.09],
    [0.347, 0.126],
    [0.336, 0.15],
    [0.313, 0.16],
    [0.278, 0.16],
    [0.257, 0.15],
    [0.244, 0.146],
  ])
  for (const y of [-0.08, -0.02, 0.02, 0.08])
    ring(mat.black, [
      [0.35, y - 0.003],
      [0.351, y],
      [0.35, y + 0.003],
    ])
  ring(rim, [
    [0.241, -0.15],
    [0.241, 0.15],
    [0.252, 0.16],
    [0.265, 0.15],
    [0.265, -0.15],
  ])
  ring(mat.chrome, [
    [0.253, 0.157],
    [0.258, 0.157],
  ])
  ring(mat.black, [
    [0.312, 0.161],
    [0.315, 0.161],
  ])
  ring(mat.fin, [
    [0.032, 0.081],
    [0.21, 0.081],
    [0.21, 0.06],
  ])
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5
    for (let j = 0; j < 5; j++) {
      const r = 0.163 + j * 0.008,
        t = a + 0.095 * j
      parts.add(
        mat.black,
        new T.CircleGeometry(0.004, 5),
        0.083,
        Math.cos(t) * r,
        Math.sin(t) * r,
        0,
        Math.PI / 2,
      )
    }
    const dir = i % 2 ? -1 : 1
    const angle = a + dir * 0.19
    const spoke = (u, v) => {
      const radius = 0.039 + u * 0.21,
        t = angle - dir * 0.21 * u + (0.146 * (v - 0.5)) / (0.3 + u)
      return [
        0.147 + 0.014 * Math.sin(u * 3.14) - 0.022 * Math.abs(v - 0.5),
        Math.cos(t) * radius,
        Math.sin(t) * radius,
      ]
    }
    parts.patch(rim, 5, 4, spoke)
    parts.patch(mat.chrome, 5, 1, (u, v) => spoke(u, v * 0.21))
    if (i % 2)
      parts.add(
        mat.chrome,
        new T.CylinderGeometry(0.006, 0.006, 0.012, 6),
        0.166,
        0.033 * Math.cos(a),
        0.033 * Math.sin(a),
        0,
        0,
        Math.PI / 2,
      )
  }
  parts.add(rim, new T.CylinderGeometry(0.052, 0.052, 0.029, 24), 0.145, 0, 0, 0, 0, Math.PI / 2)
  parts.add(mat.chrome, new T.CylinderGeometry(0.019, 0.019, 0.008, 12), 0.163, 0, 0, 0, 0, Math.PI / 2)
  parts.bake(prototype)
  for (const name of ['FrontLeft', 'FrontRight', 'RearLeft', 'RearRight']) {
    const front = name.startsWith('Front'),
      side = name.endsWith('Left') ? -1 : 1
    const pivot = group(name + 'Wheel', root)
    pivot.position.set((side * car.track) / 2, car.wheelRadius, ((front ? -1 : 1) * car.wheelBase) / 2)
    const spin = prototype.clone()
    spin.rotation.y = side < 0 ? Math.PI : 0
    pivot.add(spin)
    const brake = new T.Mesh(new T.BoxGeometry(0.045, 0.182, 0.073), caliper)
    brake.position.set(side * 0.108, 0.02, 0.165)
    pivot.add(brake)
    const blur = new T.Mesh(blurFace, streak)
    blur.position.x = side * 0.171
    blur.rotation.y = Math.PI * 0.5
    pivot.add(blur)
    rig.push({ pivot, spin, front, side, streak })
  }
  rig.rim = rim
  return rig
}
