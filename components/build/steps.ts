export type Step = { label: string; title: string; text: string; /** For the step bar, when the label is too long. */ short?: string }

/** Timeline position of the empty foundation, where the automatic part begins. */
export const INTRO_START = -0.45
/** The frame and plywood are up and the wrap is about to roll out. Scrolling takes over here. */
export const SCROLL_START = 1.2

/** End of the timeline. The last step is two and a half times as long: gutters up close at an easy pace, then the finished house at dusk. */
export const END = 12.55
/** Every gutter, downspout and the rain chain are up, and it is still day. */
export const GUTTERS_DONE = 11.95

/**
 * One entry per step. The order matches the timeline in houseScene.ts.
 * Every caption follows one pattern: a short title, then one sentence of 85 to 100 characters, so all of them fill the same space.
 */
export const STEPS: Step[] = [
  { label: "Framing", title: "It starts with the frame.", text: "Studs, headers and plywood make up the frame, the solid base for every layer we add on top of it." },
  { label: "Wrap", title: "Wrapped tight.", text: "House wrap or a peel-and-stick membrane covers the walls, lapped so water always runs down and out." },
  { label: "Flashing", title: "Every opening sealed.", text: "Flashing goes around every window and door, the first places a wall leaks, before siding covers it." },
  { label: "Insulation", title: "Insulated all around.", text: "Rigid insulation boards cover the outside walls, so less heat escapes through the studs behind them." },
  { label: "Rainscreen", title: "Room to breathe.", text: "Strapping is screwed through to the frame, leaving a gap where water drains and the wall can dry." },
  { label: "Lap siding", title: "White lap siding.", text: "Boards go up one by one from the bottom, each covering the top of the one below so rain runs off." },
  { label: "Board and batten", short: "Batten", title: "Black board and batten.", text: "Vertical panels cover the tall walls, with a batten over every joint and an even rhythm between them." },
  { label: "Lux", title: "Finished in Lux.", text: "Lux steel panels with a woodgrain finish frame the garage, so it looks like wood but needs no stain." },
  { label: "Stone", title: "Stone, set by hand.", text: "Grey building paper and wire mesh cover the post, then mortar and stone go up together, piece by piece." },
  { label: "Soffit and fascia", short: "Soffit", title: "Clean roof lines.", text: "Lux tongue and groove or Gentek/Kaycan aluminum soffit, finished with James Hardie or LP trim boards." },
  { label: "Gutters", title: "Water, carried away.", text: "Seamless gutters are formed on site, with downspouts and a rain chain to carry water off the roof." },
]
