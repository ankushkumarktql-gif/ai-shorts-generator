"use client";

import React, { useEffect, useState, useRef, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  Sparkles,
  ArrowLeft,
  Tv,
  AlertCircle,
  Play,
  XCircle,
  FolderSync,
  Logs,
  CheckCircle2,
  Trash2,
  Download,
  Share2,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Sidebar } from "@/components/layout/sidebar";
import { Navbar } from "@/components/layout/navbar";
import { UploadZone } from "@/components/ui/upload-zone";
import { ProgressBar } from "@/components/ui/progress-bar";
import { LogConsole } from "@/components/ui/log-console";
import { useToast } from "@/components/ui/toast";
import { ShortCard, ShortItem } from "@/components/ui/short-card";
function GeneratePageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { showToast } = useToast();

  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  
  // GPU Hardware State
  const [hardware, setHardware] = useState({
    device: "GPU (RTX 3050)",
    whisper: "GPU",
    ffmpeg: "GPU",
    status: "GPU Accelerated"
  });
  
  // Pipeline State
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState("Idle");
  const [logMessages, setLogMessages] = useState<any[]>([]);
  const [generatedClips, setGeneratedClips] = useState<ShortItem[]>([]);
  const [isFailed, setIsFailed] = useState(false);
  
  const [lastStage, setLastStage] = useState("");
  const [activeJobId, setActiveJobId] = useState<string | null>(null);

  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  // Read URL query parameter if passed from Dashboard
  useEffect(() => {
    const urlParam = searchParams.get("url");
    if (urlParam) {
      setUrl(urlParam);
      startGeneration(urlParam, null);
    }
  }, [searchParams]);

  useEffect(() => {
    // Initial check for active background job
    const checkActiveJob = async () => {
      try {
        const res = await fetch("/api/status");
        const data = await res.json();
        if (data.success) {
          if (data.gpuInfo) {
            setHardware(data.gpuInfo);
          }
          if (data.active && data.jobs) {
            const activeJob = data.jobs.find((j: any) => 
              ["downloading", "transcribing", "analyzing", "rendering", "uploading"].includes(j.status)
            );
            if (activeJob) {
              setActiveJobId(activeJob.id);
              setLastStage(activeJob.status);
              setIsProcessing(true);
              if (intervalRef.current) clearInterval(intervalRef.current);
              intervalRef.current = setInterval(pollStatus, 1000);
            }
          }
        }
      } catch (e) {}
    };
    checkActiveJob();
  }, []);

  // Clean interval on unmount
  useEffect(() => {
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, []);

  const pollStatus = async () => {
    try {
      const res = await fetch("/api/status");
      const data = await res.json();
      
      if (data.success) {
        setProgress(data.progress);
        setStatusText(data.message);
        setIsProcessing(data.active);
        if (data.gpuInfo) {
          setHardware(data.gpuInfo);
        }

        // Toast notifications for stage changes
        const currentStage = data.status;
        if (currentStage && currentStage !== lastStage) {
          setLastStage(currentStage);
          if (currentStage === "downloading") showToast("Stage 1: Downloading video stream...", "info");
          else if (currentStage === "transcribing") showToast("Stage 2: Transcribing audio using Faster-Whisper...", "info");
          else if (currentStage === "analyzing") showToast("Stage 3: Extracting viral moments via Groq...", "info");
          else if (currentStage === "rendering") showToast("Stage 4: Rendering and burning subtitles with FFmpeg...", "info");
          else if (currentStage === "uploading") showToast("Stage 5: Uploading Shorts to YouTube...", "info");
          else if (currentStage === "completed") showToast("✓ Pipeline Completed! Shorts generated and uploaded.", "success");
          else if (currentStage === "failed") showToast("✗ Pipeline failed. Please check logs for errors.", "error");
        }

        // Parse logs array to log console format
        if (data.logs && Array.isArray(data.logs)) {
          const formatted = data.logs.map((line: string) => {
            let type: "info" | "success" | "warning" | "error" = "info";
            if (line.includes("[ERROR]") || line.toLowerCase().includes("failed")) type = "error";
            else if (line.includes("[WARNING]")) type = "warning";
            else if (line.includes("Successfully") || line.includes("completed") || line.includes("✓")) type = "success";
            
            return {
              timestamp: new Date().toLocaleTimeString(),
              type,
              message: line
            };
          });
          setLogMessages(formatted);
        }

        // Break polling on completion or failure
        if (data.status === "completed") {
          setIsProcessing(false);
          setIsFailed(false);
          setProgress(100);
          if (intervalRef.current) clearInterval(intervalRef.current);
          fetchGeneratedClips();
        } else if (data.status === "failed") {
          setIsProcessing(false);
          setIsFailed(true);
          setStatusText(data.message || "Pipeline execution failed.");
          if (intervalRef.current) clearInterval(intervalRef.current);
        }
      }
    } catch (e) {
      console.error("Error polling status:", e);
    }
  };

  const startGeneration = async (youtubeUrl: string | null, uploadFile: File | null) => {
    setIsProcessing(true);
    setIsFailed(false);
    setProgress(0);
    setStatusText("Spawning pipeline process...");
    setLogMessages([]);
    setLastStage("");

    try {
      let res;
      if (uploadFile) {
        const formData = new FormData();
        formData.append("video", uploadFile);
        res = await fetch("/api/process", {
          method: "POST",
          body: formData,
        });
      } else {
        res = await fetch("/api/process", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: youtubeUrl }),
        });
      }

      const data = await res.json();
      if (data.success) {
        setActiveJobId(data.jobId);
        setLastStage("pending");
        showToast("AI Shorts pipeline process initiated.", "info");
        if (intervalRef.current) clearInterval(intervalRef.current);
        intervalRef.current = setInterval(pollStatus, 1000);
      } else {
        setIsProcessing(false);
        showToast(data.error || "Failed to start pipeline.", "error");
      }
    } catch (e) {
      setIsProcessing(false);
      showToast("Error connecting to generator API.", "error");
    }
  };

  const handleTrigger = (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim() && !file) {
      showToast("Please import a YouTube URL or drag and drop a video file first.", "error");
      return;
    }
    startGeneration(url ? url : null, file);
  };

  const handleCancel = async () => {
    try {
      const res = await fetch("/api/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: activeJobId })
      });
      const data = await res.json();
      if (data.success) {
        showToast("Processing cancelled by user.", "info");
        setIsProcessing(false);
        setProgress(100);
        setStatusText("Cancelled");
        if (intervalRef.current) clearInterval(intervalRef.current);
      }
    } catch (e) {
      showToast("Failed to cancel process.", "error");
    }
  };

  const fetchGeneratedClips = async () => {
    try {
      const res = await fetch("/api/projects");
      const data = await res.json();
      if (data.success) {
        // Map backend history format to ShortItem
        const formatted: ShortItem[] = (data.projects || []).map((p: any) => ({
          id: p.id,
          title: p.title,
          duration: p.duration,
          status: "completed",
          timestamp: p.timestamp,
          videoUrl: p.videoUrl,
          posterUrl: "https://images.unsplash.com/photo-1506318137071-a8e063b4bec0?q=80&w=400"
        }));
        setGeneratedClips(formatted);
      }
    } catch (e) {
      // ignore
    }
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
        <Navbar showSearch={false} />

        <div className="flex-1 p-8 max-w-6xl mx-auto w-full space-y-8">
          {/* Header */}
          <div className="flex items-center space-x-4">
            <Link href="/dashboard">
              <Button variant="ghost" className="p-2 border border-white/5 rounded-xl">
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </Link>
            <div>
              <h2 className="text-2xl font-extrabold text-white tracking-wide">
                AI Short Clip Generator
              </h2>
              <p className="text-xs text-gray-400 mt-1">
                Configure your video source parameters to run the complete AI pipeline.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Input Config Panel */}
            <div className="lg:col-span-2 space-y-6">
              <Card className="border border-white/5 bg-white/[0.01]">
                <CardHeader className="p-0 mb-4">
                  <CardTitle className="text-sm">Video Configurations</CardTitle>
                </CardHeader>
                <CardContent className="p-0 space-y-5">
                  <form onSubmit={handleTrigger} className="space-y-5">
                    {/* YouTube URL input */}
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-gray-400">YouTube URL</label>
                      <div className="relative">
                        <Tv className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
                        <input
                          type="text"
                          suppressHydrationWarning
                          placeholder="https://www.youtube.com/watch?v=..."
                          value={url}
                          onChange={(e) => {
                            setUrl(e.target.value);
                            if (e.target.value) setFile(null); // Clear file upload if url is used
                          }}
                          disabled={isProcessing}
                          className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-3.5 pl-10 pr-4 text-xs text-white placeholder-gray-500 outline-none focus:border-violet-500/50 focus:ring-1 focus:ring-violet-500/30 transition-all disabled:opacity-50"
                        />
                      </div>
                    </div>

                    <div className="relative flex py-2 items-center">
                      <div className="flex-grow border-t border-white/5" />
                      <span className="flex-shrink mx-4 text-[10px] text-gray-500 uppercase tracking-widest font-extrabold">
                        Or Upload File
                      </span>
                      <div className="flex-grow border-t border-white/5" />
                    </div>

                    {/* Drag & Drop UploadZone */}
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-gray-400">Local Video Recording</label>
                      <UploadZone
                        onFileSelect={(selected) => {
                          setFile(selected);
                          setUrl(""); // Clear URL input if file is dropped
                        }}
                        className={isProcessing ? "opacity-50 pointer-events-none" : ""}
                      />
                    </div>

                    {/* Generate button */}
                    <Button variant="primary" type="submit" className="w-full py-3.5 font-bold" isLoading={isProcessing} disabled={isProcessing}>
                      <Sparkles className="h-4 w-4 mr-2" />
                      Start Complete Pipeline
                    </Button>
                  </form>
                </CardContent>
              </Card>

              {/* Progress and Logger panel */}
              {(isProcessing || progress > 0) && (
                <Card className="border border-white/5 bg-white/[0.01] space-y-6">
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-bold text-white">Pipeline Execution Status</span>
                    {isProcessing && (
                      <div className="flex items-center space-x-2">
                        <Button variant="glass" size="sm" onClick={handleCancel} className="hover:text-red-400 text-xs py-1 px-3">
                          <XCircle className="h-3.5 w-3.5 mr-1.5" />
                          Cancel
                        </Button>
                        <Button variant="danger" size="sm" onClick={handleCancel} className="text-xs py-1 px-3">
                          Force Stop
                        </Button>
                      </div>
                    )}
                    {isFailed && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => startGeneration(url ? url : null, file)}
                        className="bg-red-650 hover:bg-red-550 border-red-550/20 text-white shadow-[0_0_15px_rgba(239,68,68,0.2)]"
                      >
                        <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                        Retry Pipeline
                      </Button>
                    )}
                  </div>

                  {/* Progress bar */}
                  <ProgressBar value={progress} statusText={statusText} label="Overall Generation Steps" isFailed={isFailed} />

                  {/* Terminal Log Console */}
                  <div className="space-y-2">
                    <span className="text-xs text-gray-400 font-bold tracking-wider uppercase inline-flex items-center gap-1.5">
                      <Logs className="h-3.5 w-3.5" />
                      Pipeline Outputs
                    </span>
                    <LogConsole logs={logMessages} />
                  </div>
                </Card>
              )}
            </div>

            {/* Pipeline Steps Indicator panel */}
            <div className="space-y-6">
              {/* GPU Acceleration Card */}
              <Card className="border border-white/5 bg-white/[0.01] p-4 flex flex-col justify-between">
                <CardHeader className="p-0 mb-3">
                  <CardTitle className="text-xs flex items-center gap-1.5 text-violet-400 font-bold uppercase tracking-wider">
                    <Sparkles className="h-4 w-4" />
                    GPU Hardware Acceleration
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0 space-y-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-gray-400">Device:</span>
                    <span className="text-white font-semibold">{hardware.device}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-gray-400">Whisper:</span>
                    <span className="text-emerald-400 font-bold">{hardware.whisper}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-gray-400">FFmpeg:</span>
                    <span className="text-emerald-400 font-bold">{hardware.ffmpeg}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-gray-400">Status:</span>
                    <span className="text-violet-400 font-bold">{hardware.status}</span>
                  </div>
                </CardContent>
              </Card>

              <Card className="border border-white/5 bg-white/[0.01]">
                <CardHeader className="p-0 mb-4">
                  <CardTitle className="text-sm">Generation Steps</CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="space-y-4">
                    {[
                      { step: 1, label: "yt-dlp Video Download", desc: "Downloads target stream source as temp MP4" },
                      { step: 2, label: "Faster-Whisper Transcription", desc: "Audio speech-to-text with word timing alignment" },
                      { step: 3, label: "Groq Virality Analysis", desc: "Selects highlight ranges using Groq Llama 3 API" },
                      { step: 4, label: "FFmpeg Clip Slice", desc: "Slices timeline ranges into clip files" },
                      { step: 5, label: "Caption Timing Generator", desc: "Formats SRT timed subtitle tracks" },
                      { step: 6, label: "Vertical converter (9:16)", desc: "Crops and scales frames to 1080x1920 layout" },
                      { step: 7, label: "Subtitle burning", desc: "Burns yellow styled Impact captions" }
                    ].map((stepItem) => {
                      // Determine current status icon
                      let iconColor = "text-gray-600 border-gray-800";
                      let stepStatus = "Awaiting";

                      const stepRanges = [
                        { min: 5, max: 20 },
                        { min: 20, max: 45 },
                        { min: 45, max: 50 },
                        { min: 50, max: 60 },
                        { min: 60, max: 70 },
                        { min: 70, max: 80 },
                        { min: 80, max: 100 }
                      ];
                      const r = stepRanges[stepItem.step - 1];

                      if (isProcessing) {
                        if (progress >= r.max) {
                          iconColor = "text-emerald-400 border-emerald-500/30 bg-emerald-500/10";
                          stepStatus = "Completed";
                        } else if (progress >= r.min && progress < r.max) {
                          iconColor = "text-violet-400 border-violet-500/30 bg-violet-500/10 animate-pulse";
                          stepStatus = "Active";
                        }
                      } else if (isFailed) {
                        if (progress >= r.max) {
                          iconColor = "text-emerald-400 border-emerald-500/30 bg-emerald-500/10";
                          stepStatus = "Completed";
                        } else if (progress >= r.min && progress < r.max) {
                          iconColor = "text-red-400 border-red-500/30 bg-red-500/10";
                          stepStatus = "Failed";
                        }
                      } else if (progress === 100) {
                        iconColor = "text-emerald-400 border-emerald-500/30 bg-emerald-500/10";
                        stepStatus = "Completed";
                      }

                      return (
                        <div key={stepItem.step} className="flex items-start space-x-3.5 p-3 rounded-xl hover:bg-white/[0.01] border border-transparent transition-all">
                          <div className={`w-6 h-6 rounded-full border flex items-center justify-center font-bold text-xs shrink-0 ${iconColor}`}>
                            {stepStatus === "Completed" ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                            ) : stepStatus === "Failed" ? (
                              <AlertCircle className="h-4 w-4 text-red-400" />
                            ) : (
                              stepItem.step
                            )}
                          </div>
                          <div>
                            <span className="text-xs font-bold text-white block leading-tight">{stepItem.label}</span>
                            <span className="text-[10px] text-gray-500 block mt-0.5 leading-snug">{stepItem.desc}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Generated Gallery (shows if generated in this session) */}
          {generatedClips.length > 0 && (
            <div className="space-y-4 pt-8 border-t border-white/5">
              <h3 className="text-md font-bold text-white tracking-wide">Generated Shorts Gallery</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {generatedClips.map((clip) => (
                  <ShortCard key={clip.id} short={clip} />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function GeneratePage() {
  return (
    <Suspense fallback={
      <div className="flex h-screen items-center justify-center bg-[#030712] text-white">
        <div className="text-center space-y-4">
          <div className="w-8 h-8 rounded-full border-2 border-t-violet-500 border-white/10 animate-spin mx-auto" />
          <p className="text-xs text-violet-400 font-semibold tracking-wide animate-pulse">
            LOADING WORKSPACE...
          </p>
        </div>
      </div>
    }>
      <GeneratePageContent />
    </Suspense>
  );
}
