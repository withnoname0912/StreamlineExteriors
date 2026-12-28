import * as THREE from "three"
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import { END, INTRO_START, SCROLL_START } from "./steps"
import { createLakeView } from "./lakeView"
import { createLandscape, type LandscapeParts } from "./landscape"
import { REAL_STONES, STONE_PHOTO } from "./stones"
import { FIRST_PICTURE } from "./assets"
import { FACES, PATHS, POST, POST_FACES, ROOFS, slopeAt, type Face, type Rect, type Roof } from "./housePlan"

/** Direction a piece grows in: "in" moves without growing, "front" and "back" run along z. */
type Grow = "x" | "y" | "in" | "front" | "back"
/** One board, stud or sheet. x, y, w, h and z are local to its wall or roof (see `at`); without `at` they are house metres. */
type Piece = Rect & {
  z0: number; z1: number; delay: number; grow: Grow
  at?: THREE.Matrix4; clip?: string; from?: [number, number, number]; tilt?: number; tint?: number; turn?: number
}
type Look = {
  color: number; rough: number; metal?: number; map?: THREE.Texture
  /** Relief of the surface, and the real size one repeat of the pictures covers on every board (0: once over the full side). */
  relief?: THREE.Texture; depth?: number; repeat?: [number, number]
  /** Framing lumber: grain follows the longest side of each piece, and the cut ends are darker. */
  lumber?: boolean
}

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const ease = (t: number) => 1 - Math.pow(1 - t, 3)
const smooth = (t: number) => t * t * (3 - 2 * t)
/** Steady variation, so boards differ slightly but never flicker between renders. */
const noise = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453
  return s - Math.floor(s)
}

/** Cuts the openings out of a rectangle and returns what is left. */
function cut(rect: Rect, openings: Rect[], margin = 0): Rect[] {
  let parts = [rect]
  for (const o of openings) {
    const ox = o.x - margin, oy = o.y - margin, ox2 = o.x + o.w + margin, oy2 = o.y + o.h + margin
    parts = parts.flatMap((r) => {
      const x2 = r.x + r.w, y2 = r.y + r.h
      if (ox >= x2 || ox2 <= r.x || oy >= y2 || oy2 <= r.y) return [r]
      const top = Math.max(r.y, oy), bottom = Math.min(y2, oy2)
      return [
        { x: r.x, y: r.y, w: r.w, h: oy - r.y },
        { x: r.x, y: oy2, w: r.w, h: y2 - oy2 },
        { x: r.x, y: top, w: ox - r.x, h: bottom - top },
        { x: ox2, y: top, w: x2 - ox2, h: bottom - top },
      ].filter((p) => p.w > 0.015 && p.h > 0.015)
    })
  }
  return parts
}

export type HouseScene = {
  /** Draws the build at this point. With `seconds` since the last frame the camera glides there, without it cuts straight to it. Returns true while the camera is still on its way. */
  render: (progress: number, seconds?: number) => boolean
  resize: (width: number, height: number) => void
  /** Gets the graphics card ready in short turns, so the page stays usable. Ends on the first picture of the build. */
  prepare: () => Promise<void>
  dispose: () => void
}

/**
 * three.js reads the shadow in 5 places per pixel, which turns grainy once the edges are wide. This looks at 4 places first and only
 * where those disagree, along the edge of a shadow, at 7 more.
 */
