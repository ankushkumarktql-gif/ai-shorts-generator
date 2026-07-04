"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Sparkles, Mail, Lock, User, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";

export default function SignupPage() {
  const router = useRouter();
  const { showToast } = useToast();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !email || !password) {
      showToast("Please fill in all fields.", "error");
      return;
    }
    
    setIsLoading(true);
    // Simulate register success
    setTimeout(() => {
      setIsLoading(false);
      showToast("Account created successfully!", "success");
      router.push("/dashboard");
    }, 1200);
  };

  return (
    <div className="relative min-h-screen flex items-center justify-center p-6">
      <div className="gradient-bg" />
      <div className="gradient-blob blob-1" />
      <div className="gradient-blob blob-2" />

      <Card className="w-full max-w-md p-8 border border-white/10 shadow-2xl relative bg-[#090a10]/80 backdrop-blur-xl">
        <div className="flex flex-col items-center text-center mb-8 space-y-3">
          <Link href="/" className="p-2 bg-gradient-to-tr from-violet-600 to-pink-500 rounded-2xl shadow-lg">
            <Sparkles className="h-6 w-6 text-white" />
          </Link>
          <div>
            <h2 className="text-2xl font-extrabold text-white tracking-wide">Create Workspace</h2>
            <p className="text-xs text-gray-400 mt-1">Get started generating viral shorts for free</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-gray-300">Your Name</label>
            <div className="relative">
              <User className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
              <input
                type="text"
                placeholder="John Doe"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-2.5 pl-10 pr-4 text-sm text-white placeholder-gray-500 outline-none focus:border-violet-500/50 focus:ring-1 focus:ring-violet-500/30 transition-all"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-gray-300">Email Address</label>
            <div className="relative">
              <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
              <input
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-2.5 pl-10 pr-4 text-sm text-white placeholder-gray-500 outline-none focus:border-violet-500/50 focus:ring-1 focus:ring-violet-500/30 transition-all"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-gray-300">Password</label>
            <div className="relative">
              <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
              <input
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-white/[0.02] border border-white/10 rounded-xl py-2.5 pl-10 pr-4 text-sm text-white placeholder-gray-500 outline-none focus:border-violet-500/50 focus:ring-1 focus:ring-violet-500/30 transition-all"
              />
            </div>
          </div>

          <Button variant="primary" type="submit" className="w-full py-3 font-semibold mt-2" isLoading={isLoading}>
            Sign Up
            <ArrowRight className="h-4 w-4 ml-1.5" />
          </Button>
        </form>

        <div className="text-center mt-6">
          <span className="text-xs text-gray-400">
            Already have an account?{" "}
            <Link href="/login" className="text-violet-400 hover:text-violet-300 font-semibold">
              Sign In
            </Link>
          </span>
        </div>
      </Card>
    </div>
  );
}
