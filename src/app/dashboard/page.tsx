"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Sparkles,
  Video,
  Play,
  TrendingUp,
  Clock,
  Plus,
  Tv,
  Users,
  ChevronRight,
  ExternalLink,
  RefreshCw,
  XCircle,
  CheckCircle2,
  ShieldAlert,
  Loader,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Sidebar } from "@/components/layout/sidebar";
import { Navbar } from "@/components/layout/navbar";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";

interface ProjectItem {
  id: string;
  title: string;
  duration: string;
  score: number;
  filename: string;
  videoUrl: string;
  youtube_video_id?: string;
  youtubeUrl?: string;
  upload_status?: string;
  timestamp: string;
}

export default function DashboardPage() {
  const router = useRouter();
  const { showToast } = useToast();
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [schedules, setSchedules] = useState<any[]>([]);
  
  // Hydration state guard
  const [hasHydrated, setHasHydrated] = useState(false);
  
  // GPU Hardware Status State
  const [hardware, setHardware] = useState({
    device: "GPU (RTX 3050)",
    whisper: "GPU",
    ffmpeg: "GPU",
    status: "GPU Accelerated"
  });
  
  // Job Queue Stats
  const [stats, setStats] = useState({
    total: 0,
    completed: 0,
    failed: 0,
    uploaded: 0,
    processing: 0,
    avgProcessingTime: 0
  });

  const [activeJobs, setActiveJobs] = useState<any[]>([]);

  const fetchDashboardData = async () => {
    try {
      // 1. Fetch completed shorts
      const projRes = await fetch("/api/projects");
      const projData = await projRes.json();
      if (projData.success) {
        setProjects(projData.projects || []);
      }

      // 2. Fetch schedules
      const schedRes = await fetch("/api/schedule");
      const schedData = await schedRes.json();
      if (schedData.success) {
        setSchedules(schedData.schedules || []);
      }

      // 3. Fetch Job Queue stats and active jobs
      const statusRes = await fetch("/api/status");
      const statusData = await statusRes.json();
      if (statusData.success) {
        if (statusData.stats) {
          setStats(statusData.stats);
        }
        if (statusData.jobs) {
          setActiveJobs(statusData.jobs.slice(0, 5) || []);
        }
        if (statusData.gpuInfo) {
          setHardware(statusData.gpuInfo);
        }
      }
    } catch (e) {
      console.error("Dashboard auto-refresh failed", e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    setHasHydrated(true);
    fetchDashboardData();
    // Auto-refresh Dashboard status and lists every 4 seconds
    const interval = setInterval(fetchDashboardData, 4000);
    return () => clearInterval(interval);
  }, []);

  const handleCancelSchedule = async (id: string) => {
    try {
      const res = await fetch(`/api/schedule?id=${id}`, { method: "DELETE" });
      const data = await res.json();
      if (data.success) {
        showToast("Publish schedule cancelled successfully.", "success");
        fetchDashboardData();
      } else {
        showToast(data.error || "Failed to cancel schedule.", "error");
      }
    } catch (err) {
      showToast("Network error cancelling schedule.", "error");
    }
  };

  const handleRetrySchedule = async (id: string) => {
    try {
      const res = await fetch("/api/schedule/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id })
      });
      const data = await res.json();
      if (data.success) {
        showToast("Publish retry triggered immediately!", "success");
        fetchDashboardData();
      } else {
        showToast(data.error || "Failed to trigger retry.", "error");
      }
    } catch (err) {
      showToast("Network error triggering retry upload.", "error");
    }
  };

  const handleGenerateFromUrl = (e: React.FormEvent) => {
    e.preventDefault();
    if (!youtubeUrl.trim()) {
      showToast("Please enter a valid YouTube URL.", "error");
      return;
    }
    router.push(`/generate?url=${encodeURIComponent(youtubeUrl)}`);
  };

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <div className="gradient-bg" />
      <div className="gradient-blob blob-1" />
      <div className="gradient-blob blob-2" />

      {/* Sidebar */}
      <Sidebar />

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col overflow-y-auto">
        <Navbar />

        <div className="flex-1 p-8 max-w-7xl mx-auto w-full space-y-8">
          {/* Header */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between space-y-4 md:space-y-0">
            <div>
              <h2 className="text-2xl font-extrabold text-white tracking-wide flex items-center gap-2">
                SaaS Dashboard
              </h2>
              <p className="text-xs text-gray-400 mt-1">
                Monitor background generation queues, verify render metrics, and manage YouTube Shorts publication status.
              </p>
            </div>
            <Link href="/generate">
              <Button variant="primary">
                <Plus className="h-4 w-4 mr-1.5" />
                Generate New Short
              </Button>
            </Link>
          </div>

          {/* SaaS Core Stats Row */}
          <div className="grid grid-cols-2 md:grid-cols-6 gap-4">
            <Card className="border border-white/5 bg-white/[0.01] p-4 flex flex-col justify-between">
              <div>
                <span className="text-[9px] text-gray-400 font-bold uppercase tracking-wider block">Total Jobs</span>
                <span className="text-xl font-extrabold text-white mt-1 block">{stats.total}</span>
              </div>
            </Card>
            <Card className="border border-white/5 bg-white/[0.01] p-4 flex flex-col justify-between">
              <div>
                <span className="text-[9px] text-emerald-400 font-bold uppercase tracking-wider block">Completed</span>
                <span className="text-xl font-extrabold text-emerald-400 mt-1 block">{stats.completed}</span>
              </div>
            </Card>
            <Card className="border border-white/5 bg-white/[0.01] p-4 flex flex-col justify-between">
              <div>
                <span className="text-[9px] text-red-400 font-bold uppercase tracking-wider block">Failed</span>
                <span className="text-xl font-extrabold text-red-400 mt-1 block">{stats.failed}</span>
              </div>
            </Card>
            <Card className="border border-white/5 bg-white/[0.01] p-4 flex flex-col justify-between">
              <div>
                <span className="text-[9px] text-violet-400 font-bold uppercase tracking-wider block">Uploaded (YT)</span>
                <span className="text-xl font-extrabold text-violet-400 mt-1 block">{stats.uploaded}</span>
              </div>
            </Card>
            <Card className="border border-white/5 bg-white/[0.01] p-4 flex flex-col justify-between">
              <div>
                <span className="text-[9px] text-cyan-400 font-bold uppercase tracking-wider block">Processing</span>
                <span className="text-xl font-extrabold text-cyan-400 mt-1 block flex items-center gap-1.5">
                  {stats.processing > 0 && <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-pulse inline-block" />}
                  {stats.processing}
                </span>
              </div>
            </Card>
            <Card className="border border-white/5 bg-white/[0.01] p-4 flex flex-col justify-between col-span-2 md:col-span-1">
              <div>
                <span className="text-[9px] text-amber-400 font-bold uppercase tracking-wider block">Avg Render Time</span>
                <span className="text-xs font-bold text-white mt-2 block font-mono">
                  {stats.avgProcessingTime ? `${stats.avgProcessingTime}s / clip` : "N/A"}
                </span>
              </div>
            </Card>
          </div>

          {/* GPU Hardware Status Card */}
          <Card className="border border-white/5 bg-white/[0.01] p-4">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
              <div>
                <span className="text-[10px] text-violet-400 font-extrabold uppercase tracking-wider block">GPU Acceleration Active</span>
                <span className="text-sm font-extrabold text-white mt-1 block">Device: {hardware.device}</span>
              </div>
              <div className="flex gap-6 text-xs">
                <div>
                  <span className="text-gray-400">Whisper:</span>
                  <span className="text-emerald-400 font-bold ml-1.5">{hardware.whisper}</span>
                </div>
                <div>
                  <span className="text-gray-400">FFmpeg:</span>
                  <span className="text-emerald-400 font-bold ml-1.5">{hardware.ffmpeg}</span>
                </div>
                <div>
                  <span className="text-gray-400">Status:</span>
                  <span className="text-violet-400 font-bold ml-1.5">{hardware.status}</span>
                </div>
              </div>
            </div>
          </Card>

          {/* Quick Actions Panel */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <Card className="md:col-span-2 border border-white/5 bg-white/[0.01] flex flex-col justify-between">
              <CardHeader className="p-0">
                <CardTitle className="text-md">Import Video Stream</CardTitle>
                <CardDescription>
                  Enter a YouTube video URL link directly to download and transcribe.
                </CardDescription>
              </CardHeader>
              <CardContent className="px-0 pt-4 flex-1">
                <form onSubmit={handleGenerateFromUrl} className="flex gap-2">
                  <div className="relative flex-1">
                    <Tv className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
                    <input
                      type="text"
                      suppressHydrationWarning
                      placeholder="https://www.youtube.com/watch?v=..."
                      value={youtubeUrl}
                      onChange={(e) => setYoutubeUrl(e.target.value)}
                      className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-3.5 pl-10 pr-4 text-xs text-white placeholder-gray-500 outline-none focus:border-violet-500/50 focus:ring-1 focus:ring-violet-500/30 transition-all"
                    />
                  </div>
                  <Button variant="primary" type="submit">
                    Generate Shorts
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="border border-white/5 bg-white/[0.01] flex flex-col justify-between">
              <CardHeader className="p-0">
                <CardTitle className="text-md">Upload Local Video</CardTitle>
                <CardDescription>
                  Directly drop your MP4/MOV recordings to convert layout.
                </CardDescription>
              </CardHeader>
              <CardContent className="px-0 pt-4">
                <Link href="/generate" className="w-full">
                  <Button variant="glass" className="w-full py-3.5 border-dashed border-white/20 hover:border-violet-500/30 flex items-center justify-center">
                    <Plus className="h-4 w-4 mr-1.5 text-violet-400" />
                    Drop video files
                  </Button>
                </Link>
              </CardContent>
            </Card>
          </div>

          {/* Active Generation Background Queue */}
          {activeJobs.length > 0 && (
            <div className="space-y-4">
              <h3 className="text-md font-bold text-white tracking-wide">Background Job Queue</h3>
              <Card className="border border-white/5 bg-white/[0.01] p-0 overflow-hidden">
                <div className="divide-y divide-white/5">
                  {activeJobs.map((job) => (
                    <div key={job.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="flex-1 space-y-1.5">
                        <div className="flex items-center space-x-2.5">
                          <span className="text-xs font-bold text-white font-mono">{job.id}</span>
                          <span className={`text-[9px] font-semibold px-2 py-0.5 rounded-full border ${
                            job.status === "completed" ? "text-emerald-400 border-emerald-500/20 bg-emerald-500/10" :
                            job.status === "failed" ? "text-red-400 border-red-500/20 bg-red-500/10" :
                            job.status === "pending" ? "text-amber-400 border-amber-500/20 bg-amber-500/10" :
                            "text-cyan-400 border-cyan-500/20 bg-cyan-500/10 animate-pulse"
                          }`}>
                            {job.status.toUpperCase()}
                          </span>
                        </div>
                        <p className="text-[10px] text-gray-400 line-clamp-1">{job.message}</p>
                        {["downloading", "transcribing", "analyzing", "rendering", "uploading"].includes(job.status) && (
                          <div className="w-full max-w-xs space-y-1 pt-1">
                            <div className="flex justify-between text-[9px] text-gray-400 font-bold">
                              <span>Queue progress</span>
                              <span>{job.progress}%</span>
                            </div>
                            <div className="w-full bg-white/5 rounded-full h-1.5 overflow-hidden">
                              <div
                                className="bg-violet-500 h-full rounded-full transition-all duration-500"
                                style={{ width: `${job.progress}%` }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center space-x-2">
                        {["downloading", "transcribing", "analyzing", "rendering", "uploading"].includes(job.status) && (
                          <Button
                            variant="danger"
                            size="sm"
                            className="text-[10px] py-1 px-3"
                            onClick={async () => {
                              try {
                                const res = await fetch("/api/status", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ id: job.id })
                                });
                                const data = await res.json();
                                if (data.success) {
                                  showToast("Job successfully cancelled.", "info");
                                  fetchDashboardData();
                                }
                              } catch (e) {
                                showToast("Failed to cancel job.", "error");
                              }
                            }}
                          >
                            Cancel
                          </Button>
                        )}
                        {job.status === "failed" && (
                          <Button
                            variant="glass"
                            size="sm"
                            className="text-[10px] py-1 px-3 hover:text-violet-400"
                            onClick={async () => {
                              try {
                                const res = await fetch("/api/status", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ action: "retry", id: job.id })
                                });
                                const data = await res.json();
                                if (data.success) {
                                  showToast("Job retry triggered successfully.", "success");
                                  fetchDashboardData();
                                }
                              } catch (e) {
                                showToast("Failed to trigger job retry.", "error");
                              }
                            }}
                          >
                            Retry
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          )}

          {/* YouTube Upload Scheduler Queue */}
          <div className="space-y-4">
            <h3 className="text-md font-bold text-white tracking-wide">YouTube Upload Queue</h3>
            {schedules.length === 0 ? (
              <Card className="border border-white/5 bg-white/[0.01] p-6 text-center">
                <p className="text-xs text-gray-500">No scheduled Shorts uploads found.</p>
                <p className="text-[10px] text-gray-600 mt-1">Go to your Projects page and click the Calendar icon to schedule publication.</p>
              </Card>
            ) : (
              <Card className="border border-white/5 bg-white/[0.01] p-0 overflow-hidden">
                <div className="divide-y divide-white/5">
                  {schedules.map((item) => (
                    <div key={item.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="flex-1 space-y-1.5">
                        <div className="flex items-center space-x-2.5">
                          <span className="text-xs font-bold text-white">{item.title}</span>
                          <span className={`text-[9px] font-semibold px-2 py-0.5 rounded-full border ${
                            item.status === "completed" ? "text-emerald-400 border-emerald-500/20 bg-emerald-500/10" :
                            item.status === "uploading" ? "text-blue-400 border-blue-500/20 bg-blue-500/10" :
                            item.status === "failed" ? "text-red-400 border-red-500/20 bg-red-500/10" :
                            "text-amber-400 border-amber-500/20 bg-amber-500/10"
                          }`}>
                            {item.status.toUpperCase()}
                          </span>
                        </div>
                        <div className="flex flex-col text-[10px] text-gray-500 space-y-1">
                          <div className="flex items-center space-x-2">
                            <Clock className="h-3.5 w-3.5 text-gray-500" />
                            <span>Local: {hasHydrated ? new Date(item.scheduledTime).toLocaleString() : ""}</span>
                            <span>•</span>
                            <span>UTC: {hasHydrated ? new Date(item.scheduledTime).toUTCString() : ""}</span>
                          </div>
                          {item.status === "pending" && hasHydrated && (
                            <div className="text-[9px] font-bold text-amber-500 uppercase tracking-wider">
                              Countdown: {(() => {
                                const diffMs = new Date(item.scheduledTime).getTime() - Date.now();
                                const diffHours = Math.floor(diffMs / (3600 * 1000));
                                const diffMins = Math.floor((diffMs % (3600 * 1000)) / (60 * 1000));
                                return diffMs < 0 ? "Past due (Immediate)" : `In ${diffHours}h ${diffMins}m`;
                              })()}
                            </div>
                          )}
                          {item.uploadedAt && hasHydrated && (
                            <div className="text-emerald-500 font-semibold">Uploaded: {new Date(item.uploadedAt).toLocaleString()}</div>
                          )}
                        </div>
                        {item.status === "uploading" && (
                          <div className="w-full max-w-xs space-y-1 pt-1">
                            <div className="flex justify-between text-[9px] text-gray-400 font-bold">
                              <span>Publish progress</span>
                              <span>{item.progress}%</span>
                            </div>
                            <div className="w-full bg-white/5 rounded-full h-1.5 overflow-hidden">
                              <div
                                className="bg-violet-500 h-full rounded-full transition-all duration-500"
                                style={{ width: `${item.progress}%` }}
                              />
                            </div>
                          </div>
                        )}
                        {item.error && (
                          <p className="text-[10px] text-red-400 font-medium italic mt-1">Error: {item.error}</p>
                        )}
                      </div>
                      <div className="flex items-center space-x-2">
                        {item.status === "failed" && (
                          <Button
                            variant="glass"
                            size="sm"
                            className="text-[10px] py-1 px-3 hover:text-violet-400"
                            onClick={() => handleRetrySchedule(item.id)}
                          >
                            Retry
                          </Button>
                        )}
                        {item.status !== "completed" && item.status !== "uploading" && (
                          <Button
                            variant="danger"
                            size="sm"
                            className="text-[10px] py-1 px-3"
                            onClick={() => handleCancelSchedule(item.id)}
                          >
                            Cancel
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )}
          </div>

          {/* Recent Shorts Grid */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-md font-bold text-white tracking-wide">Recent Shorts</h3>
              <Link href="/projects" className="text-xs text-violet-400 hover:text-violet-300 font-semibold inline-flex items-center">
                <span>View all</span>
                <ChevronRight className="h-3 w-3 ml-0.5" />
              </Link>
            </div>

            {isLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="glass-card rounded-2xl h-80 animate-pulse bg-white/[0.01]" />
                ))}
              </div>
            ) : projects.length === 0 ? (
              <EmptyState
                title="No shorts generated yet"
                description="Import a YouTube video link or upload a file above to compile your first portrait shorts!"
                actionText="Create Short"
                onAction={() => router.push("/generate")}
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {projects.slice(0, 6).map((proj) => (
                  <Card key={proj.id} className="p-0 border border-white/5 hover:border-violet-500/20 overflow-hidden flex flex-col justify-between group">
                    <div className="relative aspect-[9/16] bg-black/50 h-52 flex items-center justify-center">
                      <div className="absolute top-3 right-3 bg-black/60 px-2 py-0.5 rounded text-[9px] text-gray-300 font-bold">
                        {proj.duration}
                      </div>
                      <div className="absolute top-3 left-3 bg-violet-600/90 text-white font-extrabold px-2 py-0.5 rounded text-[9px] shadow-lg">
                        {proj.score}% viral
                      </div>
                      <Play className="h-8 w-8 text-violet-500/60 group-hover:scale-110 transition-transform" />
                    </div>
                    <div className="p-4 space-y-3">
                      <div>
                        <h4 className="text-xs font-bold text-white line-clamp-1">{proj.title}</h4>
                        <span className="text-[9px] text-gray-500 block mt-1">{proj.timestamp}</span>
                      </div>
                      <div className="flex flex-col text-[10px] text-gray-400 space-y-1 border-t border-white/5 pt-3">
                        <div className="flex items-center justify-between">
                          <span>YouTube status:</span>
                          <span className={`font-semibold capitalize text-[9px] px-2 py-0.5 rounded-full border ${
                            proj.upload_status === "completed" ? "text-emerald-400 border-emerald-500/20 bg-emerald-500/10" :
                            proj.upload_status === "uploading" ? "text-blue-400 border-blue-500/20 bg-blue-500/10" :
                            proj.upload_status === "failed" ? "text-red-400 border-red-500/20 bg-red-500/10" :
                            "text-amber-400 border-amber-500/20 bg-amber-500/10"
                          }`}>
                            {proj.upload_status || "pending"}
                          </span>
                        </div>
                        {proj.youtubeUrl && (
                          <div className="flex items-center justify-between pt-1">
                            <span>YouTube Link:</span>
                            <a
                              href={proj.youtubeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-violet-400 hover:text-violet-300 flex items-center gap-0.5 font-bold"
                            >
                              View on YT
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        )}
                      </div>
                      <div className="flex justify-between items-center gap-2 pt-2 border-t border-white/5">
                        <a href={proj.videoUrl} download className="flex-1">
                          <Button variant="glass" size="sm" className="w-full text-[10px] py-1.5">
                            Download
                          </Button>
                        </a>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
