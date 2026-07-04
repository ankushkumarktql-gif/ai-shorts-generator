"use client";

import React from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

interface ProgressBarProps {
  value: number; // 0 to 100
  label?: string;
  statusText?: string;
  className?: string;
  showPercentage?: boolean;
  isFailed?: boolean;
}

export const ProgressBar: React.FC<ProgressBarProps> = ({
  value,
  label,
  statusText,
  className,
  showPercentage = true,
  isFailed = false,
}) => {
  const percentage = Math.min(Math.max(value, 0), 100);

  return (
    <div className={cn("w-full space-y-2", className)}>
      <div className="flex justify-between items-center text-xs font-medium">
        {label ? (
          <span className="text-gray-300">{label}</span>
        ) : (
          <span className="text-gray-400">Processing</span>
        )}
        {showPercentage && (
          <span className={cn(
            "font-semibold",
            isFailed ? "text-red-400" : percentage === 100 ? "text-emerald-400" : "text-violet-400"
          )}>{Math.round(percentage)}%</span>
        )}
      </div>

      <div className="h-2 w-full bg-white/5 rounded-full overflow-hidden border border-white/10 relative">
        <motion.div
          className={cn(
            "h-full rounded-full",
            isFailed
              ? "bg-gradient-to-r from-red-650 to-rose-550"
              : percentage === 100
              ? "bg-gradient-to-r from-emerald-500 to-teal-500"
              : "bg-gradient-to-r from-violet-650 via-pink-500 to-cyan-500"
          )}
          initial={{ width: 0 }}
          animate={{ width: `${percentage}%` }}
          transition={{ duration: 0.5, ease: "easeOut" }}
        />
        {/* Glow effect on the edge of progress */}
        {percentage > 0 && percentage < 100 && !isFailed && (
          <div
            className="absolute top-0 bottom-0 w-8 bg-gradient-to-r from-transparent to-white/30 filter blur-sm"
            style={{ left: `calc(${percentage}% - 32px)` }}
          />
        )}
      </div>

      {statusText && (
        <p className={cn(
          "text-[10px] italic",
          isFailed ? "text-red-400/90 font-medium" : "text-gray-500 animate-pulse"
        )}>{statusText}</p>
      )}
    </div>
  );
};