const softenShadows = () => {
  const five = /shadow = \(\s*texture\( shadowMap[^;]*vogelDiskSample[^;]*\* 0\.2;/
  const chunk = THREE.ShaderChunk as Record<string, string>
  chunk.shadowmap_pars_fragment = chunk.shadowmap_pars_fragment.replace(five, `shadow = 0.0;
				for ( int i = 7; i < 11; i ++ ) shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, 11, phi ) * radius, shadowCoord.z ) );
				if ( shadow > 0.001 && shadow < 3.999 ) {
					for ( int i = 0; i < 7; i ++ ) shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, 11, phi ) * radius, shadowCoord.z ) );
					shadow /= 11.0;
				} else shadow *= 0.25;`)
}

export function createHouseScene(canvas: HTMLCanvasElement, photo: THREE.Texture | null, landscape: LandscapeParts | null): HouseScene {
  softenShadows()
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.localClippingEnabled = true

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(32, 1, 1, 900)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const environment = pmrem.fromScene(new RoomEnvironment(), 0.04)
  scene.environment = environment.texture

  const sun = new THREE.DirectionalLight(0xfff1de, 2.9)
  sun.position.set(-7, 15, 17)
  sun.castShadow = true
  sun.shadow.mapSize.set(3072, 3072)
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0.03
  // Soft edges, and some skylight inside the shade
  sun.shadow.radius = 7
  sun.shadow.intensity = 0.8
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 11, bottom: -11, near: 1, far: 50 })
  const fill = new THREE.DirectionalLight(0xbfcaff, 0.9)
  fill.position.set(14, 6, 3)
  scene.add(sun, fill)

  // The plan is drawn from the front door; this centres the house on the turning point of the camera
  const house = new THREE.Group()
  house.position.x = -1.6
  scene.add(house)
  house.updateMatrixWorld()

  // ── Frames of reference ──
  const faceMatrix = new Map<Face, THREE.Matrix4>()
  for (const f of [...FACES, ...POST_FACES]) {
    const turn = f.side === "front" ? 0 : f.side === "right" ? Math.PI / 2 : f.side === "left" ? -Math.PI / 2 : Math.PI
    faceMatrix.set(f, new THREE.Matrix4().makeRotationY(turn).setPosition(f.x, 0, f.z))
  }
  const roofMatrix = new Map<Roof, THREE.Matrix4>()
  const cutPlanes: Record<string, THREE.Plane> = {}
  for (const [key, r] of Object.entries(ROOFS)) {
    roofMatrix.set(r, new THREE.Matrix4().makeRotationZ(Math.atan(r.slope)).setPosition(r.x0, r.y, 0))
    // Keeps what is below the roof, so walls end on the slope
    cutPlanes[key] = new THREE.Plane().setFromNormalAndCoplanarPoint(
      new THREE.Vector3(r.slope, -1, 0).normalize(), new THREE.Vector3(r.x0, r.y, 0)).applyMatrix4(house.matrixWorld)
  }

  /** Extent of a layer along a wall. At outside corners the front layer runs past and the side layer stops against it. */
  const span = (f: Face, z0: number, z1: number) => {
    const more = f.side === "front" ? z1 : z0
    return { a: f.startCorner ? -more : 0, b: f.length + (f.endCorner ? more : 0) }
  }

  // ── Timeline: every layer registers the part of the scroll it is built in ──
  const updates: ((p: number) => void)[] = []
  const during = (from: number, to: number, fn: (t: number) => void) => {
    let last = -1
    updates.push((p) => {
      const t = clamp((p - from) / (to - from))
      if (t !== last) fn((last = t))
    })
  }

  const box = new THREE.BoxGeometry(1, 1, 1)
  const dummy = new THREE.Object3D()
  const std = ({ color, rough, metal = 0, map, relief, depth = 1, repeat, lumber }: Look) => {
    const material = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, map: map ?? null, bumpMap: relief ?? null, bumpScale: depth })
    if (lumber) {
      material.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying float vEnd;").replace("#include <uv_vertex>", `#include <uv_vertex>
          vec3 side = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          vec3 on = position * side, facing = abs(normal);
          vec3 run = side.x > side.y && side.x > side.z ? vec3(1.0, 0.0, 0.0) : side.y > side.z ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0);
          vec3 width = vec3(1.0) - run - facing;
          vEnd = step(0.5, dot(run, facing));
          float board = fract(float(gl_InstanceID) * 0.618);
          vec2 grain = vec2(dot(on, run) / 2.4 + board, dot(on, max(width, 0.0)) / 0.3 + board * 7.3);
          vMapUv = grain; vBumpMapUv = grain;`)
        shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vEnd;")
          .replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb *= mix(vec3(1.0), vec3(0.78, 0.68, 0.56), vEnd);")
      }
      material.customProgramCacheKey = () => "lumber"
    }
    if (repeat) {
      // Grain keeps its real size however long a board is, and no two boards show the same part of it
      const [u, v] = repeat
      const scale = `vec2(${u ? `length(instanceMatrix[0].xyz) / ${u.toFixed(4)}` : "1.0"}, ${v ? `length(instanceMatrix[1].xyz) / ${v.toFixed(4)}` : "1.0"})`
      const shift = `vec2(${u ? "fract(float(gl_InstanceID) * 0.618)" : "0.0"}, ${v > 0.5 ? "fract(float(gl_InstanceID) * 0.381)" : "0.0"})`
      material.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader.replace("#include <uv_vertex>", `#include <uv_vertex>
          #ifdef USE_MAP
            vMapUv = vMapUv * ${scale} + ${shift};
          #endif
          #ifdef USE_BUMPMAP
            vBumpMapUv = vBumpMapUv * ${scale} + ${shift};
          #endif`)
      }
      material.customProgramCacheKey = () => `board ${u} ${v}`
    }
    return material
  }

  function addPieces(all: Piece[], look: Look, from: number, to: number, { distance = 0.5, overlap = 0.22 } = {}) {
    const byClip = new Map<string, Piece[]>()
    for (const p of all) byClip.set(p.clip ?? "", [...(byClip.get(p.clip ?? "") ?? []), p])
    byClip.forEach((pieces, clip) => {
      const material = std({ ...look, color: 0xffffff })
      if (clip) Object.assign(material, { clippingPlanes: [cutPlanes[clip]], clipShadows: true })
      const mesh = new THREE.InstancedMesh(box, material, pieces.length)
      mesh.castShadow = mesh.receiveShadow = true
      mesh.frustumCulled = false
      const c = new THREE.Color()
      pieces.forEach((piece, i) => mesh.setColorAt(i, c.set(look.color).multiplyScalar(1 + (piece.tint ?? 0))))
      house.add(mesh)
      const shown = new Float32Array(pieces.length).fill(-1)
      during(from, to, (p) => {
        pieces.forEach((s, i) => {
          const t = ease(clamp((p - s.delay * (1 - overlap)) / overlap))
          if (t === shown[i]) return
          shown[i] = t
          if (t <= 0) dummy.scale.setScalar(0)
          else {
            const gx = s.grow === "x" ? t : 1
            const gy = s.grow === "y" ? t : 1
            const deep = s.z1 - s.z0
            const gz = s.grow === "front" || s.grow === "back" ? t : 1
            const middle = s.grow === "front" ? s.z0 + (deep * gz) / 2 : s.grow === "back" ? s.z1 - (deep * gz) / 2 : (s.z0 + s.z1) / 2
            const [ox, oy, oz] = s.from ?? [0, 0, s.grow === "in" ? distance : distance * 0.25]
            dummy.scale.set(s.w * gx, s.h * gy, deep * gz)
            dummy.position.set(s.x + (s.w * gx) / 2 + ox * (1 - t), s.y + (s.h * gy) / 2 + oy * (1 - t), middle + oz * (1 - t))
            dummy.rotation.set(s.tilt ?? 0, 0, s.turn ?? 0)
          }
          dummy.updateMatrix()
          if (s.at) dummy.matrix.premultiply(s.at)
          mesh.setMatrixAt(i, dummy.matrix)
        })
        mesh.instanceMatrix.needsUpdate = true
        mesh.visible = p > 0
      })
    })
  }
  /** Pieces of one wall layer, with openings and the roof slope already taken care of. */
  const onFace = (f: Face, pieces: Piece[]): Piece[] =>
    pieces.filter((p) => p.w > 0.004 && p.h > 0.004 && p.y < f.top).map((p) => {
      const h = Math.min(p.h, f.top - p.y)
      return { ...p, h, at: faceMatrix.get(f), clip: f.roof }
    })
  const clad = FACES.filter((f) => f.cladding)
  const all = (faces: Face[], make: (f: Face) => Piece[]) => faces.flatMap((f) => onFace(f, make(f)))

  // ── Ground ──
  const slab = new THREE.Mesh(box, std({ color: 0x8b8c90, rough: 0.95 }))
  slab.scale.set(18.4, 0.5, 12.3)
  slab.position.set(1.6, -0.251, 0.15)
  slab.receiveShadow = true
  house.add(slab)
  const lake = createLakeView(photo)
  scene.add(lake.group)
  const land = landscape && createLandscape(landscape)
  if (land) scene.add(land.group)

  // ── Framing ──
  // Real sizes: every board is 38 mm thick. Walls are 2x6, headers doubled 2x8, rafters 2x10
  const STUD = 0.038, WALL = 0.14, SPACING = 0.406
  const spruce = makeLumber()
  const LUMBER: Look = { color: 0xd39d5c, rough: 0.82, map: spruce.color, relief: spruce.relief, depth: 0.8, lumber: true }
  const plywood = makePlywood()
  const PLYWOOD: Look = { color: 0xe0b884, rough: 0.82, map: plywood.color, relief: plywood.relief, depth: 0.6, repeat: [2.4, 1.2] }
  addPieces(all(FACES, (f) => {
    const { a, b } = span(f, -0.14, 0)
    const upper = f.base > 1
    const start = upper ? 0.45 : 0
    const pieces: Piece[] = []
    const add = (r: Rect, delay: number, grow: Grow, { turn = 0, z0 = -WALL, z1 = 0, tint = 0 } = {}) =>
      pieces.push({ ...r, z0, z1, delay: start + delay, grow, turn, tint: tint + (noise(pieces.length + f.length) - 0.5) * 0.26 })
    // Bottom plate. On the slab it is pressure treated, so darker
    cut({ x: a, y: f.base, w: b - a, h: STUD }, f.openings).forEach((r) => add(r, 0, "x", { tint: upper ? 0 : -0.3 }))
    for (let x = a, i = 0; x < b; x += SPACING, i++) {
      const sx = Math.min(x, b - STUD), delay = 0.06 + (0.26 * (sx - a)) / (b - a)
      cut({ x: sx, y: f.base + STUD, w: STUD, h: slopeAt(f, sx) - f.base - STUD * 3 }, f.openings, 0.05).forEach((r) => add(r, delay, "y"))
      // Blocking between the studs, staggered so each end can be nailed
      const gap = Math.min(SPACING, b - sx) - STUD
      if (gap > 0.1) cut({ x: sx + STUD, y: f.base + 1.22 + (i % 2) * STUD, w: gap, h: STUD }, f.openings, 0.05).filter((r) => r.w > gap - 0.01).forEach((r) => add(r, 0.38, "x"))
    }
    // Double top plate, tilted with the roof
    const y0 = slopeAt(f, a), y1 = slopeAt(f, b)
    const long = Math.hypot(b - a, y1 - y0), turn = Math.atan2(y1 - y0, b - a)
    for (const k of [0, 1]) add({ x: (a + b) / 2 - long / 2, y: (y0 + y1) / 2 - 0.015 - STUD * (2 - k), w: long, h: STUD }, 0.38 + k * 0.05, "in", { turn, tint: k * 0.08 })
    for (const o of f.openings) {
      const x0 = Math.max(o.x - STUD, a), x1 = Math.min(o.x + o.w + STUD, b)
      // Trimmer studs carry the header, king studs run past it
      if (x0 > a) {
        add({ x: x0, y: f.base, w: STUD, h: o.y + o.h - f.base }, 0.34, "y")
        if (x0 - STUD > a) add({ x: x0 - STUD - 0.002, y: f.base, w: STUD, h: slopeAt(f, x0) - f.base - STUD * 3 }, 0.32, "y", { tint: -0.06 })
      }
      if (x1 < b) {
        add({ x: x1 - STUD, y: f.base, w: STUD, h: o.y + o.h - f.base }, 0.34, "y")
        if (x1 + STUD < b) add({ x: x1 + 0.002, y: f.base, w: STUD, h: slopeAt(f, x1) - f.base - STUD * 3 }, 0.32, "y", { tint: -0.06 })
      }
      // Two 2x8s on edge with a gap between them, under a flat plate
      for (const z0 of [-WALL, -STUD]) add({ x: x0, y: o.y + o.h, w: x1 - x0, h: 0.184 }, 0.42, "x", { z0, z1: z0 + STUD, tint: 0.05 })
      add({ x: x0, y: o.y + o.h + 0.184, w: x1 - x0, h: STUD }, 0.44, "x")
      if (o.y > 0.1 + f.base) add({ x: x0, y: o.y - STUD, w: x1 - x0, h: STUD }, 0.4, "x")
    }
    return pieces
  }), LUMBER, INTRO_START, 0.72)

  // ── Roofs: rafters, plywood and standing seam metal now, soffit and fascia later ──
  const roofs = Object.values(ROOFS)
  const along = (r: Roof, x: number) => (x - r.x0) * Math.hypot(1, r.slope)
  const RAFTER = 0.22
  const DECK = RAFTER + 0.02, PAN = RAFTER + 0.075, SEAM = PAN + 0.05, PANEL = 0.54
  const rafters: Piece[] = [], decks: Piece[] = [], pans: Piece[] = [], seams: Piece[] = []
  roofs.forEach((r, k) => {
    const at = roofMatrix.get(r)!
    // Seen from above, so a sheet lies flat with its grain along the slope
    const flat = at.clone().multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2))
    for (const q of r.parts) {
      const x0 = along(r, q.x0), x1 = along(r, q.x1)
      // Rafters stop behind the board that closes the front edge. Sharing its face would make both flicker
      for (let x = x0; x < x1 - STUD * 2; x += 0.6)
        rafters.push({ at, x, y: 0, w: STUD, h: RAFTER, z0: q.z0, z1: q.z1 - STUD, delay: 0.1 * k + (0.5 * (x - x0)) / (x1 - x0), grow: "y", tint: (noise(x + k) - 0.5) * 0.26 })
      rafters.push({ at, x: x1 - STUD, y: 0, w: STUD, h: RAFTER, z0: q.z0, z1: q.z1 - STUD, delay: 0.1 * k + 0.5, grow: "y" })
      rafters.push({ at, x: x0, y: 0, w: x1 - x0, h: RAFTER, z0: q.z1 - STUD, z1: q.z1, delay: 0.1 * k + 0.5, grow: "x" })
      for (let row = 0, z = q.z1; z > q.z0 + 0.02; row++, z -= 1.2)
        for (let x = x0 - (row % 2) * 1.2; x < x1; x += 2.4) {
          const a = Math.max(x, x0) + 0.004, b = Math.min(x + 2.4, x1) - 0.004, h = Math.min(1.2, z - q.z0) - 0.008
          if (b > a) decks.push({ at: flat, x: a, y: -z + 0.004, w: b - a, h, z0: RAFTER, z1: DECK, delay: 0.1 * k + (0.4 * (q.z1 - z)) / (q.z1 - q.z0) + 0.1 * noise(x + row), grow: "in", tint: (noise(row * 5 + x + k) - 0.5) * 0.16 })
        }
      // Panels run down the slope, on the flat porch roof towards the street. Every joint is a folded, raised seam
      const down = r.slope !== 0
      const start = down ? q.z1 : x0, end = down ? q.z0 : x1, sign = down ? -1 : 1
      for (let i = 0, v = start; (end - v) * sign > 0.03; i++, v += sign * PANEL) {
        const next = down ? Math.max(v - PANEL, end) : Math.min(v + PANEL, end)
        const delay = 0.08 * k + (0.6 * Math.abs(v - start)) / Math.abs(end - start)
        const strip = (lo: number, hi: number, y: number, h: number) => (down
          ? { at, x: x0, w: x1 - x0, y, h, z0: lo, z1: hi, delay, grow: "x" as const }
          : { at, x: lo, w: hi - lo, y, h, z0: q.z0, z1: q.z1, delay, grow: "back" as const })
        pans.push({ ...strip(Math.min(v, next), Math.max(v, next), DECK, PAN - DECK), tint: (noise(i * 7 + k) - 0.5) * 0.3 })
        if (i) seams.push(strip(v - 0.007, v + 0.007, PAN, SEAM - PAN), strip(v - 0.015, v + 0.015, SEAM - 0.013, 0.013))
      }
    }
    // Closed trim along the high edge
    if (r.slope) for (const q of r.parts) {
      const high = r.slope > 0 ? r.x1 : r.x0
      if ((r.slope > 0 ? q.x1 : q.x0) !== high) continue
      const x = along(r, high) - (r.slope > 0 ? 0.09 : 0)
      seams.push({ at, x, w: 0.09, y: DECK, h: SEAM - DECK + 0.006, z0: q.z0, z1: q.z1, delay: 0.6 + 0.08 * k, grow: "back" })
    }
  })
  addPieces(rafters, LUMBER, 0.5, 0.86)
  addPieces(decks, PLYWOOD, 0.8, 1.02)
  const STEEL: Look = { color: 0x131417, rough: 0.55, metal: 0.4 }
  addPieces(pans, STEEL, 0.98, SCROLL_START - 0.01, { overlap: 0.3 })
  addPieces(seams, { ...STEEL, color: 0x3a3c43 }, 0.99, SCROLL_START, { overlap: 0.3 })

  // ── Sheathing ──
  const SHEET = 0.02
  const nails: Piece[] = [], joints: Piece[] = []
  addPieces([
    ...all(FACES, (f) => {
      const { a, b } = span(f, 0, SHEET)
      const pieces: Piece[] = []
      for (let row = 0, y = f.base; y < f.top; row++, y += 1.2)
        for (let x = a - (row % 2) * 1.2; x < b; x += 2.4) {
          const x0 = Math.max(x, a) + 0.005, x1 = Math.min(x + 2.4, b) - 0.005
          if (x1 <= x0) continue
          const delay = y * 0.09 + (0.3 * (x0 - a)) / (b - a), tint = (noise(row * 9 + x) - 0.5) * 0.26
          cut({ x: x0, y: y + 0.004, w: x1 - x0, h: 1.192 }, f.openings).forEach((r) => pieces.push({ ...r, z0: 0, z1: SHEET, delay, grow: "in", tint }))
          // The gap between two sheets is dark
          for (const gap of [{ x: x1 - 0.004, y, w: 0.016, h: 1.2 }, { x: x0, y: y + 1.192, w: x1 - x0, h: 0.016 }])
            if (gap.x < b - 0.02) cut(gap, f.openings).forEach((r) => joints.push(...onFace(f, [{ ...r, z0: 0.004, z1: 0.01, delay, grow: "in" }])))
          // Nailed to every stud
          if (f.side === "back") continue
          for (let u = x0 + 0.03; u < x1; u += Math.min(0.41, Math.max(0.05, x1 - 0.03 - u)))
            for (let v = y + 0.04; v < Math.min(y + 1.2, f.top); v += 0.28)
              if (cut({ x: u, y: v, w: 0.016, h: 0.016 }, f.openings).length && v < slopeAt(f, u) - 0.05) nails.push({ x: u, y: v, w: 0.016, h: 0.016, z0: SHEET, z1: SHEET + 0.0015, delay, grow: "in", at: faceMatrix.get(f) })
        }
      return pieces
    }),
    { ...POST, y: 0, delay: 0.2, grow: "y" },
  ], PLYWOOD, 0.84, SCROLL_START)
  addPieces(joints, { color: 0x3a2715, rough: 1 }, 0.84, SCROLL_START)
  addPieces(nails, { color: 0x54422f, rough: 0.6 }, 0.84, SCROLL_START)

  // ── House wrap: rolls run around the house, lower course first so the next one laps over it ──
  const wrapTexture = makeWrapTexture("#f1f2f5", "rgba(20,0,139,0.62)")
  const paperTexture = makeWrapTexture("#6b6f75", "rgba(12,8,60,0.8)")
  const meshTexture = makeMeshTexture()
  for (const t of [wrapTexture, paperTexture, meshTexture]) t.anisotropy = renderer.capabilities.getMaxAnisotropy()
  type Path = { y0: number; y1: number; from: number; to: number; faces: Face[] }
  /** Rolls a sheet out along a run of walls. */
  const rollOut = (path: Path, look: THREE.MeshStandardMaterialParameters, rollColor: number, z: number, size = 0.13) => {
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(size, size, 1, 28), std({ color: rollColor, rough: 0.7 }))
    roll.castShadow = true
    house.add(roll)
    let total = 0
    const strips = path.faces.map((f) => {
      const { a, b } = span(f, z, z)
      const y0 = Math.max(f.base, path.y0), y1 = Math.min(f.top, path.y1)
      const geometry = mergeGeometries(cut({ x: a, y: y0, w: b - a, h: y1 - y0 }, f.openings).filter((r) => r.w > 0.001 && r.h > 0.001).map((r) => {
        const g = new THREE.PlaneGeometry(r.w, r.h).translate(r.x + r.w / 2, r.y + r.h / 2, z)
        const pos = g.attributes.position
        g.setAttribute("uv", new THREE.Float32BufferAttribute(Array.from({ length: pos.count }, (_, i) => [pos.getX(i) + total, pos.getY(i)]).flat(), 2))
        return g
      }))
      const edge = new THREE.Plane()
      const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
        roughness: 0.62, ...look, side: THREE.DoubleSide, clippingPlanes: f.roof ? [edge, cutPlanes[f.roof]] : [edge],
      }))
      mesh.applyMatrix4(faceMatrix.get(f)!)
      mesh.receiveShadow = true
      house.add(mesh)
      const strip = { f, mesh, edge, a, b, y0, y1, begins: total }
      total += b - a
      return strip
    })
    const point = new THREE.Vector3(), direction = new THREE.Vector3()
    during(path.from, path.to, (t) => {
      const d = smooth(t) * (total + 0.02)
      roll.visible = t > 0 && t < 1
      for (const s of strips) {
        const u = s.a + d - s.begins
        const matrix = faceMatrix.get(s.f)!
        s.mesh.visible = u > s.a
        direction.set(1, 0, 0).transformDirection(matrix)
        point.set(Math.min(u, s.b + 0.05), 0, 0).applyMatrix4(matrix).add(house.position)
        s.edge.setFromNormalAndCoplanarPoint(direction.negate(), point)
        if (u > s.a && u <= s.b) {
          const top = Math.min(s.y1, slopeAt(s.f, u))
          roll.scale.y = Math.max(0.05, top - s.y0)
          roll.position.set(u, (top + s.y0) / 2, size + 0.03).applyMatrix4(matrix)
          roll.rotation.y = -d * 6
        }
      }
    })
  }
  PATHS.forEach((path, course) =>
    rollOut({ ...path, faces: path.faces.map((name) => FACES.find((f) => f.name === name)!) }, { map: wrapTexture }, 0xf2f3f6, SHEET + 0.004 + (course % 2) * 0.004))

  // ── Flashing, windows and doors ──
  const frameBlack = std({ color: 0x17181b, rough: 0.4, metal: 0.3 })
  const glowTexture = makeGlowTexture()
  const glass = new THREE.MeshStandardMaterial({ color: 0x46566e, roughness: 0.08, metalness: 0.6, emissive: 0xffc47e, emissiveIntensity: 0, emissiveMap: glowTexture })
  glass.envMapIntensity = 1.7
  const frosted = new THREE.MeshStandardMaterial({ color: 0x929b9b, roughness: 0.35, metalness: 0.1, emissive: 0xffdfae, emissiveIntensity: 0 })
  const doorWood = std({ color: 0xb8713a, rough: 0.5 })
  const glows: { material: THREE.MeshStandardMaterial; strength: number }[] = []
  const TAPE = 0.13

  /** Flies one window or door in from well in front of the wall, fading in on the way and slowing into its opening. */
  const flyIn = (f: Face, parts: [Omit<Piece, "delay" | "grow">[], THREE.MeshStandardMaterial][], from: number, to: number) => {
    const holder = new THREE.Group()
    const unit = new THREE.Group()
    holder.applyMatrix4(faceMatrix.get(f)!)
    holder.add(unit)
    house.add(holder)
    const meshes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = []
    for (const [pieces, base] of parts) {
      if (!pieces.length) continue
      // Its own copy, so each unit fades separately
      const material = base.clone()
      material.transparent = true
      if (base === glass) glows.push({ material, strength: 1 })
      if (base === frosted) glows.push({ material, strength: 0.42 })
      const mesh = new THREE.Mesh(mergeGeometries(pieces.map((s) =>
        new THREE.BoxGeometry(s.w, s.h, s.z1 - s.z0).translate(s.x + s.w / 2, s.y + s.h / 2, (s.z0 + s.z1) / 2))), material)
      mesh.receiveShadow = true
      meshes.push(mesh)
      unit.add(mesh)
    }
    during(from, to, (t) => {
      unit.visible = t > 0
      unit.position.z = Math.pow(1 - t, 2) * 5.5
      const opacity = smooth(clamp(t / 0.5))
      for (const m of meshes) {
        m.material.opacity = opacity
        // A shadow cannot fade, so it starts only once the unit is nearly touching the wall
        m.castShadow = t > 0.9
      }
    })
  }

  const tapes: Piece[] = []
  let unitNumber = 0
  for (const f of clad) f.openings.forEach((o, i) => {
    const s = i * 0.09
    // Corner windows are cut wider than they are, so nothing is left standing at the corner
    const x = o.glassX ?? o.x, w = o.glassW ?? o.w
    const onFloor = o.y < 0.2
    // Sill first, then sides, then head: the order that sheds water
    const strips: Piece[] = [
      { x: x - TAPE, y: o.y, w: TAPE + 0.02, h: o.h, z0: 0.031, z1: 0.038, delay: s + 0.22, grow: "y" },
      { x: x + w - 0.02, y: o.y, w: TAPE + 0.02, h: o.h, z0: 0.031, z1: 0.038, delay: s + 0.32, grow: "y" },
      { x: x - TAPE - 0.05, y: o.y + o.h - 0.02, w: w + TAPE * 2 + 0.1, h: TAPE + 0.02, z0: 0.032, z1: 0.04, delay: s + 0.5, grow: "x" },
    ]
    if (!onFloor) strips.push({ x: x - TAPE, y: o.y - TAPE, w: w + TAPE * 2, h: TAPE + 0.02, z0: 0.03, z1: 0.036, delay: s, grow: "x" })
    // Nothing runs past an outside corner
    const { a, b } = span(f, 0.03, 0.04)
    tapes.push(...onFace(f, strips.map((q) => {
      const from = Math.max(q.x, a), to = Math.min(q.x + q.w, o.glassW ? Math.min(b, x + w) : b)
      return { ...q, x: from, w: to - from }
    })))

    const F = o.kind === "garage" ? 0.075 : 0.055
    const z = o.kind === "garage" ? { z0: -0.05, z1: 0.06 } : { z0: -0.02, z1: 0.125 }
    const bar = (bx: number, by: number, bw: number, bh: number) => ({ x: bx, y: by, w: bw, h: bh, ...z })
    const frame = [bar(x, o.y, w, F), bar(x, o.y + o.h - F, w, F), bar(x, o.y + F, F, o.h - F * 2), bar(x + w - F, o.y + F, F, o.h - F * 2)]
    const inner = { x: x + F, y: o.y + F, w: w - F * 2, h: o.h - F * 2 }
    const parts: Parameters<typeof flyIn>[1] = [[frame, frameBlack]]
    if (o.kind === "garage") {
      frame.push(bar(x + w / 2 - F / 2, inner.y, F, inner.h))
      for (let row = 1; row < 4; row++) frame.push(bar(inner.x, o.y + (o.h * row) / 4 - F / 2, inner.w, F))
      parts.push([[{ ...inner, z0: -0.02, z1: 0.02 }], frosted])
    } else if (o.kind === "door") {
      const rows = 6, bh = inner.h / rows
      parts.push([[{ ...inner, z0: 0, z1: 0.05 }, ...[0, 1].map((k) => ({ x: inner.x + k * (inner.w - 0.12), y: inner.y, w: 0.12, h: inner.h, z0: 0.05, z1: 0.075 }))], doorWood])
      parts.push([Array.from({ length: rows - 1 }, (_, k) => ({ x: inner.x + 0.12, y: inner.y + bh * (k + 0.75), w: inner.w - 0.24, h: bh * 0.5, z0: 0.05, z1: 0.065 })), glass])
      frame.push({ x: inner.x + inner.w - 0.1, y: 0.7, w: 0.035, h: 1.2, z0: 0.08, z1: 0.14 })
    } else {
      for (const m of o.mullions ?? []) frame.push(bar(x + w * m, inner.y, 0.05, inner.h))
      if (o.glassW && f.side === "front") frame.push({ x: x + w, y: o.y, w: 0.18, h: o.h, z0: -0.1, z1: 0.18 })
      parts.push([[{ ...inner, z0: 0.02, z1: 0.05 }], glass])
    }
    // Sets off while the tape is still going on and lands after its own opening is sealed
    const start = 2.1 + (unitNumber++ % 5) * 0.05
    flyIn(f, parts, start, start + 0.62)
  })
  addPieces(tapes, { color: 0x1b0fa3, rough: 0.42 }, 2.0, 2.44, { distance: 0.3 })

  // ── Exterior insulation ──
  const INS0 = 0.042, INS1 = 0.115
  addPieces(all(clad, (f) => {
    const { a, b } = span(f, INS0, INS1)
    const pieces: Piece[] = []
    for (let row = 0, y = f.base; y < f.top; row++, y += 0.6)
      for (let x = a - (row % 2) * 0.6; x < b; x += 1.2) {
        const x0 = Math.max(x, a) + 0.005, x1 = Math.min(x + 1.2, b) - 0.005
        if (x1 <= x0) continue
        cut({ x: x0, y: y + 0.005, w: x1 - x0, h: 0.59 }, f.openings, 0.01).forEach((r) =>
          pieces.push({ ...r, z0: INS0, z1: INS1, delay: y * 0.1 + (0.18 * (x0 - a)) / (b - a), grow: "in", tint: (noise(row * 17 + x * 3) - 0.5) * 0.14 }))
      }
    return pieces
  }), { color: 0x9a9478, rough: 1 }, 3.0, 3.8, { distance: 0.7, overlap: 0.16 })

  // ── Rainscreen: strapping runs across the siding it carries, so it lies flat behind board and batten ──
  const STRAP1 = INS1 + 0.024
  const straps = all(clad, (f) => {
    const { a, b } = span(f, INS1, STRAP1)
    const pieces: Piece[] = []
    const push = (r: Rect, delay: number, grow: Grow) =>
      cut(r, f.openings, 0.03).forEach((q) => pieces.push({ ...q, z0: INS1, z1: STRAP1, delay, grow, tint: (noise(r.x * 5 + r.y) - 0.5) * 0.18 }))
    if (f.cladding === "batten") for (let y = f.base + 0.05; y < f.top; y += 0.5) push({ x: a, y, w: b - a, h: 0.064 }, (y - f.base) / 5, "x")
    else {
      const xs: number[] = []
      for (let x = a + 0.03; x < b - 0.2; x += 0.41) xs.push(x)
      for (const x of [...xs, b - 0.08]) push({ x, y: f.base + 0.03, w: 0.064, h: f.top - f.base - 0.03 }, (x - a) / (b - a), "y")
    }
    return pieces
  })
  addPieces(straps, { color: 0xdcb67f, rough: 0.8 }, 4.0, 4.42, { overlap: 0.3 })

  const spots = straps.flatMap((s) => {
    const upright = s.h > s.w
    const n = Math.max(1, Math.round((upright ? s.h : s.w) / 0.5))
    return Array.from({ length: n }, (_, i) => {
      const k = (i + 0.5) / n
      return { at: s.at!, x: s.x + s.w * (upright ? 0.5 : k), y: s.y + s.h * (upright ? k : 0.5), delay: clamp(0.7 * s.delay + 0.3 * k) }
    })
  }).filter((s) => {
    const p = new THREE.Vector3(s.x, s.y, 0).applyMatrix4(s.at)
    const f = clad.find((g) => faceMatrix.get(g) === s.at)!
    return !f.roof || p.y < slopeAt(f, s.x) - 0.02
  })
  const screwLook = std({ color: 0xdfe3ea, rough: 0.28, metal: 0.95 })
  const screws = new THREE.InstancedMesh(mergeGeometries([
    new THREE.CylinderGeometry(0.018, 0.018, 0.012, 10).rotateX(Math.PI / 2),
    new THREE.CylinderGeometry(0.006, 0.006, 0.2, 6).rotateX(Math.PI / 2).translate(0, 0, -0.1),
  ]), screwLook, spots.length)
  screws.frustumCulled = false
  house.add(screws)
  const driven = new Float32Array(spots.length).fill(-1)
  during(4.38, 4.86, (p) => {
    spots.forEach((s, i) => {
      const t = clamp((p - s.delay * 0.78) / 0.22)
      if (t === driven[i]) return
      driven[i] = t
      dummy.rotation.set(0, 0, (1 - t) * 14)
      dummy.scale.setScalar(t > 0 ? 1 : 0)
      dummy.position.set(s.x, s.y, STRAP1 + 0.004 + (1 - ease(t)) * 0.32)
      dummy.updateMatrix()
      screws.setMatrixAt(i, dummy.matrix.premultiply(s.at))
    })
    screws.instanceMatrix.needsUpdate = true
    screws.visible = p > 0
  })
  // Covered by the siding from here on
  updates.push((p) => { screws.visible = p > 4.38 && p < 7.9 })

  // ── Siding ──
  const FACE = STRAP1 + 0.018
  const lap = clad.filter((f) => f.cladding === "lap")
  const batten = clad.filter((f) => f.cladding === "batten")
  const lux = clad.filter((f) => f.cladding === "lux")
  /** Boards at outside corners and around openings. They go in before the siding that meets them. */
  const trims = (faces: Face[], t: number, proud: number) => all(faces, (f) => {
    const z = { z0: STRAP1 - 0.02, z1: FACE + proud, grow: "in" as const }
    const { a, b } = span(f, STRAP1 - 0.02, FACE + proud)
    const pieces: Piece[] = []
    const ends = [...(f.startCorner ? [a] : []), ...(f.endCorner ? [b - t] : [])]
    for (const x of ends) cut({ x, y: f.base + 0.02, w: t, h: f.top - f.base }, f.openings).forEach((r) => pieces.push({ ...r, ...z, delay: 0, grow: "y" }))
    if (f.cladding === "lap") {
      // Boards also end on a trim at the back of the house and where they meet a wall in an inside corner
      const hidden = FACE + 0.1
      const board = (x: number, w: number) => pieces.push({ x, y: f.base + 0.02, w, h: f.top - f.base, ...z, delay: 0, grow: "y" })
      const toBack = { start: f.side === "left", end: f.side === "right" && f.length > 1 }
      if (!f.startCorner) board(0, toBack.start ? t : hidden)
      if (!f.endCorner) board(f.length - (toBack.end ? t : hidden), toBack.end ? t : hidden)
      if (f.name === "garage side") {
        board(5.5 - hidden, hidden)
        board(8, t)
      }
    }
    // Trim around openings reaches back to the wall, so no layer shows beside the frame
    z.z0 = 0.03
    f.openings.forEach((o, i) => {
      const x = o.glassX ?? o.x, w = o.glassW ?? o.w
      const open = { start: x > a + 0.02, end: !o.glassW || f.side !== "front" }
      const delay = 0.2 + i * 0.15
      const left = open.start && !(o.glassW && f.side !== "front") ? t : 0, right = open.end ? t : 0
      if (left) pieces.push({ x: x - t, y: o.y, w: t, h: o.h, ...z, delay })
      if (right) pieces.push({ x: x + w, y: o.y, w: t, h: o.h, ...z, delay })
      // At a corner window the head and sill boards run on to the corner itself
      const from = o.glassW && f.startCorner ? a : x - left, to = o.glassW && f.endCorner ? b : x + w + right
      pieces.push({ x: from, y: o.y + o.h, w: to - from, h: t, ...z, delay })
      if (o.y > 0.2) pieces.push({ x: from, y: o.y - t, w: to - from, h: t, ...z, delay })
    })
    return pieces
  })

  const woodTexture = makeWoodTexture()
  const WHITE: Look = { color: 0xe2e2df, rough: 0.66 }
  const EXPOSURE = 0.178
  // Fibre cement boards: pressed cedar grain, and the shadow each board drops on the one below
  const lapBoard = makeBoard({ tall: 128, hidden: 0.124, shadow: 0.17, streaks: 260, strength: 0.05 })
  const LAP: Look = { ...WHITE, color: 0xe6e5e1, map: lapBoard.color, relief: lapBoard.relief, depth: 0.9, repeat: [2.4, EXPOSURE + 0.025] }
  addPieces(trims(lap, 0.1, 0.03), WHITE, 5.0, 5.22, { distance: 0.4, overlap: 0.5 })
  addPieces(all(lap, (f) => {
    const { a, b } = span(f, STRAP1, FACE)
    const pieces: Piece[] = []
    for (let row = 0, y = f.base + 0.04; y < f.top; row++, y += EXPOSURE) {
      const joint = a + (b - a) * (0.3 + 0.4 * noise(row + f.length))
      const boards = b - a > 2 ? [[a, joint - 0.002], [joint + 0.002, b]] : [[a, b]]
      for (const [x0, x1] of boards)
        cut({ x: x0, y, w: x1 - x0, h: EXPOSURE + 0.025 }, f.openings, 0.09).forEach((r) =>
          pieces.push({ ...r, z0: STRAP1 + 0.004, z1: FACE + 0.012, tilt: -0.12, delay: clamp(y / 7), grow: "x", tint: (noise(row * 3 + x0) - 0.5) * 0.06 }))
    }
    return pieces
  }), LAP, 5.1, 5.85, { overlap: 0.14 })

  const panel = makeBoard({ tall: 1024, wide: 512, upright: true, streaks: 420, strength: 0.05 })
  const BLACK: Look = { color: 0x1f2125, rough: 0.62, map: panel.color, relief: panel.relief, depth: 0.7, repeat: [1.2, 2.4] }
  addPieces(trims(batten, 0.045, 0.026), BLACK, 6.0, 6.2, { distance: 0.4, overlap: 0.5 })
  addPieces(all(batten, (f) => {
    const { a, b } = span(f, STRAP1, FACE)
    const n = Math.max(1, Math.round((b - a) / 1.2)), w = (b - a) / n
    return Array.from({ length: n }, (_, i) =>
      cut({ x: a + i * w + 0.002, y: f.base + 0.02, w: w - 0.004, h: f.top - f.base }, f.openings, 0.01).map((r): Piece =>
        ({ ...r, z0: STRAP1, z1: FACE, delay: (0.8 * i) / n + (f.base > 1 ? 0.15 : 0), grow: "in" }))).flat()
  }), BLACK, 6.0, 6.4, { distance: 0.9, overlap: 0.35 })
  addPieces(all(batten, (f) => {
    const { a, b } = span(f, FACE, FACE + 0.032)
    // Uneven spacing in a repeating rhythm, as on the house
    const rhythm = [0.36, 0.2, 0.3, 0.14], lines = [0]
    for (let i = 0; lines[lines.length - 1] < b - a; i++) lines.push(lines[lines.length - 1] + rhythm[i % 4])
    const fit = (b - a - 0.05) / lines[lines.length - 1], n = lines.length - 1
    return lines.map((line, i) =>
      cut({ x: a + line * fit, y: f.base + 0.02, w: 0.05, h: f.top - f.base }, f.openings, 0.02).map((r): Piece =>
        ({ ...r, z0: FACE, z1: FACE + 0.032, delay: i / (n + 1), grow: "y" }))).flat()
  }), { ...BLACK, color: 0x2a2c31 }, 6.32, 6.85, { overlap: 0.25 })

  const LUX: Look = { color: 0x65371c, rough: 0.6, map: woodTexture }
  // Woodgrain planks with a shadow groove along both edges
  const plank = makeBoard({ tall: 128, streaks: 420, strength: 0.3, groove: 0.075, knots: 5, warm: true })
  const PLANK: Look = { color: 0x7d5436, rough: 0.58, map: plank.color, relief: plank.relief, depth: 0.7, repeat: [2.1, 0.143] }
  addPieces(trims(lux, 0.05, 0.022), { color: 0x2a1a14, rough: 0.55 }, 7.0, 7.2, { distance: 0.4, overlap: 0.5 })
  addPieces(all(lux, (f) => {
    const { a, b } = span(f, STRAP1, FACE)
    const pieces: Piece[] = []
    for (let row = 0, y = f.base + 0.03; y < f.top; row++, y += 0.15)
      cut({ x: a, y, w: b - a, h: 0.143 }, f.openings, 0.04).forEach((r) =>
        pieces.push({ ...r, z0: STRAP1, z1: FACE, delay: clamp(y / 5.2), grow: "x", tint: (noise(row * 7 + f.length) - 0.5) * 0.42 }))
    return pieces
  }), PLANK, 7.08, 7.85, { overlap: 0.16 })
  // Dark backing, so the grooves between boards read as shadow lines
  addPieces(all(lux, (f) => {
    const { a, b } = span(f, STRAP1 - 0.004, STRAP1 + 0.002)
    return cut({ x: a, y: f.base + 0.02, w: b - a, h: f.top - f.base }, f.openings, 0.01).map((r): Piece => ({ ...r, z0: STRAP1 - 0.004, z1: STRAP1 + 0.002, delay: 0, grow: "y" }))
  }), { color: 0x24140e, rough: 0.9 }, 7.05, 7.8, { overlap: 1 })

  // ── Stone post: grey paper, wire mesh, then mortar with the stone set into it as it rises ──
  const around = { y0: 0, y1: POST.h, faces: POST_FACES }
  rollOut({ ...around, from: 8.16, to: 8.38 }, { map: paperTexture, roughness: 0.8 }, 0x7b7f85, 0.006, 0.07)
  rollOut({ ...around, from: 8.36, to: 8.54 }, { map: meshTexture, alphaTest: 0.4, roughness: 0.4, metalness: 0.7 }, 0x8d9299, 0.016, 0.05)
  const BED = 0.03
  const [rock, rockRelief] = landscape?.stone ?? [null, null]
  const mortar = new THREE.Mesh(new THREE.BoxGeometry(POST.w + BED * 2, POST.h, POST.w + BED * 2).translate(0, POST.h / 2, 0), std({ color: 0x5f584e, rough: 1 }))
  mortar.position.set(POST.x + POST.w / 2, 0.005, (POST.z0 + POST.z1) / 2)
  mortar.castShadow = mortar.receiveShadow = true
  house.add(mortar)
  const stone = new THREE.Mesh(makeStones(POST_FACES.map((f) => ({ f, matrix: faceMatrix.get(f)!, span: span(f, BED, BED + 0.05) })), BED, rock ? 1 : 0.55), new THREE.MeshStandardMaterial({ vertexColors: true, map: rock, bumpMap: rockRelief, bumpScale: 2, roughness: 0.95, envMapIntensity: 0.7 }))
  stone.castShadow = stone.receiveShadow = true
  stone.frustumCulled = false
  house.add(stone)
  const { rest, centre, away, order } = stone.geometry.userData as StoneData
  during(8.5, 8.92, (p) => {
    mortar.visible = stone.visible = p > 0
    // The bed is laid just ahead of the stones that go into it
    mortar.scale.y = Math.max(0.001, clamp(p * 1.12 + 0.03))
    const position = stone.geometry.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < position.count; i++) {
      const t = ease(clamp((p - order[i] * 0.82) / 0.18))
      const size = t > 0 ? 1 : 0
      const k = i * 3, out = (1 - t) * 0.7
      position.setXYZ(i, centre[k] + (rest[k] - centre[k]) * size + away[k] * out, centre[k + 1] + (rest[k + 1] - centre[k + 1]) * size, centre[k + 2] + (rest[k + 2] - centre[k + 2]) * size + away[k + 2] * out)
    }
    position.needsUpdate = true
  })

  // ── Soffit: lifted into place from below, wood look on the main and porch roofs, black metal on the rest ──
  const wood: Piece[] = [], vented: Piece[] = []
  for (const r of roofs) for (const [k, q] of r.soffit.entries()) {
    const at = roofMatrix.get(r)
    const x0 = along(r, q.x0), x1 = along(r, q.x1)
    const wide = x1 - x0 > q.z1 - q.z0
    const isWood = r.look === "wood"
    const size = isWood ? 0.13 : 0.19, gap = 0.008
    const base = { at, y: -0.024, h: 0.022, grow: "in" as const, from: [0, -1.1, 0.5] as [number, number, number] }
    // Wood runs along the eave, vented metal runs from the wall out to the fascia
    if (isWood === wide) {
      const n = Math.ceil((q.z1 - q.z0) / size)
      for (let i = 0; i < n; i++) {
        const z0 = q.z0 + i * size
        ;(isWood ? wood : vented).push({ ...base, x: x0, w: x1 - x0, z0, z1: Math.min(z0 + size - gap, q.z1), delay: k * 0.08 + (0.8 * i) / n, tint: (noise(i * 5 + x0) - 0.5) * 0.3 })
      }
    } else {
      const n = Math.ceil((x1 - x0) / size)
      for (let i = 0; i < n; i++) {
        const x = x0 + i * size
        ;(isWood ? wood : vented).push({ ...base, x, w: Math.min(size - gap, x1 - x), z0: q.z0, z1: q.z1, delay: k * 0.08 + (0.8 * i) / n, tint: (noise(i * 5 + x0) - 0.5) * (isWood ? 0.3 : 0.12) })
      }
    }
  }
  addPieces(wood, { ...LUX, color: 0x8f5129 }, 9.0, 9.46, { overlap: 0.3 })
  addPieces(vented, { color: 0x26282d, rough: 0.5, metal: 0.4 }, 9.14, 9.58, { overlap: 0.3 })

  // ── Fascia: boards run around each roof edge from the back corner, end to end, and a second narrower layer follows over the top edge ──
  const T = 0.04
  roofs.forEach((r, k) => {
    const at = roofMatrix.get(r)
    const has = (side: string) => r.fascia.some((e) => e.side === side)
    const layers = [{ y: -0.06, h: 0.36, out: 0, thick: T, length: 3.6, tint: 0 }, { y: 0.16, h: 0.16, out: T, thick: 0.035, length: 4.3, tint: 0.18 }]
    layers.forEach(({ y, h, out, thick, length, tint }, level) => {
      const boards: Piece[] = []
      for (const side of ["left", "front", "right"] as const) for (const e of r.fascia.filter((q) => q.side === side)) {
        const across = side === "front"
        const a = across ? along(r, e.from) - (has("left") ? T + out : 0) : e.from
        const b = across ? along(r, e.to) + (has("right") ? T + out : 0) : e.to
        const n = Math.max(1, Math.round((b - a) / length)), size = (b - a) / n, edge = along(r, e.at)
        for (let i = 0; i < n; i++) {
          // The right side is boarded from the front corner towards the back
          const from = side === "right" ? b - (i + 1) * size : a + i * size
          const board = { at, y, h, tint: tint + (noise(boards.length * 3 + k + level * 9) - 0.5) * 0.12, delay: boards.length }
          boards.push(across
            ? { ...board, x: from, w: size - 0.003, z0: e.at + out, z1: e.at + out + thick, grow: "x", from: [0, 0, 0.3] }
            : { ...board, x: side === "left" ? edge - out - thick : edge + out, w: thick, z0: from, z1: from + size - 0.003, grow: side === "left" ? "front" : "back", from: [side === "left" ? -0.3 : 0.3, 0, 0] })
        }
      }
      const n = boards.length
      for (const b of boards) b.delay /= Math.max(1, n - 1)
      const start = 9.28 + k * 0.03 + level * 0.2
      addPieces(boards, { color: 0x3a3c41, rough: 0.8 }, start, start + 0.42, { overlap: Math.min(1, 1.8 / n) })
    })
  })

  // ── Gutters and downspouts: each gutter runs out in one piece from the street, then the water's way down is added ──
  // Deep black, so they stand out from the charcoal fascia they hang on
  const metal = { color: 0x030304, rough: 0.38 }
  const black = Object.assign(std(metal), { side: THREE.DoubleSide })
  const white = Object.assign(std(WHITE), { side: THREE.DoubleSide })
  const profile = new THREE.Shape(([[0, 0.14], [0, 0], [0.1, 0], [0.125, 0.05], [0.15, 0.08], [0.15, 0.14], [0.135, 0.14], [0.142, 0.13], [0.142, 0.084], [0.117, 0.054], [0.094, 0.008], [0.008, 0.008], [0.008, 0.14]] as const).map(([x, y]) => new THREE.Vector2(x, y)))
  const trough = new THREE.ExtrudeGeometry(profile, { depth: 1, bevelEnabled: false }).translate(0, 0, -1)
  const endCap = new THREE.ExtrudeGeometry(
    new THREE.Shape(([[0, 0.14], [0, 0], [0.1, 0], [0.125, 0.05], [0.15, 0.08], [0.15, 0.14]] as const).map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.006, bevelEnabled: false })
  /** A gutter along the low edge of a roof. `dir` is the side it hangs on. */
  function addGutter(x: number, y: number, z0: number, z1: number, dir: 1 | -1, from: number, to: number) {
    const parts = [trough, endCap, endCap].map((g) => new THREE.Mesh(g, black))
    const group = new THREE.Group().add(...parts)
    group.position.set(x, y, z1)
    group.scale.x = dir
    for (const m of parts) m.castShadow = m.receiveShadow = true
    house.add(group)
    during(from, to, (t) => {
      group.visible = t > 0
      const run = Math.max(0.01, smooth(t) * (z1 - z0))
      parts[0].scale.z = run
      parts[2].position.z = -run
    })
    const n = Math.floor((z1 - z0) / 0.6)
    addPieces(Array.from({ length: n }, (_, i) => ({
      x: dir > 0 ? x : x - 0.145, y: y + 0.118, w: 0.145, h: 0.012, z0: z1 - 0.3 - i * 0.6, z1: z1 - 0.27 - i * 0.6, delay: i / n, grow: "x" as const, from: [0, 0.25, 0] as [number, number, number],
    })), metal, from + (to - from) * 0.3, to + 0.04, { overlap: 0.2 })
  }
  /** A pipe with rounded elbows through these points, growing the way the water runs. */
  function addPipe(points: [number, number, number][], material: THREE.Material, from: number, to: number) {
    const at = points.map((p) => new THREE.Vector3(...p))
    const curve = new THREE.CurvePath<THREE.Vector3>()
    let start = at[0]
    for (let i = 1; i < at.length - 1; i++) {
      const bend = Math.min(0.09, at[i].distanceTo(at[i - 1]) * 0.45, at[i].distanceTo(at[i + 1]) * 0.45)
      const into = at[i].clone().add(at[i - 1].clone().sub(at[i]).setLength(bend))
      const out = at[i].clone().add(at[i + 1].clone().sub(at[i]).setLength(bend))
      curve.add(new THREE.LineCurve3(start, into))
      curve.add(new THREE.QuadraticBezierCurve3(into, at[i], out))
      start = out
    }
    curve.add(new THREE.LineCurve3(start, at[at.length - 1]))
    const rings = Math.ceil(curve.getLength() / 0.025), around = 12
    const pipe = new THREE.Mesh(new THREE.TubeGeometry(curve, rings, 0.042, around), material)
    pipe.castShadow = pipe.receiveShadow = true
    house.add(pipe)
    during(from, to, (t) => {
      pipe.visible = t > 0
      pipe.geometry.setDrawRange(0, Math.ceil(smooth(t) * rings) * around * 6)
    })
  }
  const lowEdge = (r: Roof, x: number) => r.y + r.slope * (x - r.x0)
  const eave = lowEdge(ROOFS.garage, 11)
  const OFF = FACE + 0.06
  addGutter(11.085, eave + 0.02, -5.8, 6.7, 1, 10.14, 10.86)
  addGutter(-3.085, 5.97, -5.8, 4.7, -1, 10.29, 11.01)
  addGutter(-7.885, 2.77, -5.8, 4, -1, 10.37, 11.05)
  // Front corner by the garage: black elbow under the soffit, white pipe on the white wall
  addPipe([[11.16, eave + 0.03, 5.62], [11.16, eave - 0.16, 5.62], [10.2 + OFF, eave - 0.36, 5.62]], black, 10.78, 11.01)
  addPipe([[10.2 + OFF + 0.05, eave - 0.35, 5.62], [10.2 + OFF, eave - 0.36, 5.62], [10.2 + OFF, 0.24, 5.62], [10.2 + OFF + 0.2, 0.1, 5.62]], white, 10.99, 11.47)
  addPipe([[11.16, eave + 0.03, -5.2], [11.16, eave - 0.16, -5.2], [10.2 + OFF, eave - 0.36, -5.2], [10.2 + OFF, 0.24, -5.2], [10.2 + OFF + 0.2, 0.1, -5.2]], white, 10.9, 11.47)
  // Upper floor, between the two narrow windows, onto the garage roof
  const upperSoffit = lowEdge(ROOFS.upper, 9.4), garageRoof = lowEdge(ROOFS.garage, 8.8) + 0.36
  addPipe([[9.3, upperSoffit, -1.8], [9.3, upperSoffit - 0.12, -1.8], [8.8 + OFF, upperSoffit - 0.32, -1.8], [8.8 + OFF, garageRoof + 0.16, -1.8], [8.8 + OFF + 0.2, garageRoof + 0.04, -1.8]], white, 10.97, 11.43)
  // Black pipe on the corner of the small garage, under the porch roof
  addPipe([[0.8, 2.98, 4.2 + OFF + 0.12], [0.8, 2.84, 4.2 + OFF + 0.12], [0.8, 2.7, 4.2 + OFF], [0.8, 0.22, 4.2 + OFF], [0.8, 0.1, 4.2 + OFF + 0.16]], black, 11.05, 11.52)
  addPipe([[-7.96, 2.8, 2.6], [-7.96, 2.62, 2.6], [-7 - OFF, 2.42, 2.6], [-7 - OFF, 0.24, 2.6], [-7 - OFF - 0.2, 0.1, 2.6]], white, 11.05, 11.52)
  addPieces([0.7, 2.1].map((y, i) => ({ x: 10.2 + FACE - 0.01, y, w: 0.115, h: 0.035, z0: 5.565, z1: 5.675, delay: i, grow: "in" as const, from: [0.5, 0, 0] as [number, number, number] })), WHITE, 11.43, 11.66, { overlap: 0.6 })

  // Rain chain in front of the stone post, let down link by link
  const LINK = 0.075, links = Math.floor(2.8 / LINK)
  const chain = new THREE.InstancedMesh(new THREE.TorusGeometry(0.032, 0.008, 6, 14).scale(0.8, 1.5, 1), black, links)
  chain.castShadow = true
  chain.frustumCulled = false
  for (let i = 0; i < links; i++) {
    dummy.scale.setScalar(1)
    dummy.position.set(-4.12, 2.94 - i * LINK, 5.62)
    dummy.rotation.set(0, i % 2 ? Math.PI / 2 : 0, 0)
    dummy.updateMatrix()
    chain.setMatrixAt(i, dummy.matrix)
  }
  house.add(chain)
  during(11.24, 11.91, (t) => {
    chain.visible = t > 0
    chain.count = Math.ceil(smooth(t) * links)
  })

  // ── Dusk: daylight drops and the house lights itself ──
  const spotTexture = makeSpotTexture()
  const lamp = new THREE.MeshBasicMaterial({ color: 0xfff0d2, transparent: true, opacity: 0 })
  const wash = new THREE.MeshBasicMaterial({ map: spotTexture, color: 0xffc98a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
  const lit = new THREE.Group()
  house.add(lit)
  const lampAt = (roof: Roof, x: number, z: number) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.01, 16), lamp)
    m.position.set(x, roof.y + roof.slope * (x - roof.x0) - 0.032, z)
    m.rotation.z = Math.atan(roof.slope)
    lit.add(m)
    return m.position.y
  }
  /** A lamp in the soffit and the pool of light it throws on the wall behind it. */
  const washWall = (roof: Roof, x: number, wallZ: number, reach: number, width = 1.7) => {
    const top = lampAt(roof, x, wallZ + 0.5)
    const m = new THREE.Mesh(new THREE.PlaneGeometry(width, reach), wash)
    m.position.set(x, top - reach / 2, wallZ + FACE + 0.05)
    lit.add(m)
  }
  lampAt(ROOFS.main, -0.8, 4.1)
  lampAt(ROOFS.main, 3.9, 4.1)
  washWall(ROOFS.garage, 4.45, 5, 1.9)
  washWall(ROOFS.garage, 8.2, 5.8, 1.2)
  washWall(ROOFS.upper, 5.2, 1.8, 1.9)
  washWall(ROOFS.porch, 1.7, 4.2, 0.9, 1.3)
  washWall(ROOFS.porch, 0, 3.4, 2.4, 1.2)
  washWall(ROOFS.porch, -1.75, 2.4, 1.4, 1.5)
  lampAt(ROOFS.porch, -3.2, 3.9)
  lampAt(ROOFS.main, 1.6, 4.1)
  during(12.05, 12.5, (t) => {
    const s = smooth(t)
    for (const g of glows) g.material.emissiveIntensity = s * 1.15 * g.strength
    lamp.opacity = s
    wash.opacity = s * 0.8
    lit.visible = t > 0
    sun.intensity = 2.9 - s * 2.0
    sun.color.set(0xfff1de).lerp(new THREE.Color(0xa9baf0), s)
    fill.intensity = 0.9 - s * 0.45
    scene.environmentIntensity = 0.45 - s * 0.17
    lake.setDusk(s)
    land?.setDusk(s)
  })

  // ── Camera: one unbroken path past every step, arcing around the house and never stopping dead or changing speed suddenly ──
  const shots: { at: number; from: number[]; look: number[]; whole?: boolean }[] = [
    { at: INTRO_START, from: [18.6, 7.2, 35.5], look: [0.7, 2.9, 0], whole: true },
    { at: 1.3, from: [16.8, 6.2, 30.2], look: [0.7, 2.9, 0], whole: true },
    { at: 2.5, from: [12.9, 5.8, 21.8], look: [2.4, 3.5, 1.5] },
    { at: 3.5, from: [15.8, 5.8, 22.8], look: [2.8, 3.2, 1.4] },
    { at: 4.5, from: [14.4, 5.2, 18.4], look: [4.8, 3.1, 2.6] },
    { at: 5.5, from: [16.8, 5.0, 21.4], look: [4.0, 3.4, 1.4] },
    { at: 6.5, from: [9.6, 4.6, 21.8], look: [1.0, 4.6, 2.0] },
    { at: 7.5, from: [6.0, 3.0, 20.0], look: [1.4, 2.9, 3.5] },
    { at: 8.5, from: [-1.2, 2.3, 13.0], look: [-4.5, 3.3, 5] },
    { at: 9.5, from: [4.8, 1.3, 23.5], look: [1.4, 4.1, 2.5] },
    { at: 10.7, from: [14.8, 4.0, 12.2], look: [8.7, 4.3, 4.8] },
    { at: 11.7, from: [14.2, 2.3, 13.0], look: [8.4, 3.9, 5.0] },
    { at: 12.5, from: [13.2, 4.0, 30.8], look: [0.7, 3.0, 0], whole: true },
  ]
  // One main view of the house. Each step leans from it towards its own spot by a share, so the camera never swings around
  const MAIN = { from: [15.6, 5.6, 28.0], look: [1.9, 3.1, 0.9] }, LEAN = 0.42
  // A tall screen shows only part of the house, so there the camera also turns towards the work
  const TURN = window.innerWidth < window.innerHeight ? 0.9 : LEAN
  const lean = (to: number[], home: number[], share: number) => home.map((v, i) => v + (to[i] - v) * share)
  const track = makeTrack(shots.map((shot) => {
    const s = shot.whole ? shot : { ...shot, from: lean(shot.from, MAIN.from, LEAN), look: lean(shot.look, MAIN.look, TURN) }
    const dx = s.from[0] - s.look[0], dz = s.from[2] - s.look[2]
    return { at: s.at, values: [...s.look, Math.atan2(dx, dz), Math.log(Math.hypot(dx, dz)), s.from[1] - s.look[1], s.whole ? 1 : 0] }
  }))
  const target = new THREE.Vector3()
  let reach = 1
  /** Phones step further back when the whole house should fit. */
  let wholeHouse = 1
  /** The lens for this screen, and the one that shows exactly what the opening picture shows. */
  const lens = new THREE.Matrix4(), firstLens = new THREE.Matrix4()
  let firstReach = 1
  /** Where the camera is on its path, and how fast it is moving along it. */
  let view = INTRO_START, pace = 0

  /** Follows the scroll with some weight: eases in, eases out, and has a top speed. */
  function follow(to: number, seconds: number) {
    const WEIGHT = 0.5, TOP_SPEED = 2.4
    const gap = clamp(view - to, -TOP_SPEED * WEIGHT, TOP_SPEED * WEIGHT)
    const goal = view - gap
    const omega = 2 / WEIGHT, decay = Math.exp(-omega * seconds)
    const push = (pace + omega * gap) * seconds
    pace = (pace - omega * push) * decay
    view = goal + (gap + push) * decay
    if (Math.abs(to - view) < 0.0005 && Math.abs(pace) < 0.002) {
      view = to
      pace = 0
    }
  }
  function placeCamera() {
    const [x, y, z, angle, away, height, whole] = track(view)
    // Starts in the same spot as the opening picture and turns into the view for this screen while the frame goes up
    const own = smooth(clamp((view - INTRO_START) / (SCROLL_START - INTRO_START)))
    const scale = THREE.MathUtils.lerp(firstReach, reach * THREE.MathUtils.lerp(1, wholeHouse, whole), own)
    camera.projectionMatrix.elements.forEach((_, i, all) => { all[i] = THREE.MathUtils.lerp(firstLens.elements[i], lens.elements[i], own) })
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    const distance = Math.exp(away) * scale
    target.set(x, y, z)
    camera.position.set(x + Math.sin(angle) * distance, Math.max(0.6, y + height * scale), z + Math.cos(angle) * distance)
    camera.lookAt(target)
  }

  // Sharpness: phones are held close, so they need more pixels per point than large screens
  const [SHARPEST, SOFTEST] = window.innerWidth > 1000 ? [Math.min(window.devicePixelRatio, 1.6), 1] : [Math.min(window.devicePixelRatio, 3), Math.min(window.devicePixelRatio, 1.75)]
  let sharpness = SHARPEST, frames = 0, time = 0, paceBefore = 0, settled = false, still = 0
  /** A device that is too slow gets less while things move. If even the lowest step does not speed it up, something else sets the pace, such as a phone saving battery, and the sharpness comes back for good. */
  function keepUp(seconds: number) {
    if (settled) return
    frames++
    time += seconds
    if (frames < 30) return
    const average = time / frames
    frames = time = 0
    if (average <= 0.024) return
    if (sharpness > SOFTEST) {
      paceBefore ||= average
      sharpness = Math.max(SOFTEST, sharpness * 0.8)
    } else if (paceBefore) {
      settled = true
      if (average > paceBefore * 0.85) sharpness = SHARPEST
    }
  }

  const render = (progress: number, seconds?: number) => {
    if (seconds !== undefined) keepUp(seconds)
    window.clearTimeout(still)
    if (renderer.getPixelRatio() !== sharpness) renderer.setPixelRatio(sharpness)
    const p = clamp(progress, INTRO_START, END)
    updates.forEach((update) => update(p))
    if (seconds === undefined) {
      view = p
      pace = 0
    } else follow(p, seconds)
    placeCamera()
    renderer.render(scene, camera)
    // Nothing moves any more: a slower device then gets the picture in full sharpness after all
    if (view === p && sharpness < SHARPEST) still = window.setTimeout(() => {
      renderer.setPixelRatio(SHARPEST)
      renderer.render(scene, camera)
    }, 140)
    return view !== p
  }
  const prepare = async () => {
    await renderer.compileAsync(scene, camera)
    // Draw every layer once while the canvas is still hidden, so nothing stutters the first time it appears
    for (const p of [1.4, 1.75, 2.5, 4.7, 7.5, 8.3, 8.45, 8.7, END, INTRO_START]) {
      await new Promise((resolve) => setTimeout(resolve))
      if (gone) return
      render(p)
    }
  }
  let gone = false

  return {
    render,
    prepare,
    resize(width, height) {
      renderer.setPixelRatio(sharpness)
      renderer.setSize(width, height, false)
      const wide = width >= height
      const reachFor = (aspect: number) => (wide ? Math.max(1.06, 1.8 / aspect) : Math.min(1.9, 0.86 / aspect))
      // The text sits along the bottom, so the house moves up and stays clear of it
      const lift = wide ? 0.09 : 0.17
      wholeHouse = wide ? 1 : 1.3
      // The part of the opening picture that this screen shows, cropped the way the page crops it
      const { aspect, middle } = FIRST_PICTURE[wide ? "wide" : "tall"]
      const w = Math.max(width, height * aspect), h = w / aspect
      firstReach = reachFor(aspect) * wholeHouse
      camera.aspect = aspect
      camera.setViewOffset(w, h, (w - width) / 2, (h - height) * middle + h * lift, width, height)
      camera.updateProjectionMatrix()
      firstLens.copy(camera.projectionMatrix)
      camera.aspect = width / height
      reach = reachFor(camera.aspect)
      camera.setViewOffset(width, height, 0, height * lift, width, height)
      camera.updateProjectionMatrix()
      lens.copy(camera.projectionMatrix)
    },
    dispose() {
      gone = true
      window.clearTimeout(still)
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return
        o.geometry.dispose()
        ;(Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
          if ("map" in m && m.map instanceof THREE.Texture) m.map.dispose()
          m.dispose()
        })
        if (o instanceof THREE.InstancedMesh) o.dispose()
      })
      for (const t of [wrapTexture, paperTexture, meshTexture, woodTexture, lapBoard.color, lapBoard.relief, panel.color, panel.relief, plank.color, plank.relief, glowTexture, spotTexture]) t.dispose()
      environment.dispose()
      photo?.dispose()
      land?.dispose()
      pmrem.dispose()
      renderer.dispose()
    },
  }
}

