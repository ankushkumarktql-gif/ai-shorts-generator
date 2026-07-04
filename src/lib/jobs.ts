import fs from "fs";
import path from "path";
import { spawn, exec } from "child_process";

export interface ShortClip {
  id: string;
  title: string;
  score: number;
  filename: string;
  videoUrl: string;
  youtube_video_id?: string;
  youtubeUrl?: string;
  upload_status?: string;
}

export interface JobItem {
  id: string;
  source: string;
  isUrl: boolean;
  cropMode: string;
  status: "pending" | "downloading" | "transcribing" | "analyzing" | "rendering" | "uploading" | "completed" | "failed";
  progress: number;
  message: string;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  processingTimeSeconds?: number;
  pid?: number;
  shorts?: ShortClip[];
  error?: string;
  retryCount?: number;
}

const jobsPath = path.join(process.cwd(), "output", "jobs.json");
const lockFile = path.join(process.cwd(), "temp", "pipeline.lock");
const progressFile = path.join(process.cwd(), "temp", "progress.json");

let queueInterval: NodeJS.Timeout | null = null;

// Read all jobs from output/jobs.json
export function getJobs(): JobItem[] {
  if (!fs.existsSync(jobsPath)) {
    return [];
  }
  try {
    const content = fs.readFileSync(jobsPath, "utf-8");
    return JSON.parse(content);
  } catch (e) {
    return [];
  }
}

