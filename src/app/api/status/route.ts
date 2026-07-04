import { NextResponse } from "next/server";
import { exec } from "child_process";
import path from "path";
import fs from "fs";
import { getJobs, getStats, cancelJob, retryJob, startQueueWorker } from "@/lib/jobs";

export async function GET(request: Request) {
  try {
    // Start background queue worker if not already running
    startQueueWorker();

    const { searchParams } = new URL(request.url);
    const jobId = searchParams.get("id");

    const tempDir = path.join(process.cwd(), "temp");
    const logFile = path.join(process.cwd(), "logs", "pipeline.log");
    const lockFile = path.join(tempDir, "pipeline.lock");
    const progressFile = path.join(tempDir, "progress.json");

    const jobs = getJobs();
    const stats = getStats();

    // If query by specific Job ID
    if (jobId) {
      const job = jobs.find((j) => j.id === jobId);
      if (!job) {
        return NextResponse.json({ success: false, error: "Job not found." }, { status: 404 });
      }
      return NextResponse.json({ success: true, job });
    }

    // Default status polling (for dashboard/generate pages)
    let progressData = {
      progress: 0,
      status: "idle",
      message: "Awaiting video input trigger...",
      timestamp: new Date().toISOString()
    };

    if (fs.existsSync(progressFile)) {
      try {
        const fileContent = fs.readFileSync(progressFile, "utf-8");
        progressData = JSON.parse(fileContent);
      } catch (e) {}
    }

    const isLocked = fs.existsSync(lockFile);

    // Read last 50 lines of logs
    let recentLogs: string[] = [];
    if (fs.existsSync(logFile)) {
      const logs = fs.readFileSync(logFile, "utf-8");
      const lines = logs.split("\n").filter(line => line.trim().length > 0);
      recentLogs = lines.slice(-50);
    }

    // Parse latest download metrics
    let parsedPercent: string | null = null;
    let parsedSpeed: string | null = null;
    let parsedEta: string | null = null;
    for (let i = recentLogs.length - 1; i >= 0; i--) {
      const l = recentLogs[i];
      if (l.includes("[DOWNLOAD_PROGRESS]")) {
        const m = l.match(/Percent:\s*([^|]+)\|\s*Speed:\s*([^|]+)\|\s*ETA:\s*(.+)$/);
        if (m) {
          parsedPercent = m[1].trim();
          parsedSpeed = m[2].trim();
          parsedEta = m[3].trim();
          break;
        }
      }
    }

    let elapsedSeconds = 0;
    try {
      if (progressData && progressData.timestamp) {
        elapsedSeconds = Math.floor((Date.now() - new Date(progressData.timestamp).getTime()) / 1000);
      }
    } catch (e) {}

    let displayMessage = progressData.message || "";
    if ((parsedPercent !== null) && (displayMessage.toLowerCase().includes("no active") || displayMessage.toLowerCase().includes("awaiting"))) {
      displayMessage = "Downloading...";
    }

    // Query NVIDIA GPU name dynamically
    let gpuName = "RTX 3050";
    try {
      const { execSync } = require("child_process");
      const output = execSync("nvidia-smi --query-gpu=name --format=csv,noheader", { encoding: "utf-8" });
      if (output) {
        gpuName = output.trim().split("\n")[0].replace("NVIDIA ", "").replace("GeForce ", "");
      }
    } catch (e) {}

    let whisperDevice = "GPU";
    let ffmpegDevice = "GPU";
    let accelerationStatus = "GPU Accelerated";

    // Dynamic runtime fallback checks based on log trace
    for (const line of recentLogs) {
      if (line.includes("Falling back to CPU") || line.includes("failed on CPU")) {
        whisperDevice = "CPU";
      }
      if (line.includes("Falling back to libx264") || line.includes("libx264")) {
        ffmpegDevice = "CPU";
      }
    }

    if (whisperDevice === "CPU" && ffmpegDevice === "CPU") {
      accelerationStatus = "Standard (CPU)";
    } else if (whisperDevice === "CPU" || ffmpegDevice === "CPU") {
      accelerationStatus = "Partial Acceleration";
    }

    return NextResponse.json({
      success: true,
      active: isLocked,
      status: progressData.status,
      progress: progressData.progress,
      message: displayMessage,
      logs: recentLogs,
      currentStage: progressData.status,
      elapsedTimeSeconds: elapsedSeconds,
      eta: parsedEta,
      currentSpeed: parsedSpeed,
      downloadPercent: parsedPercent,
      jobs,
      stats,
      gpuInfo: {
        device: `GPU (${gpuName})`,
        whisper: whisperDevice,
        ffmpeg: ffmpegDevice,
        status: accelerationStatus
      }
    });

  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { action, id } = body;

    // Retry action
    if (action === "retry" && id) {
      const success = retryJob(id);
      return NextResponse.json({ success, message: "Job retry triggered." });
    }

    // Cancel action
    if (id) {
      const success = cancelJob(id);
      return NextResponse.json({ success, message: "Job cancelled successfully." });
    }

    // Fallback: kill current running lock process (cancel current active)
    const tempDir = path.join(process.cwd(), "temp");
    const lockFile = path.join(tempDir, "pipeline.lock");
    const progressFile = path.join(tempDir, "progress.json");

    let pid: number | null = null;
    if (fs.existsSync(lockFile)) {
      try {
        const pidStr = fs.readFileSync(lockFile, "utf-8").trim();
        pid = parseInt(pidStr, 10);
      } catch (e) {}
    }

    if (pid && !isNaN(pid)) {
      try {
        process.kill(pid, "SIGKILL");
      } catch (err: any) {
        exec(`taskkill /F /PID ${pid}`);
      }
    }

    if (fs.existsSync(lockFile)) {
      fs.unlinkSync(lockFile);
    }

    const cancelState = {
      progress: 0,
      status: "failed",
      message: "Job execution cancelled by user.",
      timestamp: new Date().toISOString()
    };
    fs.writeFileSync(progressFile, JSON.stringify(cancelState, null, 2));

    return NextResponse.json({
      success: true,
      message: "Generation process cancelled successfully."
    });

  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