/** A smooth curve through a set of values over time that never swings past them. */
function makeTrack(keys: { at: number; values: number[] }[]) {
  const n = keys.length
  const slope = (i: number, k: number) => (keys[i + 1].values[k] - keys[i].values[k]) / (keys[i + 1].at - keys[i].at)
  const tangents = keys.map((key, i) => key.values.map((_, k) => {
    if (i === 0 || i === n - 1) return 0
    const a = slope(i - 1, k), b = slope(i, k)
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  }))
  return (at: number) => {
    let i = 0
    while (i < n - 2 && at > keys[i + 1].at) i++
    const span = keys[i + 1].at - keys[i].at
    const t = clamp((at - keys[i].at) / span), t2 = t * t, t3 = t2 * t
    return keys[i].values.map((v, k) =>
      (2 * t3 - 3 * t2 + 1) * v + (t3 - 2 * t2 + t) * span * tangents[i][k] + (3 * t2 - 2 * t3) * keys[i + 1].values[k] + (t3 - t2) * span * tangents[i + 1][k])
  }
}

/**
 * Colour and relief of one board. Grain runs along it (or up it, when `upright`).
 * `hidden` is the share at the top covered by the next board, `shadow` the share below that in its shade.
 */
function makeBoard({ tall, wide = 1024, hidden = 0, shadow = 0, streaks, strength, groove = 0, knots = 0, upright = false, warm = false }: {
  tall: number; wide?: number; hidden?: number; shadow?: number; streaks: number; strength: number; groove?: number; knots?: number; upright?: boolean; warm?: boolean
}) {
  const sheets = ["#ffffff", "#808080"].map((base) => {
    const c = document.createElement("canvas")
    c.width = wide
    c.height = tall
    const g = c.getContext("2d")!
    g.fillStyle = base
    g.fillRect(0, 0, wide, tall)
    return { c, g }
  })
  const [color, relief] = sheets.map((s) => s.g)
  const length = upright ? tall : wide, across = upright ? wide : tall
  const line = (g: CanvasRenderingContext2D, along: number, at: number, run: number, thick: number, bend: number) => {
    // Drawn twice so the grain meets itself where the picture repeats
    for (const shift of [0, -length]) {
      g.beginPath()
      for (let k = 0; k <= 8; k++) {
        const q = along + shift + (run * k) / 8, w = at + Math.sin((k / 8) * Math.PI) * bend
        if (upright) g.lineTo(w, q)
        else g.lineTo(q, w)
      }
      g.lineWidth = thick
      g.stroke()
    }
  }
  for (let i = 0; i < streaks; i++) {
    const along = noise(i * 3 + tall) * length, at = noise(i * 7 + streaks) * across, run = length * (0.12 + noise(i * 5) * 0.55), thick = 0.5 + noise(i * 11) * 1.8, bend = (noise(i * 13) - 0.5) * 7
    const dark = noise(i * 17) > 0.34
    color.strokeStyle = dark ? (warm ? `rgba(38,24,14,${strength * noise(i * 19)})` : `rgba(30,32,36,${strength * noise(i * 19)})`) : `rgba(255,${warm ? 214 : 255},${warm ? 170 : 255},${strength * 0.9 * noise(i * 19)})`
    relief.strokeStyle = dark ? `rgba(0,0,0,${0.12 + 0.3 * noise(i * 19)})` : `rgba(255,255,255,${0.1 + 0.2 * noise(i * 19)})`
    line(color, along, at, run, thick, bend)
    line(relief, along, at, run, thick, bend)
  }
  for (let i = 0; i < knots; i++) {
    const x = noise(i * 31 + 3) * wide, y = across * (0.25 + noise(i * 37) * 0.5)
    for (let ring = 6; ring > 0; ring--) {
      color.strokeStyle = `rgba(40,14,4,${0.1 + (6 - ring) * 0.05})`
      color.lineWidth = 2
      color.beginPath()
      color.ellipse(x, y, ring * 7, ring * 2.6, 0, 0, Math.PI * 2)
      color.stroke()
    }
  }
  const band = (from: number, to: number, a: number, b: number) => {
    const fade = color.createLinearGradient(0, from * tall, 0, to * tall)
    fade.addColorStop(0, `rgba(16,17,24,${a})`)
    fade.addColorStop(1, `rgba(16,17,24,${b})`)
    color.fillStyle = fade
    color.fillRect(0, from * tall, wide, (to - from) * tall)
  }
  if (shadow) {
    band(0, hidden, 0.66, 0.66)
    band(hidden, hidden + shadow * 0.35, 0.66, 0.3)
    band(hidden + shadow * 0.35, hidden + shadow, 0.3, 0)
    // Lower edge of the board
    band(0.982, 1, 0, 0.18)
  }
  if (groove) {
    band(0, groove, 0.85, 0)
    band(1 - groove, 1, 0, 0.6)
  }
  const [map, bump] = sheets.map(({ c }) => {
    const texture = new THREE.CanvasTexture(c)
    texture.wrapS = THREE.RepeatWrapping
    texture.wrapT = upright ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
    texture.anisotropy = 16
    return texture
  })
  map.colorSpace = THREE.SRGBColorSpace
  return { color: map, relief: bump }
}

