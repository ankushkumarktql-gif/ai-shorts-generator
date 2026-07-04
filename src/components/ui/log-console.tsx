"use client";

import React, { useEffect, useRef } from "react";
import { Terminal } from "lucide-react";
import { cn } from "@/lib/utils";

interface LogLine {
  timestamp: string;
  type: "info" | "success" | "warning" | "error";
  message: string;
}

interface LogConsoleProps {
  logs: LogLine[];
  className?: string;
}

export const LogConsole: React.FC<LogConsoleProps> = ({ logs, className }) => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }, [logs]);

  const getTypeColor = (type: LogLine["type"]) => {
    switch (type) {
      case "success":
        return "text-emerald-400";
      case "warning":
        return "text-amber-400";
      case "error":
        return "text-red-400";
      default:
        return "text-gray-300";
    }
  };

  return (
    <div
      className={cn(
        "flex flex-col border border-white/10 rounded-xl bg-black/60 backdrop-blur-md overflow-hidden font-mono text-xs",
        className
      )}
    >
      <div className="flex items-center justify-between px-4 py-2 border-b border-white/5 bg-white/5">
        <div className="flex items-center space-x-2 text-gray-400">
          <Terminal className="h-3.5 w-3.5" />
          <span className="font-semibold tracking-wider uppercase text-[10px]">
            Live Logs Console
          </span>
        </div>
        <div className="flex space-x-1.5">
          <span className="w-2 h-2 rounded-full bg-red-500/50" />
          <span className="w-2 h-2 rounded-full bg-amber-500/50" />
          <span className="w-2 h-2 rounded-full bg-emerald-500/50" />
        </div>
      </div>

      <div
        ref={containerRef}
        className="flex-1 p-4 overflow-y-auto max-h-60 space-y-1.5 custom-scrollbar min-h-36"
      >
        {logs.length === 0 ? (
          <div className="text-gray-600 italic">No logs generated yet. Awaiting process trigger...</div>
        ) : (
          logs.map((log, idx) => (
            <div key={idx} className="flex items-start space-x-2 leading-relaxed">
              <span className="text-gray-600 shrink-0 select-none">
                [{log.timestamp}]
              </span>
              <span className={cn("break-all", getTypeColor(log.type))}>
                {log.message}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
