"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Sparkles,
  Search,
  Plus,
  Play,
  Trash2,
  Download,
  Share2,
  FileArchive,
  ChevronRight,
  FolderOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Sidebar } from "@/components/layout/sidebar";
import { Navbar } from "@/components/layout/navbar";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { Modal } from "@/components/ui/modal";
import { ShortCard, ShortItem } from "@/components/ui/short-card";
import { calculateAISchedules } from "@/lib/scheduler-ai";

export default function ProjectsPage() {
  const router = useRouter();
  const { showToast } = useToast();
  const [projects, setProjects] = useState<ShortItem[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isDownloadingZip, setIsDownloadingZip] = useState(false);

  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);
  
  // Hydration state guard
  const [hasHydrated, setHasHydrated] = useState(false);

  // AI Smart Scheduler States
  const [isAISchedulerOpen, setIsAISchedulerOpen] = useState(false);
  const [scheduleStartDate, setScheduleStartDate] = useState("");
  const [customTimesOverrides, setCustomTimesOverrides] = useState<Record<string, string>>({});
  
  // Custom slots & schedules database mapping states
  const [customSlots, setCustomSlots] = useState<string[]>([]);
  const [existingSchedules, setExistingSchedules] = useState<any[]>([]);

  const fetchSchedulerData = async () => {
    try {
      const resSlots = await fetch("/api/settings/scheduler");
      const dataSlots = await resSlots.json();
      if (dataSlots.success && dataSlots.slots) {
        setCustomSlots(dataSlots.slots);
      }
      
      const resScheds = await fetch("/api/schedule");
      const dataScheds = await resScheds.json();
      if (dataScheds.success && dataScheds.schedules) {
        setExistingSchedules(dataScheds.schedules);
      }
    } catch (e) {
      console.error("Failed to load scheduler parameters:", e);
    }
  };

  useEffect(() => {
    setHasHydrated(true);
    const todayStr = new Date().toISOString().split("T")[0];
    setScheduleStartDate(todayStr);
    fetchSchedulerData();
  }, []);

  const handleToggleSelect = (id: string) => {
    setSelectedProjectIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleOpenBulkAIScheduler = () => {
    if (selectedProjectIds.length === 0) {
      showToast("Please select at least one Short to schedule.", "info");
      return;
    }
    // Fetch latest slots and occupied times before opening
    fetchSchedulerData();
    setIsAISchedulerOpen(true);
    setCustomTimesOverrides({});
  };

  const handleBulkAISubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSchedulingSubmit(true);

    const selectedShorts = projects.filter(p => selectedProjectIds.includes(p.id));
    const computedMoments = calculateAISchedules(selectedShorts.length, {
      startDate: scheduleStartDate,
      customSlots: customSlots,
      existingScheduledTimes: existingSchedules.map(s => s.scheduledTime)
    });

    const items = selectedShorts.map((short, idx) => {
      const finalTime = customTimesOverrides[short.id] || computedMoments[idx].time.toISOString();
      return {
        shortId: short.id,
        title: short.title,
        description: short.description || "",
        filename: short.filename || short.videoUrl?.split("=")[1],
        scheduledTime: finalTime
      };
    });

    try {
      const res = await fetch("/api/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items })
      });
      const data = await res.json();
      if (data.success) {
        showToast(`Successfully scheduled ${data.count} Shorts!`, "success");
        setIsAISchedulerOpen(false);
        setSelectedProjectIds([]);
        fetchSchedulerData();
      } else {
        showToast(data.error || "Failed to schedule bulk uploads.", "error");
      }
    } catch (err) {
      showToast("Network error scheduling uploads.", "error");
    } finally {
      setIsSchedulingSubmit(false);
    }
  };

  const [activeScheduleShort, setActiveScheduleShort] = useState<ShortItem | null>(null);
  const [scheduledTime, setScheduledTime] = useState("");
  const [scheduleTitle, setScheduleTitle] = useState("");
  const [scheduleDesc, setScheduleDesc] = useState("");
  const [isSchedulingSubmit, setIsSchedulingSubmit] = useState(false);

  const handleOpenSchedule = (short: ShortItem) => {
    setActiveScheduleShort(short);
    setScheduleTitle(short.title);
    setScheduleDesc(short.description || "");
    const inOneHour = new Date(Date.now() + 3600 * 1000);
    const offset = inOneHour.getTimezoneOffset() * 60 * 1000;
    const localISOTime = new Date(inOneHour.getTime() - offset).toISOString().slice(0, 16);
    setScheduledTime(localISOTime);
  };

  const handleScheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeScheduleShort) return;
    setIsSchedulingSubmit(true);
    try {
      const res = await fetch("/api/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shortId: activeScheduleShort.id,
          title: scheduleTitle,
          description: scheduleDesc,
          filename: activeScheduleShort.filename || activeScheduleShort.videoUrl?.split("=")[1],
          scheduledTime: new Date(scheduledTime).toISOString()
        })
      });
      const data = await res.json();
      if (data.success) {
        showToast("Upload scheduled successfully!", "success");
        setActiveScheduleShort(null);
        fetchSchedulerData();
      } else {
        showToast(data.error || "Failed to schedule upload.", "error");
      }
    } catch (err) {
      showToast("Network error creating schedule.", "error");
    } finally {
      setIsSchedulingSubmit(false);
    }
  };

  useEffect(() => {
    fetchProjects();
  }, []);

  const fetchProjects = async () => {
    try {
      const res = await fetch("/api/projects");
      const data = await res.json();
      if (data.success) {
        const formatted: ShortItem[] = (data.projects || []).map((p: any) => ({
          id: p.id,
          title: p.title,
          duration: p.duration,
          status: "completed",
          timestamp: p.timestamp,
          videoUrl: p.videoUrl,
          description: p.description || "",
          filename: p.filename || "",
          score: p.score || 75,
          confidence_score: p.confidence_score || 80,
          estimated_audience: p.estimated_audience || "Global",
          recommended_upload_time: p.recommended_upload_time || "07:30 PM IST",
          hook: p.hook || "",
          category: p.category || "educational",
          hashtags: p.hashtags || [],
          posterUrl: "https://images.unsplash.com/photo-1506318137071-a8e063b4bec0?q=80&w=400"
        }));
        setProjects(formatted);
      }
    } catch (e) {
      showToast("Failed to load projects.", "error");
    } finally {
      setIsLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this clip and its generated video file?")) return;

    try {
      const res = await fetch(`/api/projects?id=${id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      
      if (data.success) {
        showToast("Project deleted successfully.", "success");
        setProjects(prev => prev.filter(p => p.id !== id));
      } else {
        showToast(data.error || "Failed to delete project.", "error");
      }
    } catch (e) {
      showToast("Error connecting to database API.", "error");
    }
  };

  const handleDownloadZip = async () => {
    setIsDownloadingZip(true);
    showToast("Generating ZIP archive... This might take a few moments.", "info");

    try {
      const res = await fetch("/api/download-all");
      if (res.status === 404) {
        showToast("No generated shorts files available to compress.", "info");
        setIsDownloadingZip(false);
        return;
      }
      
      if (!res.ok) throw new Error("ZIP generation failed on server.");

      const blob = await res.blob();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "all_shorts.zip";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showToast("Successfully downloaded ZIP archive!", "success");

    } catch (e) {
      showToast("Failed to bundle and download ZIP file.", "error");
    } finally {
      setIsDownloadingZip(false);
    }
  };

  const filteredProjects = projects.filter(proj =>
    proj.title.toLowerCase().includes(searchQuery.toLowerCase())
  );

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

        <div className="flex-1 p-8 max-w-7xl mx-auto w-full space-y-8">
          {/* Header */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between space-y-4 md:space-y-0">
            <div>
              <h2 className="text-2xl font-extrabold text-white tracking-wide">
                My Generated Projects
              </h2>
              <p className="text-xs text-gray-400 mt-1">
                Browse, preview, and download all your compiled vertical shorts.
              </p>
            </div>

            <div className="flex items-center space-x-3">
              {selectedProjectIds.length > 0 && (
                <Button
                  variant="primary"
                  className="bg-gradient-to-r from-violet-650 to-indigo-650 hover:from-violet-550 hover:to-indigo-550 border border-violet-550/30 text-white shadow-[0_0_15px_rgba(139,92,246,0.35)]"
                  onClick={handleOpenBulkAIScheduler}
                >
                  <Sparkles className="h-4 w-4 mr-1.5 animate-pulse text-amber-300 fill-amber-300" />
                  AI Auto-Schedule ({selectedProjectIds.length})
                </Button>
              )}
              <Button
                variant="glass"
                onClick={handleDownloadZip}
                isLoading={isDownloadingZip}
                disabled={projects.length === 0 || isDownloadingZip}
              >
                <FileArchive className="h-4 w-4 mr-1.5 text-pink-400" />
                Download all as ZIP
              </Button>
              <Link href="/generate">
                <Button variant="primary">
                  <Plus className="h-4 w-4 mr-1.5" />
                  New Short
                </Button>
              </Link>
            </div>
          </div>

          {/* Search bar and Filters */}
          <div className="flex items-center max-w-md">
            <div className="relative w-full">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
              <input
                type="text"
                placeholder="Search projects by title..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                suppressHydrationWarning
                className="w-full bg-white/[0.02] border border-white/10 focus:border-violet-500/50 rounded-xl py-2.5 pl-10 pr-4 text-xs text-white placeholder-gray-500 outline-none transition-all"
              />
            </div>
          </div>

          {/* Projects Grid */}
          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
              {[1, 2, 3, 4].map(i => (
                <div key={i} className="glass-card rounded-2xl h-96 animate-pulse bg-white/[0.01]" />
              ))}
            </div>
          ) : filteredProjects.length === 0 ? (
            <EmptyState
              title={searchQuery ? "No matching projects found" : "No generated projects found"}
              description={
                searchQuery
                  ? "Adjust your search terms to match titles in your video history."
                  : "Get started by generating your first AI highlight short clip!"
              }
              actionText={searchQuery ? "" : "Create new clip"}
              onAction={searchQuery ? undefined : () => router.push("/generate")}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
              {filteredProjects.map(proj => {
                const isSelected = selectedProjectIds.includes(proj.id);
                return (
                  <div key={proj.id} className="relative group">
                    <div className="absolute top-3 left-3 z-30">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleToggleSelect(proj.id)}
                        suppressHydrationWarning
                        className="w-4.5 h-4.5 rounded border-white/20 text-violet-600 focus:ring-violet-500/50 bg-black/40 cursor-pointer accent-violet-600"
                      />
                    </div>
                    <div className={`${isSelected ? 'ring-2 ring-violet-500/60 rounded-2xl shadow-[0_0_15px_rgba(139,92,246,0.2)]' : ''} transition-all`}>
                      <ShortCard short={proj} onDelete={handleDelete} onSchedule={handleOpenSchedule} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {activeScheduleShort && (
        <Modal
          isOpen={activeScheduleShort !== null}
          onClose={() => setActiveScheduleShort(null)}
          title="Schedule YouTube Upload"
        >
          <form onSubmit={handleScheduleSubmit} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-gray-400">Short Video Title</label>
              <input
                type="text"
                required
                suppressHydrationWarning
                value={scheduleTitle}
                onChange={(e) => setScheduleTitle(e.target.value)}
                maxLength={100}
                className="w-full bg-white/[0.02] border border-white/10 focus:border-violet-500/50 rounded-xl px-4 py-2.5 text-xs text-white outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-gray-400">AI Description / Caption</label>
              <textarea
                value={scheduleDesc}
                onChange={(e) => setScheduleDesc(e.target.value)}
                rows={4}
                suppressHydrationWarning
                className="w-full bg-white/[0.02] border border-white/10 focus:border-violet-500/50 rounded-xl px-4 py-2.5 text-xs text-white outline-none resize-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-gray-400">Schedule Upload Time</label>
              <input
                type="datetime-local"
                required
                suppressHydrationWarning
                value={scheduledTime}
                onChange={(e) => setScheduledTime(e.target.value)}
                className="w-full bg-white/[0.02] border border-white/10 focus:border-violet-500/50 rounded-xl px-4 py-2.5 text-xs text-white outline-none [color-scheme:dark]"
              />
            </div>

            <div className="flex justify-end space-x-3 pt-4 border-t border-white/5">
              <Button
                variant="outline"
                size="md"
                onClick={() => setActiveScheduleShort(null)}
                disabled={isSchedulingSubmit}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="md"
                type="submit"
                isLoading={isSchedulingSubmit}
              >
                Schedule Publish
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {isAISchedulerOpen && (
        <Modal
          isOpen={isAISchedulerOpen}
          onClose={() => setIsAISchedulerOpen(false)}
          title="AI Smart Upload Scheduler"
          className="max-w-2xl"
        >
          <form onSubmit={handleBulkAISubmit} className="space-y-6 py-2">
            {/* Header Description */}
            <div className="p-4 bg-violet-500/10 border border-violet-500/20 rounded-2xl">
              <p className="text-xs font-semibold text-violet-300">
                AI Auto-Scheduling Engine
              </p>
              <p className="text-[11px] text-gray-400 mt-1 leading-relaxed">
                The smart scheduler automatically maps your generated videos onto daily slots configured in your Workspace Settings. Conflict checks are performed automatically.
              </p>
            </div>

            {/* Controls Row */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-400">Start Date</label>
                <input
                  type="date"
                  required
                  suppressHydrationWarning
                  value={scheduleStartDate}
                  onChange={(e) => setScheduleStartDate(e.target.value)}
                  className="w-full bg-white/[0.02] border border-white/10 focus:border-violet-500/50 rounded-xl px-4 py-2.5 text-xs text-white outline-none [color-scheme:dark]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-gray-400">Active Slots (Configured in Settings)</label>
                <div className="flex flex-wrap gap-1.5 pt-1.5">
                  {customSlots.map(s => (
                    <span key={s} className="bg-white/5 border border-white/10 px-2.5 py-1 rounded-xl text-[10px] text-gray-300 font-bold">
                      {s}
                    </span>
                  ))}
                  {customSlots.length === 0 && (
                    <span className="text-[10px] text-gray-500 italic">No slots defined</span>
                  )}
                </div>
              </div>
            </div>

            {/* AI Auto-Schedule Preview List */}
            {hasHydrated && (
              <div className="space-y-3">
                <h4 className="text-xs font-bold text-white tracking-wide">AI Computed Schedule Preview</h4>
                <div className="border border-white/5 bg-white/[0.01] rounded-2xl overflow-hidden divide-y divide-white/5">
                  {projects.filter(p => selectedProjectIds.includes(p.id)).map((short, idx) => {
                    const computedMoments = calculateAISchedules(selectedProjectIds.length, {
                      startDate: scheduleStartDate,
                      customSlots: customSlots,
                      existingScheduledTimes: existingSchedules.map(s => s.scheduledTime)
                    });
                    const moment = computedMoments[idx];
                    if (!moment) return null;

                    const computedISO = moment.time.toISOString();
                    const localDisplay = moment.time.toLocaleString();
                    const utcDisplay = moment.time.toUTCString();

                    const overrideVal = customTimesOverrides[short.id] || new Date(moment.time.getTime() - moment.time.getTimezoneOffset() * 60 * 1000).toISOString().slice(0, 16);

                    const handleOverrideChange = (e: React.ChangeEvent<HTMLInputElement>) => {
                      const localVal = e.target.value;
                      const utcISO = new Date(localVal).toISOString();
                      setCustomTimesOverrides(prev => ({
                        ...prev,
                        [short.id]: utcISO
                      }));
                    };

                    const diffMs = moment.time.getTime() - Date.now();
                    const diffHours = Math.floor(diffMs / (3600 * 1000));
                    const diffMins = Math.floor((diffMs % (3600 * 1000)) / (60 * 1000));
                    const countdownText = diffMs < 0 ? "Past due (Immediate)" : `In ${diffHours}h ${diffMins}m`;

                    return (
                      <div key={short.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="flex-1 space-y-1">
                          <div className="flex items-center space-x-2">
                            <span className="text-xs font-bold text-white line-clamp-1">{short.title}</span>
                            <span className="text-[9px] font-semibold text-violet-400 bg-violet-500/10 border border-violet-500/20 px-2 py-0.5 rounded-full">
                              Short {idx + 1}
                            </span>
                          </div>
                          <p className="text-[10px] text-emerald-400 font-medium">{moment.targetDetails}</p>
                          <div className="text-[10px] text-gray-500 space-y-0.5 pt-0.5">
                            <div>Local: {localDisplay}</div>
                            <div>UTC: {utcDisplay}</div>
                            <div className="text-[9px] font-bold text-amber-500 uppercase tracking-wider mt-1 block">Countdown: {countdownText}</div>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[9px] text-gray-400 font-semibold block uppercase tracking-wider">Manual Override</label>
                          <input
                            type="datetime-local"
                            suppressHydrationWarning
                            value={overrideVal}
                            onChange={handleOverrideChange}
                            className="bg-white/[0.02] border border-white/10 focus:border-violet-500/50 rounded-xl px-3 py-1.5 text-[11px] text-white outline-none [color-scheme:dark]"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Submit Actions */}
            <div className="flex justify-end space-x-3 pt-4 border-t border-white/5">
              <Button
                variant="outline"
                size="md"
                onClick={() => setIsAISchedulerOpen(false)}
                disabled={isSchedulingSubmit}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="md"
                type="submit"
                isLoading={isSchedulingSubmit}
              >
                AI Auto-Schedule Batch
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
