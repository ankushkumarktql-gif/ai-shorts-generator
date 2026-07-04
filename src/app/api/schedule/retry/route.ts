import { NextResponse } from "next/server";
import { ScheduleItem } from "@/lib/scheduler";
import path from "path";
import fs from "fs";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { id } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: "Schedule ID parameter is required." }, { status: 400 });
    }

    const schedulesPath = path.join(process.cwd(), "output", "schedules.json");
    if (!fs.existsSync(schedulesPath)) {
      return NextResponse.json({ success: false, error: "Schedules file not found." }, { status: 404 });
    }

    const content = fs.readFileSync(schedulesPath, "utf-8");
    let schedules: ScheduleItem[] = JSON.parse(content);

    const index = schedules.findIndex((s) => s.id === id);
    if (index === -1) {
      return NextResponse.json({ success: false, error: "Schedule not found." }, { status: 404 });
    }

    // Reset failed schedule back to pending to trigger retry upload immediately
    schedules[index] = {
      ...schedules[index],
      status: "pending",
      progress: 0,
      error: undefined,
      scheduledTime: new Date(Date.now() - 5000).toISOString() // Set schedule slightly in the past to trigger instantly
    };

    fs.writeFileSync(schedulesPath, JSON.stringify(schedules, null, 2), "utf-8");

    return NextResponse.json({ success: true, schedule: schedules[index] });

  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
