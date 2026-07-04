import { NextResponse } from "next/server";
import { execSync } from "child_process";
import path from "path";
import fs from "fs";

export async function GET() {
  try {
    const outputDir = path.join(process.cwd(), "output");
    
    // Check if output directory contains any MP4 files
    if (!fs.existsSync(outputDir)) {
      return new Response("No generated files available to download.", { status: 404 });
    }

    const files = fs.readdirSync(outputDir).filter(f => f.endsWith(".mp4"));
    if (files.length === 0) {
      return new Response("No generated shorts files found to bundle.", { status: 404 });
    }

    const zipPath = path.join(outputDir, "all_shorts.zip");
    if (fs.existsSync(zipPath)) {
      fs.unlinkSync(zipPath);
    }

    // Use native Windows PowerShell command to compress files without external node package dependencies
    const cmd = `powershell.exe -Command "Compress-Archive -Path '${path.join(outputDir, "*.mp4")}' -DestinationPath '${zipPath}' -Force"`;
    
    try {
      execSync(cmd);
    } catch (e: any) {
      console.error("Compression command failed:", e);
      return new Response(`Failed to compress files: ${e.message}`, { status: 500 });
    }

    if (!fs.existsSync(zipPath)) {
      return new Response("Failed to generate ZIP archive file.", { status: 500 });
    }

    const fileContent = fs.readFileSync(zipPath);
    const stat = fs.statSync(zipPath);

    // Clean up ZIP from filesystem after reading it into memory
    try {
      fs.unlinkSync(zipPath);
    } catch (e) {
      // ignore
    }

    return new Response(fileContent, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Length": stat.size.toString(),
        "Content-Disposition": "attachment; filename=\"all_generated_shorts.zip\""
      }
    });

  } catch (error: any) {
    return new Response(`Compression system error: ${error.message}`, { status: 500 });
  }
}
