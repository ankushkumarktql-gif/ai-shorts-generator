import { NextResponse } from "next/server";
import path from "path";
import fs from "fs";

const settingsFile = path.join(process.cwd(), "output", "scheduler_settings.json");

export async function GET() {
  try {
    let slots = ["04:00 AM", "07:00 PM", "11:00 PM"];
    
    if (fs.existsSync(settingsFile)) {
      try {
        const content = fs.readFileSync(settingsFile, "utf-8");
        const data = JSON.parse(content);
        if (data && Array.isArray(data.slots)) {
          slots = data.slots;
        }
      } catch (e) {
        console.error("Failed to parse scheduler settings:", e);
      }
    }
    
    return NextResponse.json({ success: true, slots });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { slots } = body;
    
    if (!slots || !Array.isArray(slots)) {
      return NextResponse.json({ success: false, error: "Slots array is required." }, { status: 400 });
    }
    
    // Ensure output directory exists
    const dir = path.dirname(settingsFile);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    
    fs.writeFileSync(settingsFile, JSON.stringify({ slots }, null, 2), "utf-8");
    
    return NextResponse.json({ success: true, slots });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
