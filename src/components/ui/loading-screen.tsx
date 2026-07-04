"use client";

import React from "react";
import { motion } from "framer-motion";

interface LoadingScreenProps {
  message?: string;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  message = "Loading AI generator modules...",
}) => {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#030712]/80 backdrop-blur-xl">
      <div className="relative flex flex-col items-center justify-center p-8 text-center">
        {/* Outer glowing ring */}
        <motion.div
          className="absolute w-24 h-24 rounded-full border border-violet-500/30"
          animate={{
            rotate: 360,
            scale: [1, 1.05, 1],
          }}
          transition={{
            duration: 3,
            repeat: Infinity,
            ease: "linear",
          }}
        />
        {/* Inner spinning loader */}
        <motion.div
          className="w-16 h-16 rounded-full border-t-2 border-r-2 border-violet-500 border-transparent"
          animate={{ rotate: 360 }}
          transition={{
            duration: 1,
            repeat: Infinity,
            ease: "linear",
          }}
        />

        <div className="mt-8 space-y-2">
          <h3 className="text-md font-bold text-white tracking-wide uppercase">
            AI Shorts Generator
          </h3>
          <p className="text-xs text-violet-400/80 animate-pulse font-medium">
            {message}
          </p>
        </div>
      </div>
    </div>
  );
};
