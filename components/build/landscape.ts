import * as THREE from "three"
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"
import { PICTURES, ROCKS } from "./assets"

/**
 * The ground around the house: a mown lawn with planting beds, a line of natural boulders down each side of the lot, and Okanagan meadow beyond.
 * Plants, rocks and ground are scans from Poly Haven (CC0). Plants are rendered to pictures that always face the camera.
 */
const isSmall = () => window.innerWidth * Math.min(window.devicePixelRatio, 2) < 1300

export type LandscapeParts = { plants: THREE.Texture; meadow: THREE.Texture[]; lawn: THREE.Texture; bark: THREE.Texture; gravel: THREE.Texture; pebbles: THREE.Texture[]; stone: THREE.Texture[]; rocks: THREE.Mesh[] }

/** Everything the landscape needs, or nothing when part of it cannot be loaded. */
export async function loadLandscape(): Promise<LandscapeParts | null> {
  try {
    const textures = new THREE.TextureLoader()
    const ground = async (picture: string, bumps: string) => {
      const [color, relief] = await Promise.all([textures.loadAsync(picture), textures.loadAsync(bumps)])
      color.colorSpace = THREE.SRGBColorSpace
      for (const t of [color, relief]) {
        t.wrapS = t.wrapT = THREE.RepeatWrapping
        t.anisotropy = 8
      }
      return [color, relief]
    }
    const [plants, meadow, pebbles, gravel, lawn, bark, stone, model] = await Promise.all([
      textures.loadAsync(PICTURES.plants),
      ground(PICTURES.meadow, PICTURES.meadowRelief), ground(PICTURES.pebbles, PICTURES.pebblesRelief),
      textures.loadAsync(PICTURES.gravel),      textures.loadAsync(PICTURES.lawn), textures.loadAsync(PICTURES.bark), ground(PICTURES.stone, PICTURES.stoneRelief),
      new GLTFLoader().loadAsync(ROCKS),
    ])
    plants.colorSpace = THREE.SRGBColorSpace
    for (const t of [gravel, lawn, bark]) {
      t.colorSpace = THREE.SRGBColorSpace
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.anisotropy = 16
    }
    // Keeps the edges of leaves clean when the picture is shown small
    plants.premultiplyAlpha = true
    plants.anisotropy = 4
    const rocks: THREE.Mesh[] = []
    // The file keeps the boulder and the smaller rocks in separate scenes
    for (const scene of model.scenes) {
      scene.updateMatrixWorld(true)
      scene.traverse((o) => { if (o instanceof THREE.Mesh) rocks.push(o) })
    }
    return { plants, meadow, lawn, bark, gravel, pebbles, stone, rocks }
  } catch {
    return null
  }
}

let seed = 1
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const between = (a: number, b: number) => a + random() * (b - a)
const step = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
/** Slow, irregular variation between -1 and 1. */
const drift = (x: number, z: number) => (Math.sin(x * 0.31 + z * 0.17) + Math.sin(x * -0.13 + z * 0.41 + 2) + Math.sin(x * 0.73 + z * 0.52 + 4) * 0.5) / 2.5

/** Outline of the house slab and of the driveway, on the ground. */
const HOUSE = { x0: -9.3, x1: 9.2, z0: -6.1, z1: 6.3 }
const DRIVE = { x0: -1.2, x1: 9, z0: 6.2, z1: 72 }
const LEVEL = -0.1
/** Where the plot ends and falls away towards the lake. */
const edgeAt = (x: number) => -17 + drift(x * 1.4, 3) * 1.6

/** Sides of the lot at a distance from the street. It narrows towards the lake and has no edge at the back: the lawn runs over the hill. */
const LOT = { left: (z: number) => -28 - (z + 18) * 0.2, right: (z: number) => 13 + (z + 18) * 0.26, back: -21.5, street: 40 }
const wander = (x: number, z: number) => drift(x * 1.6 + 5, z * 1.6) * 0.5
/** Metres inside the lot; negative outside. */
const insideLot = (x: number, z: number) => Math.min(x - LOT.left(z), LOT.right(z) - x) + wander(x, z)
/** Points down both sides of the lot, `gap` metres apart. */
function lotSides(gap: number) {
  const points: { x: number; z: number }[] = []
  for (let z = LOT.street; z > LOT.back; z -= gap) {
    const l = LOT.left(z), r = LOT.right(z)
    points.push({ x: l - wander(l, z), z }, { x: r + wander(r, z), z })
  }
  return points
}

function groundAt(x: number, z: number) {
  const away = Math.max(HOUSE.x0 - x, x - HOUSE.x1, HOUSE.z0 - z, z - HOUSE.z1, 0)
  const drive = Math.max(DRIVE.x0 - x, x - DRIVE.x1, 0)
  const rolling = step(3, 11, Math.min(away, z > 5 ? drive + 1.5 : 99)) * (drift(x, z) * 0.22 + 0.06) * (1 - 0.85 * step(0, 4, insideLot(x, z)))
  const over = edgeAt(x) + 2 - z
  return LEVEL + rolling - (over > 0 ? over * over * 0.16 : 0)
}

