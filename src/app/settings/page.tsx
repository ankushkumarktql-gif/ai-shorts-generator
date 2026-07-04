"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Sparkles, User, Lock, Key, CreditCard, Save, RefreshCw, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Sidebar } from "@/components/layout/sidebar";
import { Navbar } from "@/components/layout/navbar";
import { useToast } from "@/components/ui/toast";

const YoutubeIcon = (props: React.SVGProps<SVGSVGElement>) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    width="1em"
    height="1em"
    className={props.className}
    {...props}
  >
    <path d="M23.498 6.163a3.003 3.003 0 0 0-2.11-2.11C19.518 3.545 12 3.545 12 3.545s-7.518 0-9.388.508a3.003 3.003 0 0 0-2.11 2.11C0 8.033 0 12 0 12s0 3.967.502 5.837a3.003 3.003 0 0 0 2.11 2.11c1.87.508 9.388.508 9.388.508s7.518 0 9.388-.508a3.003 3.003 0 0 0 2.11-2.11C24 15.967 24 12 24 12s0-3.967-.502-5.837zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
  </svg>
);

export default function SettingsPage() {
  const { showToast } = useToast();
  const [apiKey, setApiKey] = useState("••••••••••••••••••••••••••••••••");
  const [name, setName] = useState("John Doe");
  const [email, setEmail] = useState("john.doe@example.com");
  const [isSaving, setIsSaving] = useState(false);

  // Custom Scheduler Slots State
  const [slots, setSlots] = useState<string[]>(["04:00 AM", "07:00 PM", "11:00 PM"]);
  const [newSlot, setNewSlot] = useState("12:00");

  // YouTube OAuth Integration State
  const [ytStatus, setYtStatus] = useState<{
    connected: boolean;
    channel_name?: string;
    channel_id?: string;
    profile_picture?: string;
    error?: string;
  } | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);

  const fetchSlots = async () => {
    try {
      const res = await fetch("/api/settings/scheduler");
      const data = await res.json();
      if (data.success && data.slots) {
        setSlots(data.slots);
      }
    } catch (e) {
      console.error("Failed to load upload slots:", e);
    }
  };

  const fetchYtStatus = async () => {
    try {
      const res = await fetch("/api/youtube");
      const data = await res.json();
      setYtStatus(data);
    } catch (e) {
      setYtStatus({ connected: false, error: "Failed to connect to API server." });
    }
  };

  useEffect(() => {
    fetchSlots();
    fetchYtStatus();
  }, []);

  const handleAddSlot = () => {
    if (!newSlot) return;
    const timeParts = newSlot.split(":");
    let hour = parseInt(timeParts[0]);
    const minute = parseInt(timeParts[1] || "0");
    const ampm = hour >= 12 ? "PM" : "AM";
    let displayHour = hour % 12;
    if (displayHour === 0) displayHour = 12;
    const formattedSlot = `${displayHour.toString().padStart(2, "0")}:${minute.toString().padStart(2, "0")} ${ampm}`;
    
    if (slots.includes(formattedSlot)) {
      showToast("This upload slot is already added.", "error");
      return;
    }
    
    const updatedSlots = [...slots, formattedSlot].sort((a, b) => {
      const parse = (s: string) => {
        const parts = s.split(" ");
        const time = parts[0].split(":");
        let h = parseInt(time[0]);
        const m = parseInt(time[1]);
        const pm = parts[1] === "PM";
        if (pm && h < 12) h += 12;
        if (!pm && h === 12) h = 0;
        return h * 60 + m;
      };
      return parse(a) - parse(b);
    });
    
    setSlots(updatedSlots);
    showToast("Slot added. Click Save Changes to save.", "info");
  };

  const handleRemoveSlot = (index: number) => {
    const updated = slots.filter((_, idx) => idx !== index);
    setSlots(updated);
    showToast("Slot removed. Click Save Changes to save.", "info");
  };

  const handleReconnect = async () => {
    setIsConnecting(true);
    showToast("Launching browser login flow...", "info");
    try {
      const res = await fetch("/api/youtube", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reconnect" }),
      });
      const data = await res.json();
      setYtStatus(data);
      if (data.connected) {
        showToast("✓ YouTube Channel Connected successfully!", "success");
      } else {
        showToast(`Failed: ${data.error || "Authentication cancelled"}`, "error");
      }
    } catch (e) {
      showToast("Authentication process encountered an error.", "error");
    } finally {
      setIsConnecting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);

    try {
      const res = await fetch("/api/settings/scheduler", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slots })
      });
      const data = await res.json();
      if (data.success) {
        showToast("Settings and upload slots saved successfully!", "success");
      } else {
        showToast(data.error || "Failed to save scheduler settings.", "error");
      }
    } catch (err) {
      showToast("Network error saving settings.", "error");
    } finally {
      setIsSaving(false);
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

        <div className="flex-1 p-8 max-w-4xl mx-auto w-full space-y-8">
          {/* Header */}
          <div>
            <h2 className="text-2xl font-extrabold text-white tracking-wide">
              Workspace Settings
            </h2>
            <p className="text-xs text-gray-400 mt-1">
              Configure your user profile, billing details, and AI API keys.
            </p>
          </div>

          <form onSubmit={handleSave} className="space-y-6">
            {/* API Keys Card */}
            <Card className="border border-white/5 bg-white/[0.01]">
              <CardHeader className="p-0 mb-4">
                <CardTitle className="text-sm flex items-center gap-1.5">
                  <Key className="h-4 w-4 text-violet-400" />
                  API Configuration
                </CardTitle>
                <CardDescription>
                  Enter your credentials. These keys remain securely stored on your local server.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-400">Gemini API Key</label>
                  <input
                    type="password"
                    suppressHydrationWarning
                    placeholder="Enter your GEMINI_API_KEY"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-3 px-4 text-xs text-white placeholder-gray-500 outline-none focus:border-violet-500/50 focus:ring-1 focus:ring-violet-500/30 transition-all"
                  />
                  <span className="text-[10px] text-gray-500 italic block mt-1">
                    Get a key from the Google AI Studio console.
                  </span>
                </div>
              </CardContent>
            </Card>

            {/* Profile Settings */}
            <Card className="border border-white/5 bg-white/[0.01]">
              <CardHeader className="p-0 mb-4">
                <CardTitle className="text-sm flex items-center gap-1.5">
                  <User className="h-4 w-4 text-pink-400" />
                  Profile Workspace
                </CardTitle>
                <CardDescription>
                  Modify the display credentials of your SaaS account workspace.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-400">Full Name</label>
                    <input
                      type="text"
                      suppressHydrationWarning
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-3 px-4 text-xs text-white outline-none focus:border-violet-500/50 transition-all"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-400">Email Address</label>
                    <input
                      type="email"
                      suppressHydrationWarning
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-3 px-4 text-xs text-white outline-none focus:border-violet-500/50 transition-all"
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Daily Upload Slots Card */}
            <Card className="border border-white/5 bg-white/[0.01]">
              <CardHeader className="p-0 mb-4">
                <CardTitle className="text-sm flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-violet-400" />
                  Daily Upload Slots
                </CardTitle>
                <CardDescription>
                  Configure the daily time slots that the AI Smart Scheduler will use to space uploads chronologically.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0 space-y-4">
                <div className="flex flex-wrap gap-2.5">
                  {slots.map((slot, index) => (
                    <div key={slot} className="flex items-center space-x-2.5 bg-white/5 border border-white/10 px-3.5 py-1.5 rounded-xl text-xs font-bold text-gray-200">
                      <span>{slot}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveSlot(index)}
                        className="text-gray-500 hover:text-red-400 transition-colors font-bold text-sm leading-none"
                      >
                        &times;
                      </button>
                    </div>
                  ))}
                  {slots.length === 0 && (
                    <span className="text-xs text-gray-500 italic">No slots defined. Defaulting to standard slots.</span>
                  )}
                </div>

                <div className="flex items-center gap-3 pt-2">
                  <input
                    type="time"
                    suppressHydrationWarning
                    value={newSlot}
                    onChange={(e) => setNewSlot(e.target.value)}
                    className="bg-white/[0.02] border border-white/10 rounded-xl py-2 px-3.5 text-xs text-white outline-none focus:border-violet-500/50 transition-all"
                  />
                  <Button
                    variant="glass"
                    type="button"
                    onClick={handleAddSlot}
                    className="text-xs font-bold py-2 border-white/10"
                  >
                    Add Upload Slot
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* YouTube Integration Card */}
            <Card className="border border-white/5 bg-white/[0.01]">
              <CardHeader className="p-0 mb-4">
                <CardTitle className="text-sm flex items-center gap-1.5">
                  <YoutubeIcon className="h-4 w-4 text-red-500" />
                  YouTube Channel Connection
                </CardTitle>
                <CardDescription>
                  Connect your YouTube channel to enable automatic video uploading.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                {ytStatus === null ? (
                  <div className="text-xs text-gray-400 animate-pulse">Loading channel connection status...</div>
                ) : ytStatus.connected ? (
                  <div className="flex flex-col md:flex-row items-start md:items-center justify-between p-4 rounded-xl bg-green-500/[0.02] border border-green-500/10 gap-4">
                    <div className="flex items-center space-x-3.5">
                      {ytStatus.profile_picture ? (
                        <img
                          src={ytStatus.profile_picture}
                          alt="Profile"
                          className="w-10 h-10 rounded-full border border-white/10 shadow-lg object-cover"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-red-500 to-pink-500 flex items-center justify-center font-bold text-white text-xs border border-white/10 shadow-lg">
                          YT
                        </div>
                      )}
                      <div className="flex flex-col">
                        <span className="text-xs font-extrabold text-white flex items-center gap-1.5">
                          ✓ YouTube Channel Connected
                        </span>
                        <span className="text-[11px] font-bold text-gray-300 mt-0.5">{ytStatus.channel_name}</span>
                        <span className="text-[9px] text-gray-500 mt-0.5 font-mono">ID: {ytStatus.channel_id}</span>
                      </div>
                    </div>
                    <Button
                      variant="outline"
                      type="button"
                      onClick={handleReconnect}
                      isLoading={isConnecting}
                      disabled={isConnecting}
                      className="text-xs font-bold border-white/10 hover:bg-white/[0.03] text-gray-300"
                    >
                      <RefreshCw className="h-3 w-3 mr-1.5" />
                      Reconnect Channel
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-col md:flex-row items-start md:items-center justify-between p-4 rounded-xl bg-red-500/[0.02] border border-red-500/10 gap-4">
                    <div className="space-y-0.5">
                      <span className="text-xs font-bold text-white block">No Channel Connected</span>
                      <span className="text-[10px] text-gray-400 block">
                        {ytStatus.error || "Connect your YouTube account to automatically upload your generated Shorts."}
                      </span>
                    </div>
                    <Button
                      variant="primary"
                      type="button"
                      onClick={handleReconnect}
                      isLoading={isConnecting}
                      disabled={isConnecting}
                      className="bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold px-4 py-2 rounded-xl"
                    >
                      <YoutubeIcon className="h-4 w-4 mr-1.5" />
                      Connect Channel
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Billing/Credits Settings */}
            <Card className="border border-white/5 bg-white/[0.01]">
              <CardHeader className="p-0 mb-4">
                <CardTitle className="text-sm flex items-center gap-1.5">
                  <CreditCard className="h-4 w-4 text-cyan-400" />
                  Subscription Plan
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0 flex items-center justify-between p-4 rounded-xl bg-white/[0.02] border border-white/5">
                <div className="space-y-0.5">
                  <span className="text-xs font-bold text-white block">ShortsGen Pro Account</span>
                  <span className="text-[10px] text-gray-400 block">Renews on August 2, 2026. Includes GPU priority rendering.</span>
                </div>
                <span className="bg-violet-600/20 text-violet-400 text-xs font-extrabold px-3.5 py-1.5 rounded-xl border border-violet-500/30">
                  Active
                </span>
              </CardContent>
            </Card>

            {/* Action Row */}
            <div className="flex justify-end pt-2">
              <Button variant="primary" type="submit" isLoading={isSaving} disabled={isSaving}>
                <Save className="h-4 w-4 mr-1.5" />
                Save Changes
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
