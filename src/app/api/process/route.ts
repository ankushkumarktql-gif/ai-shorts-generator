import { NextResponse } from "next/server";
import path from "path";
import fs from "fs";
import { addJob, startQueueWorker } from "@/lib/jobs";

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get("content-type") || "";
    
    let sourceArg = "";
    let isUrl = false;

    // Check if the request is multipart (file upload) or JSON (YouTube URL)
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("video") as File;
      if (!file) {
        return NextResponse.json({ success: false, error: "No video file uploaded." }, { status: 400 });
      }

      // Ensure temp directory exists
      const tempDir = path.join(process.cwd(), "temp");
      if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
      }

      const inputPath = path.join(tempDir, `uploaded_${Date.now()}.mp4`);
      const buffer = Buffer.from(await file.arrayBuffer());
      fs.writeFileSync(inputPath, buffer);
      
      sourceArg = inputPath;
      isUrl = false;
      
    } else {
      const body = await request.json();
      const url = body.url;
      if (!url) {
        return NextResponse.json({ success: false, error: "YouTube URL is required." }, { status: 400 });
      }
      sourceArg = url;
      isUrl = true;
    }

    // Add job to the background queue
    const job = addJob(sourceArg, isUrl, "center");
    startQueueWorker();

    return NextResponse.json({
      success: true,
      message: "Generation job queued successfully.",
      jobId: job.id
    });

  } catch (error: any) {
    console.error("Error starting process:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
