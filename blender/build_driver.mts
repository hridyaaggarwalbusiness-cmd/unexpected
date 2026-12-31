// Offline only. Run from the directory containing HumanForge's package/ and source/.
import { HumanAvatar, loadHumanPackage } from './package/src/human/runtime.ts'
import { Texture, Vector3, SkinnedMesh } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, prune, meshopt } from '@gltf-transform/functions'
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer'
import sharp from 'sharp'
import { readFile } from 'node:fs/promises'

const pkg = await loadHumanPackage('source/assets/human', {
  fetch: async (file) => Uint8Array.from(await readFile(file)).buffer,
  loadTexture: async (file) => Object.assign(new Texture(), { name: file }),
})
const avatar = new HumanAvatar(pkg)
avatar.textureSize = '2k'
await avatar.setConfig({
  gender: 1,
  age: 0.205,
  muscle: 0.73,
  weight: 0.53,
  height: 0.54,
  proportions: 0.62,
  african: 0.23,
  asian: 0.13,
  caucasian: 0.64,
  detail: {
    jaw: 0.21,
    headSquare: 0.19,
    chinCleft: 0.23,
    cheekBones: 0.18,
    eyeSize: -0.09,
    browHeight: -0.15,
    browDepth: 0.17,
  },
  skin: 'young_caucasian_male2',
  skinTint: '#edc9a9',
  hair: 'short01',
  hairColor: '#34241c',
  eyebrows: 'eyebrow004',
  clothes: ['male_casualsuit05', 'shoes05'],
})
const textures = new Map()
const joints = avatar.bones.map((b) => b.getWorldPosition(new Vector3()))
avatar.bones.forEach((b, i) => {
  b.name = b.name.split(':')[1]
  console.log(
    b.name,
    joints[i]
      .toArray()
      .map((x) => x.toFixed(4))
      .join(' '),
  )
  b.quaternion.identity()
  b.position.copy(joints[i])
  const parent = pkg.manifest.bones[i].parent
  if (parent >= 0) b.position.sub(joints[parent])
})
avatar.group.updateMatrixWorld(true)
avatar.skeleton.calculateInverses()
avatar.group.traverse((m) => {
  if (!m.isMesh) return
  if (m.userData.softPass || /^(tongue|teeth)/.test(m.name)) {
    m.visible = false
    return
  }
  const mat = m.material
  mat.name = m.name
  textures.set(m.name, [mat.map?.name, mat.normalMap?.name])
  mat.map = mat.normalMap = null
  const geo = m.geometry
  geo.computeBoundingBox()
  console.log(m.name, geo.boundingBox.min.y, geo.boundingBox.max.y, geo.index.count / 3)
  if (m.morphTargetInfluences) {
    const ids = ['eyeBlinkLeft', 'eyeBlinkRight'].map((n) => avatar.expressionNames.indexOf(n))
    geo.morphAttributes.position = ids.map((i) => geo.morphAttributes.position[i])
    m.updateMorphTargets()
    m.morphTargetDictionary = { eyeBlinkLeft: 0, eyeBlinkRight: 1 }
  }
})
// Keep a lighter silhouette in the enclosed cockpit, sharing texture and rig.
await MeshoptSimplifier.ready
for (const mesh of [...avatar.group.children]) {
  if (!mesh.visible || !['body', 'hair-short01', 'clothes-male_casualsuit05'].includes(mesh.name)) continue
  const geo = mesh.geometry.clone()
  const source = Uint32Array.from(geo.index.array)
  const [idx] = MeshoptSimplifier.simplify(
    source,
    geo.attributes.position.array,
    3,
    Math.floor(source.length / 12) * 3,
    0.015,
    ['Permissive'],
  )
  geo.setIndex(Array.from(idx))
  geo.morphAttributes = {}
  const low = new SkinnedMesh(geo, mesh.material)
  low.name = 'seated_' + mesh.name
  low.bind(avatar.skeleton, avatar.body.bindMatrix)
  avatar.group.add(low)
}
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer()
    this.onloadend?.()
  }
}
const glb = await new GLTFExporter().parseAsync(avatar.group, { binary: true })
await MeshoptEncoder.ready
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
const doc = await io.readBinary(new Uint8Array(glb))
for (const mat of doc.getRoot().listMaterials()) {
  const [base, normal] = textures.get(mat.getName())
  for (const path of [base, normal]) {
    if (!path) continue
    const src = sharp(path),
      alpha = ['hair', 'eyebrows', 'eyelashes'].some((p) => mat.getName().startsWith(p))
    const data = await (alpha ? src.png() : src.jpeg({ quality: 91 })).toBuffer()
    const tex = doc
      .createTexture()
      .setImage(data)
      .setMimeType(alpha ? 'image/png' : 'image/jpeg')
    if (path === base) mat.setBaseColorTexture(tex)
    else mat.setNormalTexture(tex)
  }
}
await doc.transform(
  dedup(),
  prune(),
  meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 15, quantizeNormal: 11 }),
)
await io.write(process.argv[2], doc)
