"use client";

import Link from "next/link";
import { Sparkles, Video, Play, CheckCircle2, ChevronRight, Terminal, Heart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { motion } from "framer-motion";

export default function LandingPage() {
  const features = [
    {
      title: "AI Highlight Extraction",
      desc: "Gemini AI analyzes transcript context to find the most viral, hook-heavy hooks.",
      icon: Sparkles
    },
    {
      title: "9:16 Portrait Cropping",
      desc: "Smart cropping scales landscape 16:9 videos into mobile-optimized 1080x1920 formats.",
      icon: Video
    },
    {
      title: "Hardcoded Captions",
      desc: "Burn high-contrast styled captions dynamically into video frames.",
      icon: Terminal
    }
  ];

  return (
    <div className="relative min-h-screen overflow-hidden flex flex-col justify-between">
      {/* Background Blobs */}
      <div className="gradient-bg" />
      <div className="gradient-blob blob-1" />
      <div className="gradient-blob blob-2" />
      <div className="gradient-blob blob-3" />

      {/* Header */}
      <header className="w-full h-20 px-8 flex items-center justify-between border-b border-white/5 bg-[#030712]/30 backdrop-blur-md sticky top-0 z-50">
        <Link href="/" className="flex items-center space-x-2.5">
          <div className="p-2 bg-gradient-to-tr from-violet-600 to-pink-500 rounded-xl shadow-lg">
            <Sparkles className="h-5 w-5 text-white" />
          </div>
          <span className="font-extrabold text-lg text-white bg-clip-text bg-gradient-to-r from-white to-gray-400">
            ShortsGen
          </span>
        </Link>
        <div className="flex items-center space-x-4">
          <Link href="/login">
            <Button variant="ghost" size="sm">Sign In</Button>
          </Link>
          <Link href="/signup">
            <Button variant="primary" size="sm">Start Free</Button>
          </Link>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1 flex flex-col items-center justify-center text-center px-6 py-20 max-w-5xl mx-auto space-y-12 z-10">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="space-y-6"
        >
          <span className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 bg-violet-600/10 border border-violet-500/20 rounded-full text-violet-400 text-xs font-bold uppercase tracking-wider">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Powered by Gemini 1.5 Flash</span>
          </span>
          <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight text-white leading-tight">
            Turn Long Videos Into{" "}
            <span className="bg-clip-text text-transparent bg-gradient-to-r from-violet-400 via-pink-400 to-cyan-400">
              Viral Shorts
            </span>{" "}
            In Seconds
          </h1>
          <p className="text-gray-400 text-base md:text-lg max-w-2xl mx-auto leading-relaxed">
            Automate video clipping, transcript analysis, vertical conversion, and styled hardcoded captions utilizing state-of-the-art AI.
          </p>
        </motion.div>

        {/* CTA Button */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.2, duration: 0.5 }}
          className="flex flex-col sm:flex-row gap-4 justify-center"
        >
          <Link href="/dashboard">
            <Button variant="primary" size="lg" className="w-full sm:w-auto font-semibold">
              Get Started Now
              <ChevronRight className="h-4 w-4 ml-1" />
            </Button>
          </Link>
          <a href="#features">
            <Button variant="glass" size="lg" className="w-full sm:w-auto">
              View Features
            </Button>
          </a>
        </motion.div>

        {/* Mock Preview Cards */}
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4, duration: 0.6 }}
          className="w-full pt-10"
        >
          <div className="relative rounded-2xl overflow-hidden border border-white/10 shadow-2xl bg-black/40 p-4 aspect-[16/9] max-w-3xl mx-auto backdrop-blur-xl">
            <div className="absolute inset-0 flex items-center justify-center bg-black/40">
              <div className="p-5 bg-white/10 rounded-full border border-white/20 hover:scale-105 transition-transform cursor-pointer">
                <Play className="h-8 w-8 text-white fill-current" />
              </div>
            </div>
            <div className="w-full h-full bg-gradient-to-br from-violet-950/20 to-cyan-950/20 rounded-xl" />
          </div>
        </motion.div>

        {/* Feature Grid */}
        <div id="features" className="grid grid-cols-1 md:grid-cols-3 gap-6 w-full pt-20">
          {features.map((feat, idx) => {
            const Icon = feat.icon;
            return (
              <Card key={idx} className="text-left border border-white/5 bg-white/[0.02]">
                <div className="p-3 bg-violet-600/10 border border-violet-500/20 rounded-xl text-violet-400 w-fit mb-4">
                  <Icon className="h-6 w-6" />
                </div>
                <h3 className="text-lg font-bold text-white mb-2">{feat.title}</h3>
                <p className="text-sm text-gray-400 leading-relaxed">{feat.desc}</p>
              </Card>
            );
          })}
        </div>
      </main>

      {/* Footer */}
      <footer className="w-full border-t border-white/5 py-8 text-center text-xs text-gray-500 z-10 bg-black/20 flex flex-col items-center justify-center space-y-2">
        <p>© 2026 ShortsGen AI SaaS. All rights reserved.</p>
        <p className="flex items-center space-x-1">
          <span>Crafted with</span>
          <Heart className="h-3 w-3 text-pink-500 fill-current" />
          <span>for creators worldwide.</span>
        </p>
      </footer>
    </div>
  );
}
