import { NextResponse } from "next/server"
import { isAdmin } from "@/lib/admin-auth"
import { readProjects, writeProjects, type GalleryProject } from "@/lib/projects-db"

export const dynamic = "force-dynamic"

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  return NextResponse.json(await readProjects())
}

export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const body: GalleryProject = await req.json()
  const projects = await readProjects()

  if (projects.find((p) => p.id === body.id)) {
    return NextResponse.json({ error: "ID already exists" }, { status: 409 })
  }

  projects.push(body)
  await writeProjects(projects)
  return NextResponse.json(body, { status: 201 })
}
