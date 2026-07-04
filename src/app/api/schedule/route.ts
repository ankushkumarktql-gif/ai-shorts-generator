import { NextResponse } from "next/server";
import { startScheduler, stopScheduler, ScheduleItem } from "@/lib/scheduler";
import path from "path";
import fs from "fs";

function updateMetadataScheduleTime(shortId: string, scheduledTime: string | null) {
  try {
    const metadataPath = path.join(process.cwd(), "output", "metadata.json");
    if (fs.existsSync(metadataPath)) {
      const content = fs.readFileSync(metadataPath, "utf-8");
      const metadata = JSON.parse(content);
      if (Array.isArray(metadata)) {
        let changed = false;
        for (const item of metadata) {
          if (item.id === shortId) {
            item.scheduled_publish_time = scheduledTime || undefined;
            if (scheduledTime) {
              item.upload_status = "scheduled";
            } else {
              item.upload_status = "pending";
            }
            changed = true;
            break;
          }
        }
        if (changed) {
          fs.writeFileSync(metadataPath, JSON.stringify(metadata, null, 2), "utf-8");
        }
      }
    }
  } catch (e) {
    console.error("Failed to update schedule time in metadata.json:", e);
  }
}

export async function GET() {
  try {
    // Self-start background queue polling loop on first GET request
    startScheduler();

    const schedulesPath = path.join(process.cwd(), "output", "schedules.json");
    let schedules: ScheduleItem[] = [];

    if (fs.existsSync(schedulesPath)) {
      const content = fs.readFileSync(schedulesPath, "utf-8");
      try {
        schedules = JSON.parse(content);
      } catch (e) {
        schedules = [];
      }
    }

    return NextResponse.json({ success: true, schedules });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

function solveConflicts(candidateTime: string, existingSchedules: ScheduleItem[], ignoreId?: string): string {
  let time = new Date(candidateTime);
  const minBufferMs = 3600 * 1000; // 1 hour spacing
  let conflictFound = true;
  
  while (conflictFound) {
    conflictFound = false;
    for (const item of existingSchedules) {
      if (item.id === ignoreId || item.status === "completed" || item.status === "failed") continue;
      
      const itemTime = new Date(item.scheduledTime);
      const diff = Math.abs(time.getTime() - itemTime.getTime());
      
      if (diff < minBufferMs) {
        // Push candidate forward by 1 hour
        time = new Date(time.getTime() + minBufferMs);
        conflictFound = true;
        break; // Re-check all items with the new time
      }
    }
  }
  
  return time.toISOString();
}

export async function POST(request: Request) {
  try {
    startScheduler();
    const body = await request.json();
    const { items, id, shortId, title, description, filename, scheduledTime } = body;

    const schedulesPath = path.join(process.cwd(), "output", "schedules.json");
    const schedulesDir = path.dirname(schedulesPath);
    if (!fs.existsSync(schedulesDir)) {
      fs.mkdirSync(schedulesDir, { recursive: true });
    }

    let schedules: ScheduleItem[] = [];
    if (fs.existsSync(schedulesPath)) {
      const content = fs.readFileSync(schedulesPath, "utf-8");
      try {
        schedules = JSON.parse(content);
      } catch (e) {
        schedules = [];
      }
    }

    if (items && Array.isArray(items)) {
      // Bulk Scheduling Mode
      const addedItems: ScheduleItem[] = [];
      for (const item of items) {
        if (!item.shortId || !item.title || !item.filename || !item.scheduledTime) {
          continue;
        }

        // Apply smart conflict solver to check and adjust candidate scheduled time
        const cleanTime = solveConflicts(item.scheduledTime, [...schedules, ...addedItems]);

        const newItem: ScheduleItem = {
          id: `sched-${Math.random().toString(36).substring(2, 9)}`,
          shortId: item.shortId,
          title: item.title,
          description: item.description || "",
          filename: item.filename,
          scheduledTime: cleanTime,
          status: "pending",
          progress: 0
        };
        addedItems.push(newItem);
        updateMetadataScheduleTime(item.shortId, cleanTime);
      }

      schedules = [...schedules, ...addedItems];
      fs.writeFileSync(schedulesPath, JSON.stringify(schedules, null, 2), "utf-8");
      return NextResponse.json({ success: true, count: addedItems.length, schedules: addedItems });
    }

    // Single Scheduling Mode (backward compatible)
    if (!shortId || !title || !filename || !scheduledTime) {
      return NextResponse.json(
        { success: false, error: "Missing required scheduling parameters." },
        { status: 400 }
      );
    }

    let savedItem: ScheduleItem;

    if (id) {
      // Edit/Update Mode
      const index = schedules.findIndex((s) => s.id === id);
      if (index === -1) {
        return NextResponse.json({ success: false, error: "Schedule not found." }, { status: 404 });
      }
      
      const cleanTime = solveConflicts(scheduledTime, schedules, id);
      schedules[index] = {
        ...schedules[index],
        title,
        description,
        scheduledTime: cleanTime,
        status: "pending",
        progress: 0,
        error: undefined
      };
      savedItem = schedules[index];
      updateMetadataScheduleTime(shortId, cleanTime);
    } else {
      // Create/Insert Mode
      const cleanTime = solveConflicts(scheduledTime, schedules);
      const newSchedule: ScheduleItem = {
        id: `sched-${Math.random().toString(36).substring(2, 9)}`,
        shortId,
        title,
        description,
        filename,
        scheduledTime: cleanTime,
        status: "pending",
        progress: 0
      };
      schedules.push(newSchedule);
      savedItem = newSchedule;
      updateMetadataScheduleTime(shortId, cleanTime);
    }

    fs.writeFileSync(schedulesPath, JSON.stringify(schedules, null, 2), "utf-8");
    return NextResponse.json({ success: true, schedule: savedItem });

  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    
    if (!id) {
      return NextResponse.json({ success: false, error: "Schedule ID parameter is required." }, { status: 400 });
    }

    const schedulesPath = path.join(process.cwd(), "output", "schedules.json");
    if (!fs.existsSync(schedulesPath)) {
      return NextResponse.json({ success: false, error: "Schedules file not found." }, { status: 404 });
    }

    const content = fs.readFileSync(schedulesPath, "utf-8");
    let schedules: ScheduleItem[] = JSON.parse(content);

    const target = schedules.find((s) => s.id === id);
    if (target) {
      updateMetadataScheduleTime(target.shortId, null);
    }

    const updatedSchedules = schedules.filter((s) => s.id !== id);
    fs.writeFileSync(schedulesPath, JSON.stringify(updatedSchedules, null, 2), "utf-8");

    return NextResponse.json({ success: true, message: "Scheduled upload successfully cancelled." });

  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
