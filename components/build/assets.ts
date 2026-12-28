/** Every picture the scene draws with. Kept apart from three.js so the downloads can start before that code has arrived. */
export const PICTURES = {
  lake: "/images/build/kalamalka-lake.webp",
  plants: "/images/build/plants.webp",
  meadow: "/images/build/meadow.webp",
  meadowRelief: "/images/build/meadow-relief.webp",
  gravel: "/images/build/gravel.webp",
  gravelRelief: "/images/build/gravel-relief.webp",
  lawn: "/images/build/lawn.webp",
  bark: "/images/build/bark.webp",
}
/**
 * The opening picture shown while the scene loads: the empty foundation, drawn by the scene itself at these proportions.
 * `middle` is the point, from the top, that stays put when a screen of another shape crops it. After a change to the
 * landscape or the opening camera, both pictures need to be taken again.
 */
export const FIRST_PICTURE = {
  wide: { src: "/images/build/first-wide.webp", aspect: 1.7, middle: 0.41 },
  tall: { src: "/images/build/first-tall.webp", aspect: 0.56, middle: 0.33 },
}
export const ROCKS = "/models/rocks/rocks.gltf"

/** Starts all downloads at once. The loaders ask for the same files a moment later and find them under way. */
export function startDownloads() {
  for (const src of Object.values(PICTURES)) {
    const image = new Image()
    image.crossOrigin = "anonymous"
    image.src = src
  }
}
