import { spawn } from "child_process";
import path from "path";
import fs from "fs";

let schedulerInterval: NodeJS.Timeout | null = null;

export interface ScheduleItem {
  id: string;
  shortId: string;
  title: string;
  description: string;
  filename: string;
  scheduledTime: string; // ISO string
  status: "pending" | "uploading" | "completed" | "failed";
  progress: number;
  error?: string;
  uploadedAt?: string;
  retryCount?: number;
}

export function startScheduler() {
  if (schedulerInterval) return;

  console.log("[Scheduler] Initializing YouTube Upload background scheduler (interval 20s)...");
  
  // Run check immediately on start
  checkSchedules();

  // Polling every 20 seconds
  schedulerInterval = setInterval(() => {
    checkSchedules();
  }, 20000);
}

export function stopScheduler() {
  if (schedulerInterval) {
    clearInterval(schedulerInterval);
    schedulerInterval = null;
    console.log("[Scheduler] Background scheduler stopped.");
  }
}

function checkSchedules() {
  try {
    const schedulesPath = path.join(process.cwd(), "output", "schedules.json");
    if (!fs.existsSync(schedulesPath)) return;

    const fileContent = fs.readFileSync(schedulesPath, "utf-8");
    let schedules: ScheduleItem[] = [];
    try {
      schedules = JSON.parse(fileContent);
    } catch (e) {
      return;
    }

    const now = new Date();
    let changed = false;

    for (const schedule of schedules) {
      // Automatic Rescheduling on Failure: retry up to 3 times, pushing 2 hours into the future
      if (schedule.status === "failed" && (schedule.retryCount || 0) < 3) {
        const nextAttempt = (schedule.retryCount || 0) + 1;
        console.log(`[Scheduler] Auto-rescheduling failed upload job ${schedule.id} (${schedule.title}) -> Attempt ${nextAttempt}/3`);
        
        schedule.status = "pending";
        schedule.progress = 0;
        schedule.retryCount = nextAttempt;
        schedule.error = undefined;
        // Reschedule 2 hours in the future
        schedule.scheduledTime = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
        changed = true;
      }

      // If pending and time is past due
      if (schedule.status === "pending" && new Date(schedule.scheduledTime) <= now) {
        console.log(`[Scheduler] Triggering upload for scheduled job: ${schedule.id} (${schedule.title})`);
        
        // Immediately mark as uploading to prevent duplicate triggers in next intervals
        schedule.status = "uploading";
        schedule.progress = 5;
        changed = true;

        triggerUpload(schedule);
      }
    }

    if (changed) {
      fs.writeFileSync(schedulesPath, JSON.stringify(schedules, null, 2), "utf-8");
    }
  } catch (error) {
    console.error("[Scheduler Error] Failed in check cycle:", error);
  }
}

function triggerUpload(schedule: ScheduleItem) {
  try {
    const scriptPath = path.join(process.cwd(), "python", "uploader", "youtube.py");
    const videoPath = path.join(process.cwd(), "output", schedule.filename);

    const args = [
      scriptPath,
      "--file", videoPath,
      "--title", schedule.title,
      "--desc", schedule.description || "Uploaded automatically using AI Shorts Generator.",
      "--schedule-id", schedule.id
    ];

    console.log(`[Scheduler] Spawning python uploader child process for schedule ID: ${schedule.id}`);
    
    // Spawn python uploader process in background
    const child = spawn("python", args, {
      detached: true,
      stdio: "ignore"
    });

    child.unref();

  } catch (error: any) {
    console.error(`[Scheduler Error] Failed to launch upload script for schedule ${schedule.id}:`, error);
    
    // Reset schedule to failed in database
    markScheduleAsFailed(schedule.id, error.message);
  }
}

function markScheduleAsFailed(id: string, errorMsg: string) {
  try {
    const schedulesPath = path.join(process.cwd(), "output", "schedules.json");
    if (!fs.existsSync(schedulesPath)) return;

    const content = fs.readFileSync(schedulesPath, "utf-8");
    const schedules = JSON.parse(content);

    for (const s of schedules) {
      if (s.id === id) {
        s.status = "failed";
        s.progress = 100;
        s.error = errorMsg;
        break;
      }
    }

    fs.writeFileSync(schedulesPath, JSON.stringify(schedules, null, 2), "utf-8");
  } catch (e) {
    console.error("[Scheduler Error] Failed to write failure state:", e);
  }
}
