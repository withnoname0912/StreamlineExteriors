import * as THREE from "three"

/** Kalamalka Lake from above Coldstream. Photo: Judy Gallagher, CC BY 2.0, with sky and water extended. */
const PHOTO = { large: "/images/build/kalamalka-lake.webp", small: "/images/build/kalamalka-lake-small.webp" }
/** Row of the picture that sits just below eye level, as a share of its height from the bottom. The far shore is close to it. */
const SHORE = 0.322
/** How much of the horizon the picture covers, and the direction of its middle as seen by the camera. */
const WIDTH = THREE.MathUtils.degToRad(72), MIDDLE = THREE.MathUtils.degToRad(24)

/** The picture, or nothing when it cannot be loaded. The house still works without it. */
export async function loadLakePhoto(): Promise<THREE.Texture | null> {
  try {
    const small = window.innerWidth * Math.min(window.devicePixelRatio, 2) < 1300
    const photo = await new THREE.TextureLoader().loadAsync(small ? PHOTO.small : PHOTO.large)
    photo.colorSpace = THREE.SRGBColorSpace
    photo.wrapS = THREE.MirroredRepeatWrapping
    return photo
  } catch {
    return null
  }
}

/** The view behind the house. */
export function createLakeView(photo: THREE.Texture | null) {
  const group = new THREE.Group()
  const dusk = { value: 0 }
  const image = photo?.image as { width: number; height: number } | undefined

  const view = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { photo: { value: photo }, has: { value: photo ? 1 : 0 }, dusk, ratio: { value: image ? image.width / image.height : 1 } },
    vertexShader: "varying vec3 vSpot; void main() { vSpot = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vSpot, 1.0); }",
    fragmentShader: /* glsl */ `
      uniform sampler2D photo; uniform float has, dusk, ratio; varying vec3 vSpot;
      void main() {
        // As far away as the real thing: it only moves when the camera turns
        vec3 way = normalize(vSpot - cameraPosition);
        float side = atan(-way.x, -way.z) - ${MIDDLE.toFixed(4)};
        float up = way.y / length(way.xz) + 0.028;
        vec2 at = vec2(0.5 - side / ${WIDTH.toFixed(4)}, ${SHORE.toFixed(4)} + up * ratio / ${WIDTH.toFixed(4)});
        vec3 day = mix(vec3(0.42, 0.55, 0.68), texture2D(photo, vec2(at.x, clamp(at.y, 0.002, 0.998))).rgb, has);
        // After sunset: the land falls dark, the sky keeps a warm band above the hills
        float light = dot(day, vec3(0.25, 0.6, 0.15));
        float sky = smoothstep(0.16, 0.42, day.b) * smoothstep(0.0, 0.06, up);
        vec3 land = mix(vec3(light), day, 0.55) * vec3(0.10, 0.12, 0.21);
        vec3 glow = mix(vec3(0.62, 0.30, 0.20), vec3(0.20, 0.15, 0.30), smoothstep(0.04, 0.20, up));
        glow = mix(glow, vec3(0.035, 0.05, 0.13), smoothstep(0.16, 0.46, up)) * (0.55 + 0.6 * light);
        vec3 water = mix(land, vec3(0.10, 0.075, 0.12), 0.5);
        vec3 evening = mix(mix(water, land, smoothstep(-0.004, 0.004, up)), glow, sky);
        gl_FragColor = vec4(mix(day, evening, dusk), 1.0);
        #include <colorspace_fragment>
      }`,
  }))
  // Drawn last, so only the part that shows around the house costs anything
  view.renderOrder = 3
  view.frustumCulled = false
  group.add(view)

  return { group, setDusk: (t: number) => { dusk.value = t } }
}
