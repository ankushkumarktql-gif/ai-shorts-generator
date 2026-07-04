"use client";

import React from "react";
import Link from "next/link";
import { Sparkles, User, Bell, Search, Settings } from "lucide-react";
import { Button } from "../ui/button";

interface NavbarProps {
  showSearch?: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({ showSearch = true }) => {
  return (
    <header className="h-16 border-b border-white/5 bg-[#030712]/40 backdrop-blur-md flex items-center justify-between px-8 sticky top-0 z-20 w-full">
      {/* Left items - Search input */}
      <div className="flex-1 max-w-sm">
        {showSearch && (
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
            <input
              type="text"
              placeholder="Search shorts, projects..."
              className="w-full bg-white/[0.02] hover:bg-white/[0.04] border border-white/5 focus:border-violet-500/50 rounded-xl py-2 pl-10 pr-4 text-xs text-white placeholder-gray-500 outline-none transition-all"
            />
          </div>
        )}
      </div>

      {/* Right items - Actions */}
      <div className="flex items-center space-x-4">
        {/* Token Balance indicator */}
        <div className="flex items-center space-x-1.5 px-3 py-1.5 bg-violet-600/10 border border-violet-500/20 rounded-full">
          <Sparkles className="h-3.5 w-3.5 text-violet-400" />
          <span className="text-[10px] font-bold text-violet-300 uppercase tracking-wide">
            150 Credits left
          </span>
        </div>

        {/* Notifications Button */}
        <button className="p-2 text-gray-400 hover:text-white rounded-xl hover:bg-white/5 border border-transparent hover:border-white/5 transition-all cursor-pointer relative">
          <Bell className="h-4 w-4" />
          <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-pink-500 shadow-[0_0_5px_rgba(236,72,153,0.8)]" />
        </button>

        {/* Profile Link */}
        <Link
          href="/settings"
          className="p-2 text-gray-400 hover:text-white rounded-xl hover:bg-white/5 border border-transparent hover:border-white/5 transition-all"
        >
          <Settings className="h-4 w-4" />
        </Link>
      </div>
    </header>
  );
};