/** Spruce lumber, 2.4 m along the grain by 0.3 m: long growth lines, knots and a grade stamp. It meets itself on every side. */
function makeLumber() {
  const { color, relief } = makeBoard({ tall: 256, streaks: 420, strength: 0.42, warm: true })
  color.wrapT = relief.wrapT = THREE.RepeatWrapping
  const g = (color.image as HTMLCanvasElement).getContext("2d")!
  for (let i = 0; i < 6; i++) {
    const x = 70 + i * 160 + noise(i * 13) * 90, y = 24 + noise(i * 29 + 4) * 208, r = 5 + noise(i * 7) * 6
    // The grain bends around each knot
    for (let ring = 5; ring > 0; ring--) {
      g.strokeStyle = `rgba(96,52,20,${0.34 - ring * 0.05})`
      g.lineWidth = 1.4
      g.beginPath()
      g.ellipse(x, y, r * (1 + ring * 0.75), r * (0.6 + ring * 0.28), 0, 0, Math.PI * 2)
      g.stroke()
    }
    g.fillStyle = "rgba(74,36,14,0.75)"
    g.beginPath()
    g.ellipse(x, y, r, r * 0.75, 0, 0, Math.PI * 2)
    g.fill()
  }
  g.fillStyle = "rgba(30,26,40,0.5)"
  g.font = "bold 20px Arial, sans-serif"
  g.fillText("S-P-F  No.2  KD-HT", 380, 120)
  return { color, relief }
}

