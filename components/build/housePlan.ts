/**
 * The house from the reference photos, in metres.
 * x runs left to right along the street front, y up, z towards the street.
 */
export type Rect = { x: number; y: number; w: number; h: number }
export type Opening = Rect & {
  kind?: "window" | "door" | "garage"
  /** Vertical bars, as a share of the width. */
  mullions?: number[]
  /** Real extent of a corner window, whose cut-out runs past the corner. */
  glassX?: number
  glassW?: number
}
export type Cladding = "lap" | "batten" | "lux"
export type Face = {
  name: string
  side: "front" | "right" | "left" | "back"
  /** Left end of the wall, seen from outside. */
  x: number
  z: number
  length: number
  base: number
  /** Highest point. With `roof`, the wall is cut to that roof's slope. */
  top: number
  roof?: string
  cladding?: Cladding
  /** Outside corners at the left and right end, seen from outside. */
  startCorner?: boolean
  endCorner?: boolean
  openings: Opening[]
}
type Area = { x0: number; x1: number; z0: number; z1: number }
export type Roof = {
  /** Underside height at x0, and rise per metre to the right. */
  x0: number
  x1: number
  y: number
  slope: number
  look: "wood" | "metal"
  parts: Area[]
  /** Overhangs that show from below. */
  soffit: Area[]
  /** Edges: `at` is the position of the edge, from/to its extent along the other axis. */
  fascia: { side: "front" | "left" | "right"; at: number; from: number; to: number }[]
}

const BACK = -5.5
const EAVE = -5.8

export const ROOFS: Record<"main" | "upper" | "garage" | "porch" | "wing", Roof> = {
  main: {
    x0: -3, x1: 5.1, y: 5.95, slope: 0.22, look: "wood",
    parts: [{ x0: -3, x1: 5.1, z0: EAVE, z1: 4.7 }],
    soffit: [{ x0: -3, x1: 5.1, z0: 3.4, z1: 4.7 }, { x0: -3, x1: -1.8, z0: EAVE, z1: 3.4 }, { x0: 4.4, x1: 5.1, z0: EAVE, z1: 3.4 }],
    fascia: [{ side: "front", at: 4.7, from: -3, to: 5.1 }, { side: "left", at: -3, from: EAVE, to: 4.7 }, { side: "right", at: 5.1, from: EAVE, to: 4.7 }],
  },
  upper: {
    x0: 4.4, x1: 9.7, y: 6.6, slope: 0.035, look: "metal",
    parts: [{ x0: 4.4, x1: 9.7, z0: EAVE, z1: 2.9 }],
    soffit: [{ x0: 4.4, x1: 9.7, z0: 1.8, z1: 2.9 }, { x0: 8.8, x1: 9.7, z0: EAVE, z1: 1.8 }],
    fascia: [{ side: "front", at: 2.9, from: 4.4, to: 9.7 }, { side: "right", at: 9.7, from: EAVE, to: 2.9 }],
  },
  garage: {
    x0: 2.2, x1: 11, y: 5.1, slope: -0.24, look: "metal",
    parts: [{ x0: 2.2, x1: 4.4, z0: 3.4, z1: 6.7 }, { x0: 4.4, x1: 8.8, z0: 1.8, z1: 6.7 }, { x0: 8.8, x1: 11, z0: EAVE, z1: 6.7 }],
    soffit: [{ x0: 2.2, x1: 6.2, z0: 5, z1: 6.7 }, { x0: 6.2, x1: 11, z0: 5.8, z1: 6.7 }, { x0: 2.2, x1: 2.7, z0: 3.4, z1: 5 }, { x0: 10.2, x1: 11, z0: EAVE, z1: 5.8 }],
    fascia: [{ side: "front", at: 6.7, from: 2.2, to: 11 }, { side: "left", at: 2.2, from: 3.4, to: 6.7 }, { side: "right", at: 11, from: EAVE, to: 6.7 }],
  },
  porch: {
    x0: -4.4, x1: 2.66, y: 3, slope: 0, look: "wood",
    parts: [{ x0: -4.4, x1: 2.66, z0: 2.4, z1: 5.9 }],
    soffit: [{ x0: 0.7, x1: 2.66, z0: 4.2, z1: 5.9 }, { x0: -0.7, x1: 0.7, z0: 3.4, z1: 5.9 }, { x0: -2.6, x1: -0.7, z0: 2.4, z1: 5.9 }, { x0: -4.4, x1: -2.6, z0: 3, z1: 5.9 }],
    fascia: [{ side: "front", at: 5.9, from: -4.4, to: 2.66 }, { side: "left", at: -4.4, from: 2.4, to: 5.9 }, { side: "right", at: 2.66, from: 5.2, to: 5.9 }],
  },
  wing: {
    x0: -7.8, x1: -1.8, y: 2.75, slope: 0.2, look: "wood",
    parts: [{ x0: -7.8, x1: -1.8, z0: EAVE, z1: 4 }],
    soffit: [{ x0: -7.8, x1: -1.8, z0: 3, z1: 4 }, { x0: -7.8, x1: -7, z0: EAVE, z1: 3 }],
    fascia: [{ side: "front", at: 4, from: -7.8, to: -1.8 }, { side: "left", at: -7.8, from: EAVE, to: 4 }, { side: "right", at: -1.8, from: 3.4, to: 4 }],
  },
}
type RoofName = keyof typeof ROOFS
const under = (roof: RoofName, x: number) => ROOFS[roof].y + ROOFS[roof].slope * (x - ROOFS[roof].x0)