// Write jobs array to output/jobs.json
export function saveJobs(jobs: JobItem[]) {
  const dir = path.dirname(jobsPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(jobsPath, JSON.stringify(jobs, null, 2), "utf-8");
}

// Add a new job to the queue
export function addJob(source: string, isUrl: boolean, cropMode: string = "center"): JobItem {
  const jobs = getJobs();
  const newJob: JobItem = {
    id: `job-${Math.random().toString(36).substring(2, 9)}`,
    source,
    isUrl,
    cropMode,
    status: "pending",
    progress: 0,
    message: "Queued for processing...",
    createdAt: new Date().toISOString(),
    retryCount: 0
  };
  
  jobs.unshift(newJob); // Newest first
  saveJobs(jobs);
  
  // Start queue worker if not running
  startQueueWorker();
  
  return newJob;
}

// Cancel a job
export function cancelJob(id: string): boolean {
  const jobs = getJobs();
  const job = jobs.find((j) => j.id === id);
  if (!job) return false;
  
  if (job.status === "pending") {
    job.status = "failed";
    job.error = "Job cancelled by user.";
    job.completedAt = new Date().toISOString();
    saveJobs(jobs);
    return true;
  }
  
  // If actively running
  if (["downloading", "transcribing", "analyzing", "rendering", "uploading"].includes(job.status)) {
    // Kill the active process
    if (job.pid) {
      try {
        process.kill(job.pid, "SIGKILL");
      } catch (e) {
        // Fallback for Windows
        exec(`taskkill /F /PID ${job.pid}`);
      }
    }
    
    // Clear lock
    if (fs.existsSync(lockFile)) {
      try { fs.unlinkSync(lockFile); } catch (err) {}
    }
    
    job.status = "failed";
    job.progress = 0;
    job.error = "Job cancelled by user.";
    job.completedAt = new Date().toISOString();
    saveJobs(jobs);
    return true;
  }
  
  return false;
}

// Trigger immediate retry
export function retryJob(id: string): boolean {
  const jobs = getJobs();
  const job = jobs.find((j) => j.id === id);
  if (!job) return false;
  
  job.status = "pending";
  job.progress = 0;
  job.message = "Retrying job execution...";
  job.error = undefined;
  job.retryCount = (job.retryCount || 0) + 1;
  saveJobs(jobs);
  
  startQueueWorker();
  return true;
}

// Clear lock files and reset active process reference
function resetActiveLock(job: JobItem, errMessage: string) {
  if (fs.existsSync(lockFile)) {
    try { fs.unlinkSync(lockFile); } catch (e) {}
  }
  job.status = "failed";
  job.error = errMessage;
  job.completedAt = new Date().toISOString();
  if (job.startedAt) {
    job.processingTimeSeconds = Math.round((new Date(job.completedAt).getTime() - new Date(job.startedAt).getTime()) / 1000);
  }
}

// Map pipeline status to SaaS Job Queue status
function mapStatus(status: string): JobItem["status"] {
  const s = status.toLowerCase();
  if (s === "starting" || s === "downloading") return "downloading";
  if (s === "transcribing") return "transcribing";
  if (s === "analyzing") return "analyzing";
  if (s === "cutting" || s === "verticalizing" || s === "subtitling" || s === "burning" || s === "rendering") return "rendering";
  if (s === "uploading") return "uploading";
  if (s === "completed") return "completed";
  if (s === "failed") return "failed";
  return "pending";
}

// Run the queue loop
function processQueue() {
  const jobs = getJobs();
  
  // 1. Find if there is an active job running in Python
  const activeJob = jobs.find((j) => 
    ["downloading", "transcribing", "analyzing", "rendering", "uploading"].includes(j.status)
  );
  
  if (activeJob) {
    // Check if the process PID exists
    let processExists = false;
    if (activeJob.pid) {
      try {
        process.kill(activeJob.pid, 0);
        processExists = true;
      } catch (e: any) {
        processExists = e.code === "EPERM"; // EPERM means it exists but no signal permissions
      }
    }
    
    // Read the current progress from temp/progress.json
    if (fs.existsSync(progressFile)) {
      try {
        const progressRaw = fs.readFileSync(progressFile, "utf-8");
        const progressData = JSON.parse(progressRaw);
        
        activeJob.progress = progressData.progress || 0;
        activeJob.message = progressData.message || "";
        activeJob.status = mapStatus(progressData.status);
        
        if (progressData.status === "completed") {
          activeJob.completedAt = new Date().toISOString();
          if (activeJob.startedAt) {
            activeJob.processingTimeSeconds = Math.round((new Date(activeJob.completedAt).getTime() - new Date(activeJob.startedAt).getTime()) / 1000);
          }
          // Read generated shorts metadata for this job
          const metadataFile = path.join(process.cwd(), "output", "metadata.json");
          if (fs.existsSync(metadataFile)) {
            try {
              const metadataContent = fs.readFileSync(metadataFile, "utf-8");
              const metadata = JSON.parse(metadataContent);
              // Filter clips that match the completed timestamp or filename prefixes
              // We'll read the latest items generated within the active job's window
              activeJob.shorts = metadata.slice(-3).map((item: any) => ({
                id: item.id,
                title: item.title,
                score: item.score,
                filename: item.filename,
                videoUrl: item.videoUrl,
                youtube_video_id: item.youtube_video_id,
                youtubeUrl: item.youtubeUrl,
                upload_status: item.upload_status
              }));
            } catch (e) {}
          }
          resetActiveLock(activeJob, "");
          activeJob.status = "completed"; // Restore status after lock reset
        } else if (progressData.status === "failed") {
          resetActiveLock(activeJob, progressData.message || "Pipeline execution failed.");
        }
      } catch (e) {
        // progress.json read clash
      }
    }
    
    // Watchdog check: if PID is dead and status didn't finish properly
    if (!processExists && !["completed", "failed"].includes(activeJob.status)) {
      resetActiveLock(activeJob, "Pipeline process terminated unexpectedly.");
    }
    
    saveJobs(jobs);
    return;
  }
  
  // 2. If no job is active, look for the first pending job
  // (We process jobs sequentially to protect GPU/CPU from heavy parallel rendering loads)
  const pendingJob = [...jobs].reverse().find((j) => j.status === "pending");
  
  if (pendingJob) {
    console.log(`[QueueWorker] Spawning main.py for pending job ${pendingJob.id}...`);
    
    // Clear old progress / lock
    if (fs.existsSync(lockFile)) {
      try { fs.unlinkSync(lockFile); } catch (e) {}
    }
    
    const initialProgress = {
      progress: 0,
      status: "starting",
      message: "Initializing background worker process...",
      timestamp: new Date().toISOString()
    };
    try {
      const tempDir = path.dirname(progressFile);
      if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
      fs.writeFileSync(progressFile, JSON.stringify(initialProgress, null, 2));
    } catch (e) {}
    
    // Spawn Python Process
    const scriptPath = path.join(process.cwd(), "python", "agent", "main.py");
    const args = pendingJob.isUrl ? ["--url", pendingJob.source] : ["--file", pendingJob.source];
    
    const child = spawn("python", [scriptPath, ...args], {
      detached: true,
      stdio: "ignore"
    });
    
    pendingJob.status = "downloading";
    pendingJob.progress = 5;
    pendingJob.startedAt = new Date().toISOString();
    pendingJob.pid = child.pid;
    
    if (child.pid) {
      fs.writeFileSync(lockFile, child.pid.toString(), "utf-8");
    }
    
    child.unref();
    saveJobs(jobs);
  }
}

// Start queue Worker loop
export function startQueueWorker() {
  if (queueInterval) return;
  console.log("[QueueWorker] Initializing SaaS Job Queue Worker (polling 3s)...");
  
  processQueue();
  queueInterval = setInterval(() => {
    processQueue();
  }, 3000);
}

// Stop queue Worker loop
export function stopQueueWorker() {
  if (queueInterval) {
    clearInterval(queueInterval);
    queueInterval = null;
    console.log("[QueueWorker] Queue worker stopped.");
  }
}

// Calculate Dashboard Stats
export function getStats() {
  const jobs = getJobs();
  
  const total = jobs.length;
  const completed = jobs.filter((j) => j.status === "completed").length;
  const failed = jobs.filter((j) => j.status === "failed").length;
  const processing = jobs.filter((j) => 
    ["downloading", "transcribing", "analyzing", "rendering", "uploading"].includes(j.status)
  ).length;
  
  // Count successfully uploaded shorts inside completed jobs
  let uploaded = 0;
  jobs.forEach((j) => {
    if (j.shorts) {
      j.shorts.forEach((s) => {
        if (s.youtubeUrl || s.youtube_video_id) {
          uploaded += 1;
        }
      });
    }
  });
  
  // Average processing time of completed jobs
  const completedJobs = jobs.filter((j) => j.status === "completed" && j.processingTimeSeconds);
  const avgProcessingTime = completedJobs.length
    ? Math.round(completedJobs.reduce((acc, j) => acc + (j.processingTimeSeconds || 0), 0) / completedJobs.length)
    : 0;
    
  return {
    total,
    completed,
    failed,
    uploaded,
    processing,
    avgProcessingTime
  };
}