/** One sheet of fir plywood: arched grain of a peeled log, fine fibres, a few knots and boat-shaped factory patches. It meets itself on every side. */
function makePlywood() {
  const wide = 1024, tall = 512
  /** Smooth noise that repeats after `nx` by `ny` cells. */
  const field = (nx: number, ny: number, salt: number) => {
    const grid = Float32Array.from({ length: nx * ny }, (_, i) => noise(i * 1.37 + salt))
    return (x: number, y: number) => {
      const gx = (x / wide) * nx, gy = (y / tall) * ny, ix = Math.floor(gx), iy = Math.floor(gy), u = smooth(gx - ix), v = smooth(gy - iy)
      const at = (a: number, b: number) => grid[(b % ny) * nx + (a % nx)]
      return (at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - v) + (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * v
    }
  }
  const arches = field(3, 5, 3), waves = field(9, 14, 17), fibre = field(24, 256, 29), stain = field(4, 3, 41)
  const knots = Array.from({ length: 5 }, (_, i) => ({ x: 90 + noise(i * 31 + 3) * 840, y: 40 + noise(i * 37 + 8) * 430, r: 5 + noise(i * 11) * 6 }))
  const pictures = [0, 1].map(() => {
    const c = document.createElement("canvas")
    c.width = wide
    c.height = tall
    const g = c.getContext("2d")!
    return { c, g, image: g.createImageData(wide, tall) }
  })
  const [color, relief] = pictures
  for (let y = 0, i = 0; y < tall; y++) for (let x = 0; x < wide; x++, i += 4) {
    let rings = arches(x, y) * 7 + waves(x, y) * 0.8, knot = 0
    for (const k of knots) {
      const d = Math.hypot((x - k.x) / 2.4, y - k.y) / k.r
      if (d < 5) rings += 1.6 * Math.exp(-d * 0.9)
      if (d < 1) knot = Math.max(knot, 1 - d * d)
    }
    const phase = rings - Math.floor(rings)
    // Late wood: slowly darker, then a sharp edge
    const late = phase * phase * phase * (phase > 0.94 ? (1 - phase) / 0.06 : 1)
    const fine = fibre(x, y) - 0.5
    const tone = 1 - late * 0.2 + fine * 0.16 - stain(x, y) * 0.1 - knot * 0.5
    color.image.data.set([255 * tone, 250 * (tone - late * 0.035 - knot * 0.08), 242 * (tone - late * 0.08 - knot * 0.12), 255], i)
    const height = 128 - late * 60 + fine * 70
    relief.image.data.set([height, height, height, 255], i)
  }
  for (const { g, image } of pictures) g.putImageData(image, 0, 0)
  for (let i = 0; i < 3; i++) {
    const x = 160 + i * 300 + noise(i * 5) * 120, y = 90 + noise(i * 23 + 2) * 330
    color.g.beginPath()
    color.g.moveTo(x - 34, y)
    color.g.quadraticCurveTo(x, y - 17, x + 34, y)
    color.g.quadraticCurveTo(x, y + 17, x - 34, y)
    color.g.fillStyle = "rgba(255,238,208,0.6)"
    color.g.fill()
    color.g.strokeStyle = "rgba(84,48,20,0.6)"
    color.g.stroke()
  }
  const [map, bump] = pictures.map(({ c }) => {
    const texture = new THREE.CanvasTexture(c)
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping
    texture.anisotropy = 16
    return texture
  })
  map.colorSpace = THREE.SRGBColorSpace
  return { color: map, relief: bump }
}

/** Fine grain along the board. Light, so the board colour comes through. */
function makeWoodTexture() {
  const c = document.createElement("canvas")
  c.width = 1024
  c.height = 64
  const g = c.getContext("2d")!
  g.fillStyle = "#e2d6cc"
  g.fillRect(0, 0, 1024, 64)
  for (let i = 0; i < 170; i++) {
    g.fillStyle = `rgba(60,25,10,${0.04 + noise(i) * 0.13})`
    g.fillRect(noise(i * 3) * 1024 - 200, noise(i * 7) * 64, 150 + noise(i * 5) * 600, 0.6 + noise(i * 11) * 1.6)
  }
  const texture = new THREE.CanvasTexture(c)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/** Light from a downlight: brightest under the lamp, spreading and fading down the wall. */
function makeSpotTexture() {
  const c = document.createElement("canvas")
  c.width = c.height = 128
  const g = c.getContext("2d")!
  const light = g.createRadialGradient(64, 22, 2, 64, 40, 62)
  light.addColorStop(0, "#ffffff")
  light.addColorStop(0.35, "#777777")
  light.addColorStop(1, "#000000")
  g.fillStyle = light
  g.fillRect(0, 0, 128, 128)
  const texture = new THREE.CanvasTexture(c)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/** House wrap with a Streamline print, 1.5 m per repeat. */
function makeWrapTexture(paper: string, ink: string) {
  const c = document.createElement("canvas")
  c.width = c.height = 1024
  const g = c.getContext("2d")!
  g.fillStyle = paper
  g.fillRect(0, 0, 1024, 1024)
  g.fillStyle = ink
  g.font = "700 74px Arial, sans-serif"
  g.fillText("STREAMLINE", 40, 240)
  g.fillText("STREAMLINE", 500, 752)
  g.font = "500 30px Arial, sans-serif"
  g.fillText("EXTERIORS", 340, 282)
  g.fillText("EXTERIORS", 800, 794)
  const texture = new THREE.CanvasTexture(c)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(1 / 1.5, 1 / 1.5)
  return texture
}

/** Warm light that is strongest near the ceiling and fades towards the edges of the glass. */
function makeGlowTexture() {
  const c = document.createElement("canvas")
  c.width = c.height = 128
  const g = c.getContext("2d")!
  const light = g.createRadialGradient(64, 26, 6, 64, 50, 96)
  light.addColorStop(0, "#fff3dc")
  light.addColorStop(0.45, "#c99a63")
  light.addColorStop(1, "#4a3020")
  g.fillStyle = light
  g.fillRect(0, 0, 128, 128)
  const texture = new THREE.CanvasTexture(c)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/** Diamond wire mesh with clear openings. */
function makeMeshTexture() {
  const c = document.createElement("canvas")
  c.width = c.height = 128
  const g = c.getContext("2d")!
  g.strokeStyle = "#c9ced6"
  g.lineWidth = 15
  for (const [x0, y0, x1, y1] of [[0, 64, 64, 0], [64, 0, 128, 64], [128, 64, 64, 128], [64, 128, 0, 64]]) {
    g.beginPath()
    g.moveTo(x0, y0)
    g.lineTo(x1, y1)
    g.stroke()
  }
  const texture = new THREE.CanvasTexture(c)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(1 / 0.07, 1 / 0.05)
  return texture
}

/** Per vertex: resting place, middle of its stone, direction it comes from, and when it is set (0 to 1). */
type StoneData = { rest: Float32Array; centre: Float32Array; away: Float32Array; order: Float32Array }

/** Smooth random hills between -1 and 1, about one unit wide. */
const hills = (x: number, y: number) => {
  const i = Math.floor(x), j = Math.floor(y), u = ease(x - i), v = ease(y - j)
  const at = (a: number, b: number) => noise(a * 57 + b * 131 + 7)
  return ((at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v) * 2 - 1
}

/** The middle of every photographed stone, and its outline around that middle in metres. */
const SOURCES = REAL_STONES.map((shape) => {
  const at = shape.map(([u, v]) => new THREE.Vector2(u * STONE_PHOTO.wide, v * STONE_PHOTO.tall))
  const mid = at.reduce((m, p) => m.add(p), new THREE.Vector2()).divideScalar(at.length)
  return { mid, outline: at.map((p) => p.clone().sub(mid).multiplyScalar(0.97)) }
})
/** How much an outline can grow before it leaves the photographed stone. */
const room = (outline: THREE.Vector2[], source: THREE.Vector2[]) => {
  let most = Infinity
  for (const p of outline) for (let i = 0; i < source.length; i++) {
    const a = source[i], b = source[(i + 1) % source.length]
    const ex = b.x - a.x, ey = b.y - a.y, d = p.x * ey - p.y * ex
    if (Math.abs(d) < 1e-9) continue
    const t = (a.x * ey - a.y * ex) / d, along = (a.x * p.y - a.y * p.x) / d
    if (t > 0 && along >= -0.001 && along <= 1.001) most = Math.min(most, t)
  }
  return most
}

/**
 * Split sandstone, fitted tightly around the post and merged into one shape: square blocks up the corners that turn onto the next side,
 * larger irregular pieces between them. Each piece shows the surface of one real stone from the photo.
 */
function makeStones(sides: { f: Face; matrix: THREE.Matrix4; span: { a: number; b: number } }[], bed: number, light: number) {
  const parts: THREE.BufferGeometry[] = []
  const centre: number[] = [], away: number[] = [], order: number[] = []
  /** Blocks up one corner. Both sides of the corner use the same list, so the joints meet. */
  const blocks = (corner: number, top: number) => {
    const list: { y: number; wide: number; look: number }[] = []
    for (let y = 0, i = 0; y < top; i++) {
      const height = 0.25 + noise(i * 5.3 + corner * 17) * 0.17
      list.push({ y: y + height / 2, wide: 0.085 + noise(i * 7.9 + corner * 23) * 0.03, look: Math.floor(noise(i * 11.3 + corner * 5) * SOURCES.length) })
      y += height
    }
    return list
  }
  let recent: number[] = []
  sides.forEach(({ f, matrix, span: { a, b } }, side) => {
    type Site = { x: number; y: number; size: number; look?: number }
    const sites: Site[] = []
    for (const [end, corner] of [[a, side === 2 ? 1 : side === 1 ? 0 : 2], [b, side === 0 ? 0 : side === 1 ? 1 : 3]] as const)
      for (const c of blocks(corner, f.top)) sites.push({ x: end === a ? a + c.wide : b - c.wide, y: c.y, size: 0, look: c.look })
    const from = a + 0.2, wide = b - a - 0.4
    for (let y = -0.05, row = 0; y < f.top; row++) {
      const pair = noise(row * 3.3 + side * 7) > 0.68
      const height = pair ? 0.24 + noise(row * 3.7 + side * 19) * 0.08 : 0.31 + noise(row * 3.7 + side * 19) * 0.12
      for (let i = 0; i < (pair ? 2 : 1); i++) sites.push({
        x: from + wide * (pair ? 0.12 + i * 0.76 : 0.5) + (noise(row * 5 + i * 11 + side * 17) - 0.5) * 0.12,
        y: y + height * (0.5 + (noise(row * 13 + i * 7 + side * 29) - 0.5) * 0.7),
        size: pair ? 0 : 0.022,
      })
      y += height
    }
    const outward = new THREE.Vector3(0, 0, 1).transformDirection(matrix)
    sites.forEach((s, k) => {
      const chance = (n: number) => noise(k * 9.7 + side * 41 + n * 3.1)
      // Everything closer to this point than to any other point
      let cell = [[a, 0.01], [b, 0.01], [b, f.top], [a, f.top]].map(([x, y]) => new THREE.Vector2(x, y))
      for (const o of sites) {
        if (o === s) continue
        const nx = o.x - s.x, ny = o.y - s.y, limit = (o.x * o.x + o.y * o.y - s.x * s.x - s.y * s.y + s.size - o.size) / 2
        const inside = (p: THREE.Vector2) => limit - (p.x * nx + p.y * ny)
        cell = cell.flatMap((p, i) => {
          const q = cell[(i + 1) % cell.length], dp = inside(p), dq = inside(q)
          const crossing = dp * dq < 0 ? [p.clone().lerp(q, dp / (dp - dq))] : []
          return dp >= 0 ? [p, ...crossing] : crossing
        })
      }
      if (cell.length < 3) return
      const mid = cell.reduce((m, p) => m.add(p), new THREE.Vector2()).divideScalar(cell.length)
      // Slightly worn corners and lightly chipped edges
      const cut = cell.flatMap((p, i) => {
        const q = cell[(i + 1) % cell.length], c = Math.min(0.3, 0.011 / Math.max(p.distanceTo(q), 0.001))
        return [p.clone().lerp(q, c), p.clone().lerp(q, 1 - c)]
      })
      const outline = cut.flatMap((p, i) => {
        const q = cut[(i + 1) % cut.length], n = Math.max(1, Math.round(p.distanceTo(q) / 0.02))
        return Array.from({ length: n }, (_, j) => p.clone().lerp(q, j / n))
      }).map((p) => {
        const joint = 0.0055 + hills(p.x * 26 + k * 5, p.y * 26 + side * 9) * 0.0032 + hills(p.x * 80, p.y * 80 + k) * 0.0014
        return p.sub(mid).multiplyScalar(Math.max(0.6, 1 - joint / Math.max(p.length(), 0.001)))
      })

      // The real stone that covers this shape closest to its true size, but not one just used next to it
      const corners = cut.map((p) => p.clone().sub(mid))
      let best = { score: -Infinity, source: SOURCES[0], look: 0, turn: 0, flip: 1, scale: 1 }
      SOURCES.forEach((source, look) => {
        if (s.look !== undefined && look !== s.look) return
        for (let q = 0; q < 16; q++) {
          const turn = (q % 8) * (Math.PI / 4) + (chance(4) - 0.5) * 0.3, flip = q < 8 ? 1 : -1, cos = Math.cos(turn), sin = Math.sin(turn)
          const scale = Math.min(1.1, room(corners.map((p) => new THREE.Vector2((p.x * cos - p.y * sin) * flip, p.x * sin + p.y * cos)), source.outline))
          const score = Math.min(scale, 0.9) + noise(k * 3.7 + look * 13 + side * 31 + q) * 0.35 - (recent.includes(look) ? 0.6 : 0)
          if (score > best.score) best = { score, source, look, turn, flip, scale }
        }
      })
      recent = [best.look, ...recent].slice(0, 7)
      const cos = Math.cos(best.turn) * best.scale, sin = Math.sin(best.turn) * best.scale

      const count = outline.length, thick = 0.032 + chance(1) * 0.022
      const leanX = (chance(2) - 0.5) * 0.08, leanY = (chance(3) - 0.5) * 0.08
      // Where a flake split off, the face slopes down to one side
      const split = chance(5) * 6.28, sx = Math.cos(split) * 0.3, sy = Math.sin(split) * 0.3
      const face = (x: number, y: number) => Math.min(thick + x * leanX + y * leanY, thick + 0.014 + chance(6) * 0.012 - x * sx - y * sy)
        + hills(x * 12 + k * 3, y * 12 + side * 5) * 0.005 + hills(x * 34 + k, y * 34) * 0.0028 + hills(x * 80, y * 80 + k) * 0.0012
      const shade = (0.52 + chance(8) * 0.1) * light
      const position: number[] = [], uv: number[] = [], color: number[] = [], index: number[] = []
      const point = (x: number, y: number, z: number, dark: number, u = x, v = y) => {
        position.push(x + mid.x, y + mid.y, z)
        uv.push((best.source.mid.x + (u * cos - v * sin) * best.flip) / STONE_PHOTO.wide, 1 - (best.source.mid.y + u * sin + v * cos) / STONE_PHOTO.tall)
        color.push(shade * dark, shade * dark, shade * dark)
      }
      // From the mortar up the side, over a worn edge and across the face to the middle
      const rings = [[0, -0.006, 0.35], [0, 0.72, 0.66], [0.004, 0.93, 0.93], [0.012, 1, 1], [0.25, 1, 1], [0.5, 1, 1], [0.75, 1, 1]]
      rings.forEach(([inset, up, dark], r) => outline.forEach((p) => {
        const reach = Math.max(p.length(), 0.001)
        const k1 = 1 - (r < 4 ? Math.min(0.25, inset / reach) : inset), x = p.x * k1, y = p.y * k1
        const z = r ? face(x, y) * up : up
        // The sides carry the picture on, folded back from the edge
        const fold = r < 2 ? Math.max(0.5, 1 - (thick - z) / reach) : k1
        point(x, y, z, dark, p.x * fold, p.y * fold)
      }))
      point(0, 0, face(0, 0), 1)
      for (let r = 0; r < rings.length; r++) for (let i = 0; i < count; i++) {
        const j = (i + 1) % count, p = r * count + i, q = r * count + j
        if (r === rings.length - 1) index.push(p, q, rings.length * count)
        else index.push(p, q, q + count, p, q + count, p + count)
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3))
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2))
      g.setAttribute("color", new THREE.Float32BufferAttribute(color, 3))
      g.setIndex(index)
      g.computeVertexNormals()
      g.translate(0, 0, bed).applyMatrix4(matrix)
      const c = new THREE.Vector3(mid.x, mid.y, bed).applyMatrix4(matrix)
      for (let i = 0; i < position.length / 3; i++) {
        centre.push(c.x, c.y, c.z)
        away.push(outward.x, 0, outward.z)
        order.push(Math.min(1, mid.y / f.top))
      }
      parts.push(g)
    })
  })
  const geometry = mergeGeometries(parts)
  geometry.userData = {
    rest: Float32Array.from(geometry.attributes.position.array), centre: Float32Array.from(centre), away: Float32Array.from(away), order: Float32Array.from(order),
  } satisfies StoneData
  return geometry
}
