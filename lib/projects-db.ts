import { createHash } from "crypto"
import { mkdirSync, readFileSync, writeFileSync } from "fs"
import { dirname, join } from "path"

export type GalleryProject = {
  id: string
  title: string
  location: string
  city: string
  category: "residential" | "commercial" | "multifamily" | "gutters" | "renovation"
  image: string
  imageX: number
  imageY: number
  material: string
  type: string
  year: number
  featured: boolean
}

/** An error whose message can be shown to the person using the admin panel. */
export class ProjectError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

const DB_FILE = "data/projects.json"
const GITHUB_API = "https://api.github.com/repos/withnoname0912/StreamlineExteriors"
const BRANCH = "main"
const COMMIT_ATTEMPTS = 3

/** The projects this deployment was built with. Used by the public pages. */
export function readPublishedProjects(): GalleryProject[] {
  return JSON.parse(readFileSync(join(process.cwd(), "data", "projects.json"), "utf-8"))
}

async function github(path: string, init?: { method: string; body: unknown }) {
  const res = await fetch(`${GITHUB_API}${path}`, {
    method: init?.method ?? "GET",
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
    },
    body: init ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  })
  if (!res.ok) {
    console.error(`GitHub ${init?.method ?? "GET"} ${path} failed: ${res.status}`)
    throw Object.assign(new Error("GitHub request failed"), { status: res.status })
  }
  return res.json()
}

async function readAt(commit: string): Promise<GalleryProject[]> {
  const file = await github(`/contents/${DB_FILE}?ref=${commit}`)
  return JSON.parse(Buffer.from(file.content, "base64").toString("utf-8"))
}

async function latestCommit(): Promise<string> {
  return (await github(`/git/ref/heads/${BRANCH}`)).object.sha
}

/** The newest saved projects, including changes the live site has not picked up yet. */
export async function readLatestProjects(): Promise<GalleryProject[]> {
  if (!process.env.GITHUB_TOKEN) return readPublishedProjects()
  return readAt(await latestCommit())
}

type ImageFile = { path: string; data: Buffer }

/** The admin form sends a new photo as a data URL. Store it as a normal image file. */
function extractImage(project: GalleryProject): { project: GalleryProject; file?: ImageFile } {
  if (/^\/images\/[^?#]+$/.test(project.image)) return { project }
  const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(project.image)
  if (!match || !/^[a-z0-9-]{1,80}$/.test(project.id)) {
    throw new ProjectError("That photo could not be read. Try another file.", 400)
  }
  const data = Buffer.from(match[1], "base64")
  const hash = createHash("sha256").update(data).digest("hex").slice(0, 8)
  const image = `/images/projects/uploads/${project.id}-${hash}.jpg`
  return { project: { ...project, image }, file: { path: `public${image}`, data } }
}

/**
 * Applies a change to the newest saved projects. Returns the saved project.
 * The list and any new photo go into one commit, so the site rebuilds once.
 */
export async function changeProjects(
  message: string,
  change: (projects: GalleryProject[]) => GalleryProject[],
  changed?: GalleryProject,
): Promise<GalleryProject | undefined> {
  const { project, file } = changed ? extractImage(changed) : {}
  const apply = (current: GalleryProject[]) =>
    JSON.stringify(change(current).map((p) => (project && p.id === project.id ? project : p)), null, 2)

  // Local development: write straight to disk
  if (!process.env.GITHUB_TOKEN) {
    const json = apply(readPublishedProjects())
    if (file) {
      const target = join(process.cwd(), "public", "images", "projects", "uploads", file.path.split("/").pop()!)
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, file.data)
    }
    writeFileSync(join(process.cwd(), "data", "projects.json"), json)
    return project
  }

  const tree: { path: string; mode: string; type: string; content?: string; sha?: string }[] = []
  if (file) {
    const blob = await github("/git/blobs", {
      method: "POST",
      body: { content: file.data.toString("base64"), encoding: "base64" },
    })
    tree.push({ path: file.path, mode: "100644", type: "blob", sha: blob.sha })
  }

  for (let attempt = 1; ; attempt++) {
    const parent = await latestCommit()
    const content = apply(await readAt(parent))
    const base = await github(`/git/commits/${parent}`)
    const newTree = await github("/git/trees", {
      method: "POST",
      body: {
        base_tree: base.tree.sha,
        tree: [...tree, { path: DB_FILE, mode: "100644", type: "blob", content }],
      },
    })
    const commit = await github("/git/commits", {
      method: "POST",
      body: { message, tree: newTree.sha, parents: [parent] },
    })
    try {
      await github(`/git/refs/heads/${BRANCH}`, { method: "PATCH", body: { sha: commit.sha, force: false } })
      return project
    } catch (error) {
      // Someone else saved in between: start again from their version
      if ((error as { status?: number }).status !== 422 || attempt >= COMMIT_ATTEMPTS) throw error
    }
  }
}
