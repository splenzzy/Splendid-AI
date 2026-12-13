import React, { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

interface ThinkingIndicatorProps {
  steps: string[];
}

export function ThinkingIndicator({ steps }: ThinkingIndicatorProps) {
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    setStepIndex(0);
    if (steps.length <= 1) return;

    const timer = window.setInterval(() => {
      setStepIndex((prev) => (prev < steps.length - 1 ? prev + 1 : prev));
    }, 1350);

    return () => window.clearInterval(timer);
  }, [steps]);

  const currentText = steps[stepIndex] || 'Thinking...';

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      role="status"
      aria-live="polite"
      className="flex items-start gap-3.5 py-2"
    >
      {/* Glowing Pulsing Gradient Orb */}
      <div className="relative mt-0.5 shrink-0">
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full bg-gradient-to-tr from-blue-500/60 via-indigo-400/60 to-cyan-400/60 blur-md animate-pulse"
        />
        <div className="relative w-7 h-7 rounded-full bg-gradient-to-tr from-blue-600 via-indigo-500 to-cyan-400 flex items-center justify-center shadow-[0_0_16px_rgba(59,130,246,0.4)]">
          <Sparkles className="w-3.5 h-3.5 text-white animate-pulse" />
        </div>
      </div>

      {/* Transitioning Status + Shimmer Lines */}
      <div className="flex-1 min-w-0 space-y-3 pt-1">
        <div className="h-5 overflow-hidden flex items-center">
          <AnimatePresence mode="wait">
            <motion.span
              key={currentText}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="text-xs font-medium text-zinc-300 tracking-wide"
            >
              {currentText}
            </motion.span>
          </AnimatePresence>
        </div>

        <div className="space-y-2 max-w-lg" aria-hidden="true">
          <div className="h-2.5 w-[88%] rounded-full animate-shimmer" />
          <div className="h-2.5 w-[70%] rounded-full animate-shimmer" />
          <div className="h-2.5 w-[48%] rounded-full animate-shimmer" />
        </div>
      </div>
    </motion.div>
  );
}
