import { NextResponse } from "next/server"
import { adminProjects } from "@/lib/projects-api"
import { changeProjects, ProjectError, readLatestProjects, type GalleryProject } from "@/lib/projects-db"

export const dynamic = "force-dynamic"

export async function GET() {
  return adminProjects(async () => NextResponse.json(await readLatestProjects()))
}

export async function POST(req: Request) {
  return adminProjects(async () => {
    const body: GalleryProject = await req.json()
    const saved = await changeProjects(
      "Add project via admin panel",
      (projects) => {
        if (projects.some((p) => p.id === body.id)) {
          throw new ProjectError("A project with this title already exists.", 409)
        }
        return [...projects, body]
      },
      body,
    )
    return NextResponse.json(saved, { status: 201 })
  })
}
