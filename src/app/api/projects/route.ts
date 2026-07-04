import { NextResponse } from "next/server";
import path from "path";
import fs from "fs";

export async function GET() {
  try {
    const metadataFile = path.join(process.cwd(), "output", "metadata.json");
    let projects = [];

    if (fs.existsSync(metadataFile)) {
      const content = fs.readFileSync(metadataFile, "utf-8");
      try {
        projects = JSON.parse(content);
      } catch (e) {
        projects = [];
      }
    }

    return NextResponse.json({ success: true, projects });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ success: false, error: "Project ID is required." }, { status: 400 });
    }

    const metadataFile = path.join(process.cwd(), "output", "metadata.json");
    if (!fs.existsSync(metadataFile)) {
      return NextResponse.json({ success: false, error: "Metadata history file not found." }, { status: 404 });
    }

    const content = fs.readFileSync(metadataFile, "utf-8");
    let projects = JSON.parse(content);

    const projectToDelete = projects.find((p: any) => p.id === id);
    if (!projectToDelete) {
      return NextResponse.json({ success: false, error: "Project not found in metadata database." }, { status: 404 });
    }

    // Delete corresponding video file if it exists inside output folder
    if (projectToDelete.filename) {
      const videoPath = path.join(process.cwd(), "output", projectToDelete.filename);
      if (fs.existsSync(videoPath)) {
        try {
          fs.unlinkSync(videoPath);
        } catch (e) {
          console.error(`Failed to remove video file ${projectToDelete.filename}:`, e);
        }
      }
    }

    // Filter list
    const updatedProjects = projects.filter((p: any) => p.id !== id);
    fs.writeFileSync(metadataFile, JSON.stringify(updatedProjects, null, 2), "utf-8");

    return NextResponse.json({ success: true, message: "Project and files deleted successfully." });

  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
