import { NextResponse } from "next/server"
import { isAdmin } from "@/lib/admin-auth"
import { ProjectError } from "@/lib/projects-db"

/** Runs an admin-only projects request and turns failures into messages the panel can show. */
export async function adminProjects(run: () => Promise<NextResponse>): Promise<NextResponse> {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  try {
    return await run()
  } catch (error) {
    if (error instanceof ProjectError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error("Projects request failed", error)
    return NextResponse.json({ error: "Could not reach the project storage. Nothing was changed." }, { status: 502 })
  }
}
