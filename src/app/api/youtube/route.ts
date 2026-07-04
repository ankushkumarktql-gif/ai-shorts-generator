import { NextResponse } from "next/server";
import { exec } from "child_process";
import path from "path";
import fs from "fs";

const pythonScript = path.join(process.cwd(), "python", "uploader", "auth.py");

function runAuthScript(args: string): Promise<any> {
  return new Promise((resolve) => {
    // Run the Python script with specified flags
    exec(`python "${pythonScript}" ${args}`, (error, stdout, stderr) => {
      if (error) {
        console.error(`[YouTube API Error] Exec failed: ${error.message}`);
        resolve({ connected: false, error: error.message });
        return;
      }
      
      try {
        const output = JSON.parse(stdout.trim());
        resolve(output);
      } catch (e) {
        console.error(`[YouTube API Error] Failed to parse JSON output: ${stdout}`);
        resolve({ connected: false, error: "Invalid response from authentication script." });
      }
    });
  });
}

export async function GET() {
  try {
    const result = await runAuthScript("--info");
    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ connected: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { action } = body;

    if (action === "reconnect") {
      // Runs the browser OAuth flow
      console.log("[YouTube API] Launching Google OAuth 2.0 browser authorization flow...");
      const result = await runAuthScript("--reconnect");
      return NextResponse.json(result);
    }

    return NextResponse.json({ success: false, error: "Invalid action request." }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ connected: false, error: error.message }, { status: 500 });
  }
}