type Extra = { cladding?: Cladding; corners?: string; openings?: Opening[] }
const finish = ({ cladding, corners = "", openings = [] }: Extra) =>
  ({ cladding, openings, startCorner: corners.includes("start"), endCorner: corners.includes("end") })

const front = (name: string, x0: number, x1: number, z: number, base: number, roof: RoofName, extra: Extra): Face => ({
  name, side: "front", x: x0, z, length: x1 - x0, base, top: Math.max(under(roof, x0), under(roof, x1)), roof: ROOFS[roof].slope ? roof : undefined, ...finish(extra),
})
/** Side walls run square to the slope, so their top is level. */
const right = (name: string, x: number, zFront: number, zBack: number, base: number, roof: RoofName, extra: Extra): Face => ({
  name, side: "right", x, z: zFront, length: zFront - zBack, base, top: under(roof, x), ...finish(extra),
})
const left = (name: string, x: number, zBack: number, zFront: number, base: number, roof: RoofName, extra: Extra): Face => ({
  name, side: "left", x, z: zBack, length: zFront - zBack, base, top: under(roof, x), ...finish(extra),
})
const back = (name: string, x0: number, x1: number, base: number, top: number): Face => ({
  name, side: "back", x: x1, z: BACK, length: x1 - x0, base, top, ...finish({}),
})

const garageDoor = (x: number, w: number, h: number): Opening => ({ x, y: 0, w, h, kind: "garage" })

