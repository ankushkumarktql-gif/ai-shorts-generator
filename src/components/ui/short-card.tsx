"use client";

import React, { useState } from "react";
import { Download, Trash2, Share2, Play, ExternalLink, Calendar } from "lucide-react";
import { Card } from "./card";
import { Button } from "./button";
import { motion } from "framer-motion";
import { Modal } from "./modal";
import { VideoPlayer } from "./video-player";

export interface ShortItem {
  id: string;
  title: string;
  duration: string;
  status: "processing" | "completed" | "failed";
  timestamp: string;
  youtubeUrl?: string;
  videoUrl?: string;
  posterUrl?: string;
  description?: string;
  filename?: string;
  score?: number;
  confidence_score?: number;
  estimated_audience?: string;
  recommended_upload_time?: string;
  hook?: string;
  category?: string;
  hashtags?: string[];
}

interface ShortCardProps {
  short: ShortItem;
  onDelete?: (id: string) => void;
  onShare?: (short: ShortItem) => void;
  onSchedule?: (short: ShortItem) => void;
}

export const ShortCard: React.FC<ShortCardProps> = ({ short, onDelete, onShare, onSchedule }) => {
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);

  const handleDownload = () => {
    if (!short.videoUrl) return;
    const link = document.createElement("a");
    link.href = short.videoUrl;
    link.download = `${short.title.toLowerCase().replace(/\s+/g, "-")}.mp4`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <>
      <Card className="flex flex-col h-full overflow-hidden p-0 relative border border-white/5 hover:border-violet-500/20 group">
        {/* Video Thumbnail Area */}
        <div className="relative aspect-[9/16] bg-black/40 overflow-hidden w-full max-h-72">
          {short.posterUrl ? (
            <img
              src={short.posterUrl}
              alt={short.title}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-violet-950/20 to-pink-950/20 text-gray-500">
              <Play className="h-10 w-10 text-violet-500/40" />
            </div>
          )}

          {short.status === "completed" && (
            <button
              onClick={() => setIsPreviewOpen(true)}
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 p-3.5 bg-violet-600/90 text-white rounded-full border border-violet-500 shadow-[0_0_20px_rgba(139,92,246,0.6)] scale-90 group-hover:scale-100 transition-all duration-300 cursor-pointer"
            >
              <Play className="h-5 w-5 fill-current" />
            </button>
          )}

          {short.status === "processing" && (
            <div className="absolute inset-0 bg-black/75 backdrop-blur-sm flex flex-col items-center justify-center p-4 text-center">
              <div className="w-8 h-8 rounded-full border-2 border-t-violet-500 border-white/10 animate-spin mb-3" />
              <p className="text-xs font-semibold text-white">Generating AI Short...</p>
              <p className="text-[10px] text-gray-400 mt-1">Transcribing & cutting video</p>
            </div>
          )}

          {short.status === "failed" && (
            <div className="absolute inset-0 bg-black/75 backdrop-blur-sm flex flex-col items-center justify-center p-4 text-center">
              <span className="text-red-500 text-xs font-bold mb-1">Processing Failed</span>
              <p className="text-[10px] text-gray-400">Failed to identify clean segments</p>
            </div>
          )}

          <div className="absolute top-3 right-3 bg-black/60 backdrop-blur-md px-2 py-0.5 rounded text-[10px] text-gray-300 font-semibold border border-white/5">
            {short.duration}
          </div>
        </div>

        {/* Short Text Info */}
        <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
          <div className="space-y-1">
            <h4 className="font-semibold text-sm text-white line-clamp-1 group-hover:text-violet-400 transition-colors">
              {short.title}
            </h4>
            <div className="flex items-center text-[10px] text-gray-500 space-x-1">
              <span>{short.timestamp}</span>
              {short.youtubeUrl && (
                <>
                  <span>•</span>
                  <a
                    href={short.youtubeUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-cyan-400 inline-flex items-center space-x-0.5"
                  >
                    <span>Source</span>
                    <ExternalLink className="h-2 w-2" />
                  </a>
                </>
              )}
            </div>
          </div>

          {/* Action Row */}
          <div className="flex justify-between items-center gap-1.5 pt-2 border-t border-white/5">
            <Button
              variant="glass"
              size="sm"
              className="flex-1 text-xs py-1"
              disabled={short.status !== "completed"}
              onClick={handleDownload}
            >
              <Download className="h-3.5 w-3.5 mr-1" />
              Get
            </Button>
            {onShare && (
              <Button
                variant="outline"
                size="sm"
                className="py-1 px-2.5"
                disabled={short.status !== "completed"}
                onClick={() => onShare(short)}
              >
                <Share2 className="h-3.5 w-3.5" />
              </Button>
            )}
            {onSchedule && (
              <Button
                variant="outline"
                size="sm"
                className="py-1 px-2.5 border-white/5"
                disabled={short.status !== "completed"}
                onClick={() => onSchedule(short)}
              >
                <Calendar className="h-3.5 w-3.5 text-violet-400" />
              </Button>
            )}
            {onDelete && (
              <Button
                variant="danger"
                size="sm"
                className="py-1 px-2.5"
                onClick={() => onDelete(short.id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Video Preview Modal */}
      {isPreviewOpen && short.videoUrl && (
        <Modal
          isOpen={isPreviewOpen}
          onClose={() => setIsPreviewOpen(false)}
          title={short.title}
          className="max-w-3xl"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 py-2">
            <VideoPlayer src={short.videoUrl} poster={short.posterUrl} className="w-full" />
            <div className="space-y-4">
              <div>
                <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider">AI Virality Insights</h4>
                <div className="flex items-center space-x-2.5 mt-2">
                  <span className="text-2xl font-extrabold text-violet-400">{short.score || 75}%</span>
                  <span className="text-[10px] text-gray-500 font-semibold uppercase">Viral Score</span>
                </div>
                <div className="w-full bg-white/5 rounded-full h-1.5 mt-1 overflow-hidden">
                  <div className="bg-violet-500 h-full rounded-full" style={{ width: `${short.score || 75}%` }} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 border-t border-b border-white/5 py-3">
                <div>
                  <span className="text-[10px] text-gray-500 font-bold block uppercase tracking-wider">Audience Target</span>
                  <span className="text-xs font-semibold text-white mt-0.5 block">{short.estimated_audience || "Global"}</span>
                </div>
                <div>
                  <span className="text-[10px] text-gray-500 font-bold block uppercase tracking-wider">Upload Window</span>
                  <span className="text-xs font-semibold text-white mt-0.5 block">{short.recommended_upload_time || "07:30 PM IST"}</span>
                </div>
                <div>
                  <span className="text-[10px] text-gray-500 font-bold block uppercase tracking-wider">AI Confidence</span>
                  <span className="text-xs font-semibold text-white mt-0.5 block">{short.confidence_score || 80}%</span>
                </div>
                <div>
                  <span className="text-[10px] text-gray-500 font-bold block uppercase tracking-wider">Category</span>
                  <span className="text-xs font-semibold text-white mt-0.5 block capitalize">{short.category || "educational"}</span>
                </div>
              </div>

              {short.hook && (
                <div className="space-y-1">
                  <span className="text-[10px] text-violet-400 font-bold block uppercase tracking-wider">Strong Hook (0-3s)</span>
                  <p className="text-[11px] text-gray-300 italic">"{short.hook}"</p>
                </div>
              )}

              {short.description && (
                <div className="space-y-1">
                  <span className="text-[10px] text-gray-500 font-bold block uppercase tracking-wider">AI Caption Description</span>
                  <p className="text-xs text-gray-400 leading-relaxed line-clamp-3">{short.description}</p>
                </div>
              )}

              {short.hashtags && short.hashtags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {short.hashtags.map((tag) => (
                    <span key={tag} className="text-[10px] font-semibold text-gray-400 px-2 py-0.5 bg-white/[0.02] border border-white/5 rounded-md">
                      {tag}
                    </span>
                  ))}
                </div>
              )}

              <div className="flex justify-start space-x-3 pt-4">
                <Button variant="primary" size="md" onClick={handleDownload}>
                  <Download className="h-4 w-4 mr-2" />
                  Download Short
                </Button>
                <Button variant="outline" size="md" onClick={() => setIsPreviewOpen(false)}>
                  Close
                </Button>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
};