/** Reads the lawn picture at `place`, turned so its blades stand up as seen from the street. One picture covers 3.4 m. */
const LAWN_AT = (place: string) => `vec2(dot(${place}, vec2(0.883, -0.469)), dot(${place}, vec2(-0.469, -0.883))) / 3.4`

/** Position of each plant in the picture (columns and rows of 512, from the top) and its real size in metres. */
const PLANTS = {
  dry: [[0, 0, 1, 1, 1.15], [1, 0, 1, 1, 1.15], [3, 0, 1, 1, 1.15]],
  fresh: [[2, 0, 1, 1, 1.15]],
  tall: [[0, 1, 1, 1, 1.15]],
  green: [[1, 1, 1, 1, 1.05]],
  shrub: [[2, 1, 1, 1, 1.7]],
  bush: [[3, 1, 1, 1, 1.7]],
} as const

/** Pines with real volume: a trunk, and around it branches made of two crossed, bent sheets that carry pictures of needled twigs. */
function makePines(places: number[][], twigs: THREE.Texture, bark: THREE.Texture, dusk: { value: number }) {
  const pines = new THREE.Group()
  const KINDS = 3, up = new THREE.Vector3(0, 1, 0)
  const trunkMaterial = new THREE.MeshStandardMaterial({ map: bark, roughness: 1, envMapIntensity: 0.6 })
  const needles = new THREE.ShaderMaterial({
    uniforms: { twigs: { value: twigs }, dusk },
    side: THREE.DoubleSide,
    alphaToCoverage: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: /* glsl */ `
      attribute float depth; varying vec2 vAt; varying float vLight;
      void main() {
        vAt = uv;
        vec3 n = normalize(mat3(instanceMatrix) * normal);
        // Sunlit side, sky from above, and shade inside the crown
        vLight = (0.52 + 1.25 * max(dot(n, normalize(vec3(-7.0, 15.0, 17.0))), 0.0)) * mix(0.42, 1.12, depth);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D twigs; uniform float dusk; varying vec2 vAt; varying float vLight;
      void main() {
        vec4 c = texture2D(twigs, vAt);
        float edge = clamp((c.a - 0.3) / max(fwidth(c.a), 0.0001) + 0.5, 0.0, 1.0);
        if (edge < 0.02) discard;
        vec3 color = c.rgb / max(c.a, 0.02) * vLight * vec3(0.92, 1.0, 0.86);
        gl_FragColor = vec4(color * mix(vec3(1.0), vec3(0.27, 0.26, 0.34), dusk), edge);
        #include <colorspace_fragment>
      }`,
  })
  for (let kind = 0; kind < KINDS; kind++) {
    // One tree, 1 m tall; every instance is scaled to its own height
    const position: number[] = [], normal: number[] = [], uv: number[] = [], depth: number[] = [], index: number[] = []
    const leanX = between(-0.03, 0.03), leanZ = between(-0.03, 0.03)
    const stem = (h: number) => new THREE.Vector3(Math.sin(h * 3) * leanX, h, Math.sin(h * 2.4) * leanZ)
    const branch = (h: number, turn: number, rise: number, long: number) => {
      const root = stem(h), out = new THREE.Vector3(Math.cos(turn), 0, Math.sin(turn)), across = new THREE.Vector3().crossVectors(up, out)
      const cell = Math.floor(random() * 3), roll = random() * 3.14, flip = random() < 0.5
      for (const sheet of [0, 1]) {
        const first = position.length / 3
        for (let i = 0; i <= 4; i++) {
          const t = i / 4
          // Leaves the trunk at an angle, sags under its weight and turns up at the tip
          const y = Math.tan(rise) * t + (t * t - t) * 0.28
          const spine = root.clone().addScaledVector(out, long * t * Math.cos(rise)).addScaledVector(up, long * y * Math.cos(rise))
          const side = across.clone().applyAxisAngle(out, roll + (sheet * Math.PI) / 2)
          for (const w of [-1, 1]) {
            const v = spine.clone().addScaledVector(side, w * long * 0.27)
            position.push(v.x, v.y, v.z)
            const n = new THREE.Vector3(v.x * 2.6, v.y - 0.45, v.z * 2.6).normalize()
            normal.push(n.x, n.y, n.z)
            // The twig pictures start with bare stem; skip most of it
            uv.push((cell + (w * (flip ? -1 : 1) + 1) / 2) / 4, 0.09 + t * 0.41)
            depth.push(Math.min(1, t * 1.15) * between(0.85, 1))
          }
          if (i) index.push(first + i * 2 - 2, first + i * 2 - 1, first + i * 2, first + i * 2 - 1, first + i * 2 + 1, first + i * 2)
        }
      }
    }
    const COUNT = 92
    for (let i = 0; i < COUNT; i++) {
      const t = i / COUNT, h = 0.17 + 0.79 * Math.pow(t, 0.92) + between(-0.012, 0.012)
      // Widest a third of the way up, a rounded point at the top, a few gaps
      const wide = 0.31 * Math.pow(1 - t, 0.72) * (0.72 + 0.28 * Math.min(1, t * 5)) + 0.045
      branch(h, i * 2.4 + between(-0.35, 0.35), -0.12 + t * 0.95 + between(-0.12, 0.12), wide * between(0.68, 1.12))
    }
    branch(0.9, random() * 6, 1.35, 0.13)
    const crown = new THREE.BufferGeometry()
    crown.setAttribute("position", new THREE.Float32BufferAttribute(position, 3))
    crown.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3))
    crown.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2))
    crown.setAttribute("depth", new THREE.Float32BufferAttribute(depth, 1))
    crown.setIndex(index)
    const trunk = new THREE.CylinderGeometry(0.003, 0.017, 1, 10, 12, true).translate(0, 0.48, 0)
    const at = trunk.attributes.position, trunkUv = trunk.attributes.uv
    for (let i = 0; i < at.count; i++) {
      const s = stem(at.getY(i)), root = 1 + 0.7 * Math.pow(Math.max(0, 1 - at.getY(i) * 14), 2)
      at.setXYZ(i, at.getX(i) * root + s.x, at.getY(i), at.getZ(i) * root + s.z)
      trunkUv.setXY(i, trunkUv.getX(i), trunkUv.getY(i) * 9)
    }
    trunk.computeVertexNormals()
    const mine = places.filter((_, i) => i % KINDS === kind)
    const meshes = [new THREE.InstancedMesh(trunk, trunkMaterial, mine.length), new THREE.InstancedMesh(crown, needles, mine.length)]
    const dummy = new THREE.Object3D()
    mine.forEach(([x, z, tall], i) => {
      dummy.position.set(x, groundAt(x, z) - 0.05, z)
      dummy.rotation.y = random() * 6.28
      dummy.scale.set(tall * between(0.92, 1.1), tall, tall * between(0.92, 1.1))
      dummy.updateMatrix()
      meshes.forEach((m) => m.setMatrixAt(i, dummy.matrix))
    })
    for (const m of meshes) {
      m.frustumCulled = false
      pines.add(m)
    }
  }
  // Their shadows on the ground, falling away from the sun
  const shade = new THREE.MeshBasicMaterial({ color: 0x0b0d06, alphaMap: null, transparent: true, opacity: 0.5, depthWrite: false })
  shade.onBeforeCompile = (shader) => {
    shader.uniforms.twigs = { value: twigs }
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = uv;")
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D twigs; varying vec2 vAt;")
      .replace("#include <map_fragment>", "diffuseColor.a *= smoothstep(0.05, 0.6, texture2D(twigs, vAt, 2.5).a) * (1.0 - smoothstep(0.35, 0.5, vAt.y) * 0.6);")
  }
  shade.defines = { USE_UV: "" }
  places.forEach(([x, z, tall], n) => {
    const g = new THREE.PlaneGeometry(1, 1, 6, 12), p = g.attributes.position, map = g.attributes.uv
    for (let i = 0; i < p.count; i++) {
      const w = p.getX(i) * tall * 0.62, l = (p.getY(i) + 0.5) * tall * 1.15
      const px = x + w * 0.92 + l * 0.38, pz = z + w * 0.38 - l * 0.92
      p.setXYZ(i, px, groundAt(px, pz) + 0.1, pz)
      map.setXY(i, ((n % 3) + map.getX(i)) / 4, map.getY(i) * 0.5)
    }
    const mesh = new THREE.Mesh(g, shade)
    mesh.renderOrder = 1
    pines.add(mesh)
  })
  return pines
}

