"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Video,
  FolderKanban,
  Settings,
  Sparkles,
  LogOut,
  ChevronRight,
  Terminal,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { motion } from "framer-motion";

interface SidebarProps {
  className?: string;
}

export const Sidebar: React.FC<SidebarProps> = ({ className }) => {
  const pathname = usePathname();

  const menuItems = [
    {
      name: "Dashboard",
      icon: LayoutDashboard,
      path: "/dashboard",
    },
    {
      name: "Generate Shorts",
      icon: Video,
      path: "/generate",
      highlight: true,
    },
    {
      name: "My Projects",
      icon: FolderKanban,
      path: "/projects",
    },
    {
      name: "Live Logs",
      icon: Terminal,
      path: "/logs",
    },
    {
      name: "Settings",
      icon: Settings,
      path: "/settings",
    },
  ];

  return (
    <aside
      className={cn(
        "w-64 border-r border-white/5 bg-[#08080c]/60 backdrop-blur-xl flex flex-col justify-between shrink-0 h-screen sticky top-0 z-30",
        className
      )}
    >
      <div className="flex flex-col flex-1 pt-6 overflow-y-auto">
        {/* Brand Header */}
        <div className="px-6 pb-6 flex items-center justify-between border-b border-white/5">
          <Link href="/dashboard" className="flex items-center space-x-2 group">
            <div className="p-2 bg-gradient-to-tr from-violet-600 to-pink-500 rounded-xl group-hover:shadow-[0_0_15px_rgba(139,92,246,0.5)] transition-all">
              <Sparkles className="h-5 w-5 text-white" />
            </div>
            <div>
              <span className="font-bold text-base tracking-wide text-white bg-clip-text bg-gradient-to-r from-white via-gray-100 to-gray-400">
                ShortsGen
              </span>
              <span className="text-[9px] uppercase tracking-widest text-violet-400 font-bold block">
                AI SaaS v1.0
              </span>
            </div>
          </Link>
        </div>

        {/* Navigation list */}
        <nav className="flex-1 px-4 py-6 space-y-1.5">
          {menuItems.map((item) => {
            const isActive = pathname === item.path;
            const Icon = item.icon;

            return (
              <Link
                key={item.name}
                href={item.path}
                className={cn(
                  "relative flex items-center justify-between px-4 py-3 rounded-xl text-sm font-medium transition-all group",
                  isActive
                    ? "text-white"
                    : "text-gray-400 hover:text-white hover:bg-white/[0.03]",
                  item.highlight &&
                    !isActive &&
                    "border border-violet-500/10 bg-violet-950/5 hover:bg-violet-950/10 text-violet-200"
                )}
              >
                {isActive && (
                  <motion.div
                    layoutId="activeNav"
                    className="absolute inset-0 bg-gradient-to-r from-violet-600/15 to-pink-500/5 border-l-2 border-violet-500 rounded-xl pointer-events-none"
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                  />
                )}

                <div className="flex items-center space-x-3 z-10">
                  <Icon
                    className={cn(
                      "h-4 w-4 transition-transform group-hover:scale-110",
                      isActive ? "text-violet-400" : "text-gray-400 group-hover:text-white"
                    )}
                  />
                  <span>{item.name}</span>
                </div>

                {item.highlight && (
                  <span className="z-10 bg-gradient-to-r from-violet-600 to-pink-500 text-[9px] text-white font-extrabold px-2 py-0.5 rounded-full uppercase scale-90 tracking-wider shadow-md">
                    New
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* User Footer info */}
      <div className="p-4 border-t border-white/5">
        <div className="flex items-center justify-between p-2 rounded-xl bg-white/[0.02] border border-white/5 mb-4">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-violet-500 to-pink-500 flex items-center justify-center font-bold text-white text-xs border border-white/10 shadow-lg">
              JD
            </div>
            <div className="flex flex-col">
              <span className="text-xs font-semibold text-white">John Doe</span>
              <span className="text-[9px] text-violet-400 font-medium">Pro Account</span>
            </div>
          </div>
          <ChevronRight className="h-3.5 w-3.5 text-gray-500" />
        </div>

        <Link
          href="/login"
          className="flex items-center space-x-3 px-4 py-2.5 rounded-xl text-xs font-medium text-red-400 hover:text-red-300 hover:bg-red-500/[0.05] border border-transparent hover:border-red-500/10 transition-all cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign Out</span>
        </Link>
      </div>
    </aside>
  );
};
