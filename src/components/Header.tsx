import React from 'react';
import { Menu, PanelLeftClose, PanelLeftOpen, SlidersHorizontal, Sparkles } from 'lucide-react';
import type { IntelligenceMode } from '../types';

interface HeaderProps {
  chatTitle: string;
  intelligenceMode: IntelligenceMode;
  customInstructionsActive: boolean;
  desktopSidebarOpen: boolean;
  onToggleDesktopSidebar: () => void;
  onOpenMobileSidebar: () => void;
  onOpenChatSettings: () => void;
}

const MODE_LABELS: Record<IntelligenceMode, string> = {
  auto: 'Smart Auto',
  council: 'Council',
  compare: 'Compare',
  manual: 'Manual',
};

export function Header({
  chatTitle,
  intelligenceMode,
  customInstructionsActive,
  desktopSidebarOpen,
  onToggleDesktopSidebar,
  onOpenMobileSidebar,
  onOpenChatSettings,
}: HeaderProps) {
  return (
    <header className="h-12 shrink-0 border-b border-white/[0.07] backdrop-blur-md bg-black/40 px-4 lg:px-6 flex items-center justify-between gap-4 z-20">
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          aria-label="Open navigation sidebar"
          className="lg:hidden p-2 -ml-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0"
        >
          <Menu className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onToggleDesktopSidebar}
          aria-label={desktopSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          className="hidden lg:flex p-1.5 -ml-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors min-h-[34px] min-w-[34px] items-center justify-center shrink-0"
        >
          {desktopSidebarOpen ? (
            <PanelLeftClose className="w-4 h-4" />
          ) : (
            <PanelLeftOpen className="w-4 h-4" />
          )}
        </button>

        <h1 className="text-[13px] font-medium text-zinc-200 truncate font-display tracking-tight">
          {chatTitle || 'SPLENDID AI'}
        </h1>
      </div>

      <button
        type="button"
        onClick={onOpenChatSettings}
        aria-label="Configure custom instructions, AI mode, and chat settings"
        className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.05] hover:bg-white/[0.09] border border-white/10 text-[11px] font-medium text-zinc-300 hover:text-white transition-colors whitespace-nowrap shrink-0 min-h-[30px]"
      >
        <SlidersHorizontal className="w-3 h-3 text-blue-400 shrink-0" />
        <span className="hidden sm:inline">{MODE_LABELS[intelligenceMode]}</span>
        {customInstructionsActive && (
          <>
            <span className="hidden sm:inline text-zinc-600" aria-hidden="true">
              ·
            </span>
            <span className="hidden sm:inline-flex items-center gap-1 text-blue-300">
              <Sparkles className="w-3 h-3" />
              <span>Custom Rules</span>
            </span>
          </>
        )}
        <span className="sm:hidden">Settings</span>
      </button>
    </header>
  );
}
