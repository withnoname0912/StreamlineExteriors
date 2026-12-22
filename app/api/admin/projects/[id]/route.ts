import { NextResponse } from "next/server"
import { adminProjects } from "@/lib/projects-api"
import { changeProjects, ProjectError, type GalleryProject } from "@/lib/projects-db"

export const dynamic = "force-dynamic"

type Context = { params: Promise<{ id: string }> }

function requireProject(projects: GalleryProject[], id: string) {
  if (!projects.some((p) => p.id === id)) throw new ProjectError("This project no longer exists.", 404)
}

export async function PUT(req: Request, { params }: Context) {
  return adminProjects(async () => {
    const { id } = await params
    const body: GalleryProject = { ...(await req.json()), id }
    const saved = await changeProjects(
      "Update project via admin panel",
      (projects) => {
        requireProject(projects, id)
        return projects.map((p) => (p.id === id ? body : p))
      },
      body,
    )
    return NextResponse.json(saved)
  })
}

export async function DELETE(_req: Request, { params }: Context) {
  return adminProjects(async () => {
    const { id } = await params
    await changeProjects("Delete project via admin panel", (projects) => {
      requireProject(projects, id)
      return projects.filter((p) => p.id !== id)
    })
    return NextResponse.json({ ok: true })
  })
}
