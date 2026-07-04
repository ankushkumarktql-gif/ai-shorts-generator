"use client";

import React from "react";
import { FolderOpen } from "lucide-react";
import { Card } from "./card";
import { Button } from "./button";
import { motion } from "framer-motion";

interface EmptyStateProps {
  title: string;
  description: string;
  actionText?: string;
  onAction?: () => void;
  icon?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  actionText,
  onAction,
  icon,
}) => {
  return (
    <Card className="flex flex-col items-center justify-center p-12 text-center border border-white/5 bg-white/[0.02] backdrop-blur-xl rounded-2xl max-w-lg mx-auto">
      <motion.div
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 0.1 }}
        className="p-4 bg-white/5 rounded-full border border-white/10 text-gray-400 mb-4"
      >
        {icon || <FolderOpen className="h-8 w-8 text-violet-400" />}
      </motion.div>
      <h3 className="text-lg font-semibold text-white mb-2">{title}</h3>
      <p className="text-sm text-gray-400 max-w-sm mb-6 leading-relaxed">
        {description}
      </p>
      {actionText && onAction && (
        <Button variant="primary" onClick={onAction}>
          {actionText}
        </Button>
      )}
    </Card>
  );
};
