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
export const ROCKS = "/models/rocks/rocks.gltf"

/** Starts all downloads at once. The loaders ask for the same files a moment later and find them under way. */
export function startDownloads() {
  for (const src of Object.values(PICTURES)) {
    const image = new Image()
    image.crossOrigin = "anonymous"
    image.src = src
  }
}
