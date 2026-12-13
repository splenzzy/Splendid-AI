import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AppLogo } from './AppLogo';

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
      initial={{ opacity: 0, y: 16, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        type: 'spring',
        stiffness: 360,
        damping: 28,
        mass: 0.82,
        opacity: { duration: 0.2, ease: [0.16, 1, 0.3, 1] },
      }}
      role="status"
      aria-live="polite"
      className="flex items-start gap-3.5 py-2"
    >
      {/* Pulsing Application Logo Avatar */}
      <div className="mt-0.5 shrink-0">
        <AppLogo size="sm" rounded="full" pulse />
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