export function createLandscape({ plants, meadow, lawn, bark, gravel, pebbles, stone, rocks }: LandscapeParts) {
  const group = new THREE.Group()
  const dusk = { value: 0 }
  seed = 20240611
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.receiveShadow = true
    group.add(mesh)
    return mesh
  }

  // ── Meadow ──
  const field = new THREE.PlaneGeometry(150, 132, 136, 132).rotateX(-Math.PI / 2).translate(0, 0, 44)
  const spots = field.attributes.position, tones: number[] = [], inside: number[] = [], uv = field.attributes.uv, tone = new THREE.Color()
  const straw = new THREE.Color(0.74, 0.76, 0.44), olive = new THREE.Color(0.46, 0.62, 0.28)
  for (let i = 0; i < spots.count; i++) {
    const x = spots.getX(i), z = spots.getZ(i)
    spots.setY(i, groundAt(x, z))
    uv.setXY(i, x / 2.6, z / 2.6)
    tone.copy(straw).lerp(olive, step(-0.3, 0.6, drift(x * 1.7 + 9, z * 1.7)) * 0.75).multiplyScalar(0.92 + drift(x * 4, z * 4) * 0.12)
    inside.push(insideLot(x, z))
    tones.push(tone.r, tone.g, tone.b)
  }
  field.setAttribute("color", new THREE.Float32BufferAttribute(tones, 3))
  field.computeVertexNormals()
  field.setAttribute("inside", new THREE.Float32BufferAttribute(inside, 1))
  const soil = new THREE.MeshStandardMaterial({ map: meadow[0], normalMap: meadow[1], vertexColors: true, roughness: 1, envMapIntensity: 0.6 })
  // Under the lawn the ground shows the same picture, darker; the blades themselves follow below
  soil.onBeforeCompile = (shader) => {
    shader.uniforms.lawn = { value: lawn }
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute float inside; varying float vInside; varying vec2 vPlace;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvInside = inside; vPlace = position.xz;")
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D lawn; varying float vInside; varying vec2 vPlace;")
      .replace("#include <color_fragment>", `
        float turf = smoothstep(-0.25, 0.35, vInside);
        vec3 blades = texture2D(lawn, ${LAWN_AT("vPlace")}).rgb * 0.3;
        diffuseColor.rgb = mix(diffuseColor.rgb * vColor.rgb, blades, turf);`)
  }
  add(field, soil)

  // ── Gravel beds along the walls. The outline is painted into a mask, so the gravel thins out into the meadow ──
  const PLOT = { x: -14, z: -11, size: 28 }
  const mask = document.createElement("canvas")
  mask.width = mask.height = 512
  const paint = mask.getContext("2d")!
  paint.fillStyle = "#000"
  paint.fillRect(0, 0, 512, 512)
  paint.scale(512 / PLOT.size, 512 / PLOT.size)
  paint.translate(-PLOT.x, -PLOT.z)
  const bed = (outline: [number, number][]) => {
    const curve = new THREE.CatmullRomCurve3(outline.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, "catmullrom", 0.35)
    const points = curve.getSpacedPoints(160)
    paint.fillStyle = "#fff"
    paint.beginPath()
    for (const p of points) paint.lineTo(p.x, p.z)
    paint.fill()
    // Stray stones on both sides of the edge
    for (let i = 0; i < 2600; i++) {
      const p = points[Math.floor(random() * points.length)], out = (random() + random() + random() - 1.5) * 0.5
      paint.fillStyle = i % 3 ? "rgba(255,255,255,0.55)" : "rgba(0,0,0,0.5)"
      paint.beginPath()
      paint.arc(p.x + out, p.z + (random() + random() - 1) * 0.5, between(0.03, 0.1), 0, 6.3)
      paint.fill()
    }
    return curve
  }
  const beds = [
    bed([[8.6, 6.6], [10, 6.7], [10.5, 4.4], [10.2, 1.5], [10.6, -2], [10.2, -5.4], [8.6, -7], [2, -7.1], [-6, -7], [-9.8, -6.8], [-10.2, -1], [-8, 0], [0, -2], [7, 0]]),
    bed([[-1.35, 6], [-1.35, 7.7], [-2.6, 8.7], [-5.2, 8.1], [-7.6, 8.7], [-9.9, 7.9], [-10.5, 5], [-10.1, 1], [-8.8, 1], [-6, 5]]),
  ]

  const outline = new THREE.CanvasTexture(mask)
  outline.channel = 1
  const bedPlane = new THREE.PlaneGeometry(PLOT.size, PLOT.size).rotateX(-Math.PI / 2)
  bedPlane.setAttribute("uv1", bedPlane.attributes.uv.clone())
  const bedUv = bedPlane.attributes.uv
  for (let i = 0; i < bedUv.count; i++) bedUv.setXY(i, bedUv.getX(i) * PLOT.size / 1.5, bedUv.getY(i) * PLOT.size / 1.5)
  const bedMaterial = new THREE.MeshStandardMaterial({ map: pebbles[0], normalMap: pebbles[1], alphaMap: outline, transparent: true, depthWrite: false, color: 0xd6d2ca, roughness: 1, envMapIntensity: 0.6 })
  add(bedPlane, bedMaterial, PLOT.x + PLOT.size / 2, LEVEL + 0.03, PLOT.z + PLOT.size / 2).renderOrder = -2

  // ── Lawn: the ground repeated in thin layers, each showing only the blades that reach its height ──
  const LAYERS = isSmall() ? 6 : 9, TALL = 0.038
  const turf = field.clone()
  const corners = field.index!, kept: number[] = []
  for (let i = 0; i < corners.count; i += 3) {
    const t = [0, 1, 2].map((k) => corners.getX(i + k))
    if (t.some((v) => inside[v] > -0.2) && t.some((v) => spots.getZ(v) < 72)) kept.push(...t)
  }
  turf.setIndex(kept)
  const grass = new THREE.MeshLambertMaterial({ color: 0xffffff })
  grass.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { blades: { value: lawn }, beds: { value: outline }, dusk })
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute float inside; varying float vInside, vLayer; varying vec2 vPlace;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        // The top layer first, so it hides what lies under it
        vLayer = 1.0 - float(gl_InstanceID) / ${LAYERS.toFixed(1)};
        vInside = inside; vPlace = position.xz;
        transformed.y += vLayer * ${TALL};`)
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D blades, beds; uniform float dusk; varying float vInside, vLayer; varying vec2 vPlace;")
      .replace("#include <color_fragment>", `
        // The picture gives both the colour and, by its light and shade, how high each blade stands
        vec2 at = vPlace + vec2(0.012, -0.018) * vLayer;
        vec3 grass = texture2D(blades, ${LAWN_AT("at")}).rgb;
        float height = smoothstep(0.02, 0.24, grass.g) + 0.12;
        // Stronger light and shade between the blades, so they still read from the street
        grass = max(vec3(0.125, 0.174, 0.02) + (grass - vec3(0.125, 0.174, 0.012)) * 2.1, vec3(0.012, 0.024, 0.006));
        vec2 bed = (vPlace - vec2(${PLOT.x}.0, ${PLOT.z}.0)) / ${PLOT.size}.0;
        float gravel = bed.x > 0.0 && bed.x < 1.0 && bed.y > 0.0 && bed.y < 1.0 ? texture2D(beds, vec2(bed.x, 1.0 - bed.y)).g : 0.0;
        bool paved = vPlace.y > ${HOUSE.z0} && vPlace.y < ${HOUSE.z1} && vPlace.x > ${HOUSE.x0} && vPlace.x < ${HOUSE.x1} || vPlace.y > ${DRIVE.z0} && vPlace.x > ${DRIVE.x0} && vPlace.x < ${DRIVE.x1.toFixed(1)};
        if (paved || height < vLayer * 0.95 || vInside < 0.12 || gravel > 0.45) discard;
        // A second, larger reading and slow waves of light hide that the picture repeats
        float broad = texture2D(blades, ${LAWN_AT("(vPlace.yx * 0.31 + 4.0)")}).g / 0.17;
        float sunny = 0.5 + 0.25 * sin(vPlace.x * 0.21 + vPlace.y * 0.13) + 0.25 * sin(vPlace.x * -0.11 + vPlace.y * 0.27 + 2.0);
        vec3 green = grass * mix(vec3(0.46, 0.56, 0.8), vec3(0.78, 0.78, 0.9), sunny) * mix(0.72, 1.28, clamp(broad * 0.5, 0.0, 1.0)) * mix(0.6, 1.12, vLayer);
        // Shade at the foot of the stones
        diffuseColor.rgb = green * mix(0.55, 1.0, smoothstep(0.1, 1.1, vInside)) * mix(vec3(1.0), vec3(0.42, 0.42, 0.62), dusk);`)
  }
  const lawnMesh = new THREE.InstancedMesh(turf, grass, LAYERS)
  for (let i = 0; i < LAYERS; i++) lawnMesh.setMatrixAt(i, new THREE.Matrix4())
  lawnMesh.receiveShadow = true
  lawnMesh.frustumCulled = false
  group.add(lawnMesh)

  // ── Driveway: exposed aggregate ──
  const paving = gravel.clone()
  paving.repeat.set(9, 53)
  const long = DRIVE.z1 - DRIVE.z0
  add(new THREE.BoxGeometry(DRIVE.x1 - DRIVE.x0, 0.16, long), new THREE.MeshStandardMaterial({ map: paving, color: 0xc9c4bc, roughness: 0.95, envMapIntensity: 0.6 }),
    (DRIVE.x0 + DRIVE.x1) / 2, -0.12, (DRIVE.z0 + DRIVE.z1) / 2)
  // Saw cuts
  for (let z = 10.4; z < 30; z += 4.2) add(new THREE.PlaneGeometry(DRIVE.x1 - DRIVE.x0, 0.018).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x55524d, roughness: 1 }), (DRIVE.x0 + DRIVE.x1) / 2, -0.037, z)

  // ── Rocks: one mesh per scan, repeated ──
  const places: THREE.Matrix4[][] = rocks.map(() => [])
  const dummy = new THREE.Object3D()
  const box = new THREE.Box3(), size = new THREE.Vector3()
  const sizes = rocks.map((r) => {
    box.setFromObject(r).getSize(size)
    return { wide: Math.max(size.x, size.z), low: box.min.y, middle: box.getCenter(new THREE.Vector3()), tall: size.y }
  })
  const rock = (x: number, z: number, wide: number, which = Math.floor(random() * rocks.length)) => {
    const s = sizes[which], k = wide / s.wide
    dummy.position.set(x, groundAt(x, z) - s.low * k - s.tall * k * 0.24, z)
    dummy.rotation.set(between(-0.12, 0.12), random() * Math.PI * 2, between(-0.12, 0.12))
    dummy.scale.setScalar(k)
    dummy.updateMatrix()
    // Turn around the middle of the rock, not around the corner of its scan
    places[which].push(dummy.matrix.clone().multiply(new THREE.Matrix4().makeTranslation(-s.middle.x, 0, -s.middle.z)).multiply(rocks[which].matrixWorld))
  }

  // Loose crushed stone on top of the gravel, so it has real height and an uneven edge against the lawn
  const chips: { m: THREE.Matrix4; c: THREE.Color }[] = []
  const chipTones = [0xa1a298, 0xb5b5a9, 0x8b8e86, 0xc9c9bd, 0x727871, 0xb0936a].map((c) => new THREE.Color(c))
  const dots = paint.getImageData(0, 0, 512, 512).data
  const wantedChips = isSmall() ? 4500 : 9000
  for (let i = 0; i < 90000 && chips.length < wantedChips; i++) {
    const x = between(-11, 11), z = between(-7.6, 9.2)
    if (x > HOUSE.x0 && x < HOUSE.x1 && z > HOUSE.z0 && z < HOUSE.z1 || x > DRIVE.x0 && x < DRIVE.x1 && z > DRIVE.z0) continue
    const px = Math.floor(((x - PLOT.x) / PLOT.size) * 512), pz = Math.floor(((z - PLOT.z) / PLOT.size) * 512)
    if (dots[(pz * 512 + px) * 4] < 130) continue
    const s = 0.012 + Math.pow(random(), 2.2) * 0.026
    dummy.position.set(x, LEVEL + 0.03 + s * 0.25, z)
    dummy.rotation.set(random() * 6.3, random() * 6.3, random() * 6.3)
    dummy.scale.set(s * between(0.8, 1.4), s * between(0.6, 0.9), s)
    dummy.updateMatrix()
    chips.push({ m: dummy.matrix.clone(), c: chipTones[Math.floor(Math.pow(random(), 1.4) * chipTones.length)].clone().multiplyScalar(between(0.85, 1.15)) })
  }
  const chip = new THREE.IcosahedronGeometry(1, 0), corner = chip.attributes.position
  for (let i = 0; i < corner.count; i++) {
    // The same corner moves the same way in every face that meets there
    const k = 0.78 + 0.34 * Math.abs(Math.sin(corner.getX(i) * 12.3 + corner.getY(i) * 7.1 + corner.getZ(i) * 4.7))
    corner.setXYZ(i, corner.getX(i) * k, corner.getY(i) * k, corner.getZ(i) * k)
  }
  chip.computeVertexNormals()
  const chipMesh = new THREE.InstancedMesh(chip, new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0.6 }), chips.length)
  chips.forEach(({ m, c }, i) => {
    chipMesh.setMatrixAt(i, m)
    chipMesh.setColorAt(i, c)
  })
  chipMesh.receiveShadow = true
  chipMesh.frustumCulled = false
  group.add(chipMesh)

  // ── Plants ──
  type Plant = { x: number; z: number; y: number; wide: number; tall: number; cell: readonly number[]; shade: number; tint: number }
  const all: Plant[] = []
  /** The house shades what grows behind it. */
  const shaded = (x: number, z: number) => 1 - 0.5 * step(-5.6, -4.4, x) * step(13.4, 11.6, x) * step(-15, -11, z) * step(-3.5, -6, z)
  const plant = (kind: keyof typeof PLANTS, x: number, z: number, scale = 1, tint = 0) => {
    const cells = PLANTS[kind], cell = cells[Math.floor(random() * cells.length)]
    const s = cell[4] * scale * between(0.85, 1.15)
    all.push({ x, z, y: groundAt(x, z) - 0.02, wide: s * cell[2], tall: s * cell[3], cell, shade: shaded(x, z) * between(0.86, 1.1), tint })
  }
  const inHouse = (x: number, z: number, m = 0) => x > HOUSE.x0 - m && x < HOUSE.x1 + m && z > HOUSE.z0 - m && z < HOUSE.z1 + m
  const inDrive = (x: number, z: number, m = 0) => x > DRIVE.x0 - m && x < DRIVE.x1 + m && z > DRIVE.z0
  /** Positions the camera passes through stay clear. */
  const eyes = [[14.8, 12.2], [14.2, 13], [15, 18.6], [17, 22], [9.6, 22], [6, 20], [-1.2, 13], [4.8, 23.5], [12, 26]]
  const clear = (x: number, z: number, r: number) => eyes.every(([ex, ez]) => Math.hypot(x - ex, z - ez) > r)

  // Bunchgrass over the meadow, in patches, thicker towards the edge above the lake
  const wanted = isSmall() ? 2800 : 6000
  for (let i = 0; i < 40000 && all.length < wanted; i++) {
    const x = between(-66, 48), z = -18.5 + Math.pow(random(), 1.25) * 38
    if (insideLot(x, z) > -0.5 || inDrive(x, z, 0.5) || !clear(x, z, 3.4)) continue
    const rim = step(5, 0.5, z - edgeAt(x))
    if (z < edgeAt(x) - 1.5 || random() > 0.55 + drift(x * 2.2, z * 2.2) * 0.6 + rim * 0.6) continue
    const front = z > 6 ? 0.72 : 1
    plant(random() < 0.42 ? "fresh" : "dry", x, z, (0.42 + Math.pow(random(), 2) * 0.95) * front, between(0.15, 0.85))
  }
  // On tall screens the camera stands further back, so the meadow carries on towards the street
  const more = all.length + (isSmall() ? 900 : 700)
  for (let i = 0; i < 20000 && all.length < more; i++) {
    const x = between(-60, 50), z = between(17, 46)
    if (insideLot(x, z) > -0.5 || inDrive(x, z, 0.4) || !clear(x, z, 3.4) || random() > 0.5 + drift(x * 2.2, z * 2.2) * 0.8) continue
    const kind = random()
    plant(kind < 0.2 ? "fresh" : kind < 0.23 ? "green" : "dry", x, z, 0.3 + Math.pow(random(), 2) * 0.6, between(0.35, 1))
  }
  // The sides of the lot: natural boulders shoulder to shoulder, smaller stones in the gaps, wild grass on the far side
  lotSides(0.42).forEach((p, i) => {
    const big = i % 4 < 2, aside = big ? 0.12 : 0.4
    rock(p.x + between(-aside, aside), p.z + between(-aside, aside), big ? between(0.85, 1.45) : between(0.32, 0.6))
    const x = p.x + (i % 2 ? 1 : -1) * between(0.5, 0.9)
    if (random() < 0.6) plant(random() < 0.4 ? "fresh" : "dry", x, p.z + between(-0.3, 0.3), between(0.4, 0.75), 0.6)
  })
  // Boulders and shrubs that break up the meadow
  for (const [x, z, w] of [[-35.5, 3, 1.9], [-36.9, 3.9, 1.1], [-34, -9, 2.4], [-32.4, -7.6, 1.2], [-37, -14, 2], [21, -11, 2.1], [22.6, -10, 1.2], [26, -13, 2.2], [27, -4, 1.6], [-40, -2, 1.7], [-38, 11.5, 1.5]]) {
    rock(x, z, w)
    for (let k = 0; k < 4; k++) {
      const a = random() * 6.28
      plant(k ? "dry" : random() < 0.5 ? "bush" : "tall", x + Math.cos(a) * w * 0.6, z + Math.sin(a) * w * 0.6, k ? between(0.5, 0.9) : 0.75, k ? 1 : 0)
    }
  }
  for (let i = 0; i < 26; i++) {
    const x = between(-60, 42), z = between(-16, 6)
    if (insideLot(x, z) < -1.5) plant(random() < 0.6 ? "bush" : "shrub", x, z, between(0.6, 1))
  }
  // Beds: rocks along the outline, planting in loose groups inside
  beds.forEach((curve, b) => {
    for (const p of curve.getSpacedPoints(b ? 34 : 60)) {
      if (inHouse(p.x, p.z, 0.4) || inDrive(p.x, p.z, 0.15)) continue
      if (random() < 0.62) rock(p.x + between(-0.15, 0.15), p.z + between(-0.15, 0.15), between(0.18, 0.42), 1 + Math.floor(random() * (rocks.length - 1)))
      if (random() < 0.4) plant("fresh", p.x + between(-0.3, 0.3), p.z + between(-0.3, 0.3), between(0.35, 0.55), 0.3)
    }
  })
  for (const [kind, x, z, s] of [
    ["tall", -2.2, 7.5, 0.75], ["green", -3, 7.9, 0.6], ["tall", -6.9, 7.9, 0.85], ["shrub", -8, 7.5, 0.6], ["green", -7.5, 8.2, 0.6], ["tall", -9.4, 7, 0.85],
    ["green", -8.9, 7.8, 0.6], ["bush", -9.9, 5.8, 0.5], ["tall", -9.9, 4.2, 0.8], ["green", -9.7, 2.8, 0.6], ["fresh", -4.4, 7.6, 0.55],
    ["green", 9.6, 6, 0.55], ["tall", 10, 5.2, 0.7], ["fresh", 9.8, 4, 0.55], ["green", 9.9, 2.6, 0.6], ["shrub", 9.9, 0.8, 0.5], ["tall", 10, -0.8, 0.75], ["green", 10, -2.2, 0.6], ["bush", 10, -3.8, 0.5], ["tall", 9.7, -5.2, 0.8],
  ] as const) plant(kind, x, z, s)
  rock(-4.6, 7.9, 1, 0)
  rock(-9.8, 6.4, 0.8, 0)
  rock(10, 3.3, 0.7, 0)
  // Pines, off to the sides so the lake stays open
  const pines = [[-31, -8.5, 7.6], [-33.4, -12, 9.2], [-30.4, -14.5, 6.4], [-37, -6, 8.4], [-40, -13, 9.6], [-44, -4, 8], [14.7, -17, 7], [18.2, -12, 8], [13.6, -23, 8.6], [17, -20, 8.2], [21.5, -15.5, 8.8], [23, -8.5, 7.8], [27, -12, 9], [33, -6, 7.8]]
  group.add(makePines(pines, plants, bark, dusk))
  rocks.forEach((r, i) => {
    if (!places[i].length) return
    const material = (r.material as THREE.MeshStandardMaterial).clone()
    material.envMapIntensity = 0.7
    // The scans are reddish; local stone is a light, slightly warm grey
    const gain = i ? 1.65 : 1.1
    material.color.setRGB(gain, gain * 0.985, gain * 0.95)
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))), diffuseColor.rgb, 0.3);")
    }
    const mesh = new THREE.InstancedMesh(r.geometry, material, places[i].length)
    places[i].forEach((m, k) => mesh.setMatrixAt(k, m))
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    group.add(mesh)
  })

  const card = new THREE.InstancedBufferGeometry()
  card.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3))
  card.setIndex([0, 1, 2, 0, 2, 3])
  card.instanceCount = all.length
  card.setAttribute("spot", new THREE.InstancedBufferAttribute(Float32Array.from(all.flatMap((p) => [p.x, p.y, p.z])), 3))
  card.setAttribute("size", new THREE.InstancedBufferAttribute(Float32Array.from(all.flatMap((p, i) => [p.wide * (i % 2 ? -1 : 1), p.tall])), 2))
  card.setAttribute("cell", new THREE.InstancedBufferAttribute(Float32Array.from(all.flatMap(({ cell: [c, r, w, h] }) => [c / 4, 1 - (r + h) / 4, w / 4, h / 4])), 4))
  card.setAttribute("tone", new THREE.InstancedBufferAttribute(Float32Array.from(all.flatMap((p) => [p.shade, p.tint])), 2))
  const facing = /* glsl */ `
    vec3 way = cameraPosition - spot; way.y = 0.0; way = normalize(way);
    vec3 side = vec3(way.z, 0.0, -way.x);`
  const leaves = new THREE.Mesh(card, new THREE.ShaderMaterial({
    uniforms: { plants: { value: plants }, dusk },
    side: THREE.DoubleSide,
    alphaToCoverage: true,
    // Leaf edges must not make the canvas itself see-through, or the page colour shows around every plant
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    vertexShader: /* glsl */ `
      attribute vec3 spot; attribute vec2 size, tone; attribute vec4 cell; varying vec2 vAt, vTone; varying float vUp;
      void main() {
        ${facing}
        // Nothing grows right in front of the lens
        float room = smoothstep(3.0, 5.5, distance(cameraPosition.xz, spot.xz));
        vec3 p = spot + (side * position.x * size.x + vec3(0.0, position.y * size.y, 0.0)) * room;
        vAt = cell.xy + (vec2(position.x + 0.5, position.y) * 0.992 + 0.004) * cell.zw; vTone = tone; vUp = position.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D plants; uniform float dusk; varying vec2 vAt, vTone; varying float vUp;
      void main() {
        vec4 c = texture2D(plants, vAt);
        float edge = clamp((c.a - 0.3) / max(fwidth(c.a), 0.0001) + 0.5, 0.0, 1.0);
        if (edge < 0.02) discard;
        vec3 color = c.rgb / max(c.a, 0.02);
        color *= mix(vec3(1.0), vec3(1.0, 0.86, 0.58), max(vTone.y, 0.0)) * mix(vec3(1.0), vec3(0.84, 1.12, 0.6), max(-vTone.y, 0.0)) * vTone.x * mix(0.55, 1.0, smoothstep(0.0, 0.22, vUp));
        color *= mix(vec3(1.0), vec3(0.27, 0.26, 0.34), dusk);
        gl_FragColor = vec4(color, edge);
        #include <colorspace_fragment>
      }`,
  }))
  leaves.frustumCulled = false
  leaves.renderOrder = 1
  group.add(leaves)

  // Soft shadow at the foot of every plant, falling away from the sun
  const shadow = card.clone() as THREE.InstancedBufferGeometry
  shadow.instanceCount = all.length
  const shadows = new THREE.Mesh(shadow, new THREE.ShaderMaterial({
    uniforms: { dusk },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec3 spot; attribute vec2 size; varying vec2 vAt;
      void main() {
        vAt = vec2(position.x * 2.0, position.y * 2.0 - 1.0);
        vec2 along = normalize(vec2(0.42, -1.0)), across = vec2(-along.y, along.x);
        vec2 p = across * vAt.x * abs(size.x) * 0.42 + along * (vAt.y * 0.36 + 0.22) * size.y * 0.8;
        gl_Position = projectionMatrix * viewMatrix * vec4(spot + vec3(p.x, 0.045, p.y), 1.0);
      }`,
    fragmentShader: "uniform float dusk; varying vec2 vAt; void main() { float d = 1.0 - smoothstep(0.0, 1.0, length(vAt)); gl_FragColor = vec4(0.05, 0.04, 0.03, d * d * mix(0.62, 0.4, dusk)); }",
  }))
  shadows.frustumCulled = false
  shadows.renderOrder = -1
  group.add(shadows)

  return {
    group,
    setDusk: (t: number) => { dusk.value = t },
    dispose: () => { for (const t of [plants, lawn, bark, paving, outline, gravel, ...stone, ...meadow, ...pebbles]) t.dispose() },
  }
}
