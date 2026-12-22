export const THEME_KEY = "theme"
const BAR_COLORS = { dark: "#000000", light: "#ffffff" }

/** Runs before the page paints, so a visitor who chose light never sees a dark flash. */
export const THEME_SCRIPT = `try{if(localStorage.getItem("${THEME_KEY}")==="light"){document.documentElement.dataset.theme="light";document.querySelector('meta[name="theme-color"]').content="${BAR_COLORS.light}"}}catch(e){}`

export function toggleTheme() {
  const root = document.documentElement
  const next = root.dataset.theme === "light" ? "dark" : "light"
  const apply = () => {
    if (next === "light") root.dataset.theme = "light"
    else delete root.dataset.theme
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = BAR_COLORS[next]
  }
  try {
    localStorage.setItem(THEME_KEY, next)
  } catch {
    // Private browsing: the choice lasts until the page is closed
  }
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches
  if (document.startViewTransition && !calm) document.startViewTransition(apply)
  else apply()
}