export const FACES: Face[] = [
  // Ground floor, left to right along the street
  left("wing side", -7, BACK, 3, 0, "wing", { cladding: "lap", corners: "end" }),
  front("wing", -7, -2.6, 3, 0, "wing", { cladding: "lap", corners: "start end", openings: [{ x: 0.9, y: 0.75, w: 1.7, h: 1.6, mullions: [0.5] }] }),
  right("wing return", -2.6, 3, 2.4, 0, "porch", { cladding: "lap", corners: "start" }),
  front("entry", -2.6, -0.7, 2.4, 0, "porch", { cladding: "lux", openings: [{ x: 0.35, y: 0, w: 1.15, h: 2.45, kind: "door" }] }),
  left("entry return", -0.7, 2.4, 3.4, 0, "porch", { cladding: "batten", corners: "end" }),
  front("hall", -0.7, 0.7, 3.4, 0, "porch", { cladding: "batten", corners: "start", openings: [{ x: 0.42, y: 0.55, w: 0.55, h: 1.9 }] }),
  left("small bay side", 0.7, 3.4, 4.2, 0, "porch", { cladding: "lux", corners: "end" }),
  front("small bay", 0.7, 2.7, 4.2, 0, "porch", { cladding: "lux", corners: "start", openings: [garageDoor(0.3, 1.45, 2.3)] }),
  left("middle bay side", 2.7, 3.4, 5, 0, "garage", { cladding: "lux", corners: "end" }),
  front("middle bay", 2.7, 6.2, 5, 0, "garage", { cladding: "lux", corners: "start", openings: [garageDoor(0.42, 2.7, 2.45)] }),
  left("right bay side", 6.2, 5, 5.8, 0, "garage", { cladding: "lap", corners: "end" }),
  front("right bay", 6.2, 10.2, 5.8, 0, "garage", { cladding: "lap", corners: "start end", openings: [garageDoor(0.62, 2.76, 2.45)] }),
  right("garage side", 10.2, 5.8, BACK, 0, "garage", { cladding: "lap", corners: "start", openings: [{ x: 0.95, y: 1.9, w: 1.25, h: 0.5 }, { x: 3.5, y: 1.9, w: 1, h: 0.5 }, { x: 8.9, y: 1.9, w: 0.7, h: 0.5 }] }),
  front("side box front", 10.2, 10.55, 0.3, 0.25, "garage", { cladding: "batten", corners: "end" }),
  right("side box", 10.55, 0.3, -2.2, 0.25, "garage", { cladding: "batten", corners: "start" }),
  // Upper floor
  left("tower side", -1.8, BACK, 3.4, 3, "main", { cladding: "batten", corners: "end" }),
  front("tower", -1.8, 4.4, 3.4, 3, "main", { cladding: "batten", corners: "start end", openings: [{ x: 1.75, y: 3.95, w: 2.7, h: 1.95, mullions: [0.25, 0.68] }] }),
  right("tower return", 4.4, 3.4, 1.8, 4.2, "main", { cladding: "batten", corners: "start" }),
  front("upper box", 4.4, 8.8, 1.8, 3.4, "upper", { cladding: "lap", corners: "end", openings: [{ x: 1.35, y: 4.75, w: 3.35, h: 1.45, glassX: 1.35, glassW: 3.05, mullions: [0.22, 0.6] }] }),
  right("upper box side", 8.8, 1.8, BACK, 3.4, "upper", { cladding: "lap", corners: "start", openings: [{ x: -0.3, y: 4.75, w: 0.85, h: 1.45, glassX: 0, glassW: 0.55 }, { x: 2.9, y: 4.6, w: 0.4, h: 1.4 }, { x: 3.9, y: 4.6, w: 0.4, h: 1.4 }] }),
  right("tower back side", 4.4, 1.8, BACK, 6.6, "main", { cladding: "batten" }),
  // Only seen while the frame is open
  back("back", -7, 10.2, 0, 2.9),
  back("tower back", -1.8, 4.4, 2.9, 6.2),
  back("upper box back", 4.4, 8.8, 2.9, 6.6),
]

/** The stone porch post. It stays bare wood until its own step, as on site. */
export const POST = { x: -3.9, w: 0.62, z0: 4.75, z1: 5.37, h: 2.97 }
const postFace = (side: "left" | "front" | "right", x: number, z: number): Face => ({
  name: `post ${side}`, side, x, z, length: POST.w, base: 0, top: POST.h, openings: [], startCorner: side !== "left", endCorner: side !== "right",
})
export const POST_FACES = [postFace("left", POST.x, POST.z0), postFace("front", POST.x, POST.z1), postFace("right", POST.x + POST.w, POST.z1)]

/** Height of the top of a wall at a point along it. */
export const slopeAt = (f: Face, u: number) => (f.roof ? under(f.roof as RoofName, f.x + u) : f.top)

/** The order the house wrap is rolled out in. Each course laps over the one before. */
export const PATHS = [
  {
    y0: 0, y1: 3, from: 1.2, to: 1.56,
    faces: ["wing side", "wing", "wing return", "entry", "entry return", "hall", "small bay side", "small bay", "middle bay side", "middle bay", "right bay side", "right bay", "garage side"],
  },
  { y0: 0, y1: 3, from: 1.5, to: 1.56, faces: ["side box front", "side box"] },
  { y0: 2.88, y1: 6, from: 1.52, to: 1.72, faces: ["wing side", "wing", "middle bay side", "middle bay", "right bay side", "right bay", "garage side"] },
  { y0: 3, y1: 5.3, from: 1.62, to: 1.84, faces: ["tower side", "tower", "tower return", "upper box", "upper box side"] },
  { y0: 5.18, y1: 8, from: 1.76, to: 1.96, faces: ["tower side", "tower", "tower return", "upper box", "upper box side"] },
  { y0: 6, y1: 8, from: 1.9, to: 1.97, faces: ["tower back side"] },
]
