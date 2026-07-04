import { NextResponse } from "next/server";
import path from "path";
import fs from "fs";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const filename = searchParams.get("filename");
    
    if (!filename) {
      return new Response("Filename is required", { status: 400 });
    }

    // Secure traversal checks
    const safeFilename = path.basename(filename);
    const filePath = path.join(process.cwd(), "output", safeFilename);

    if (!fs.existsSync(filePath)) {
      return new Response("Requested video file not found.", { status: 404 });
    }

    const stat = fs.statSync(filePath);
    const file = fs.readFileSync(filePath);

    return new Response(file, {
      headers: {
        "Content-Type": "video/mp4",
        "Content-Length": stat.size.toString(),
        "Content-Disposition": `inline; filename="${safeFilename}"`
      }
    });

  } catch (error: any) {
    return new Response(`Error serving asset: ${error.message}`, { status: 500 });
  }
}
