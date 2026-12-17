import { BarChart3, Menu, PanelLeftClose, PanelLeftOpen, SlidersHorizontal, Sparkles } from 'lucide-react';
import type { IntelligenceMode } from '../types';
import { AppLogo } from './AppLogo';

interface HeaderProps {
  chatTitle: string;
  intelligenceMode: IntelligenceMode;
  customInstructionsActive: boolean;
  desktopSidebarOpen: boolean;
  onToggleDesktopSidebar: () => void;
  onOpenMobileSidebar: () => void;
  onOpenChatSettings: () => void;
  onOpenChatAnalytics?: () => void;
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
  onOpenChatAnalytics,
}: HeaderProps) {
  const isHomeTitle = !chatTitle || chatTitle === 'SPLENDID AI';

  return (
    <header className="h-14 shrink-0 liquid-glass-header px-4 lg:px-6 flex items-center justify-between gap-3 z-20">
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          aria-label="Open navigation sidebar"
          className="lg:hidden p-2 -ml-2 rounded-xl text-zinc-300 hover:text-white hover:bg-white/[0.1] transition-all duration-300 min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0"
        >
          <Menu className="w-4.5 h-4.5" />
        </button>

        <button
          type="button"
          onClick={onToggleDesktopSidebar}
          aria-label={desktopSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          className="hidden lg:flex p-1.5 -ml-1.5 rounded-xl text-zinc-300 hover:text-white hover:bg-white/[0.1] transition-all duration-300 min-h-[36px] min-w-[36px] items-center justify-center shrink-0"
        >
          {desktopSidebarOpen ? (
            <PanelLeftClose className="w-4 h-4" />
          ) : (
            <PanelLeftOpen className="w-4 h-4" />
          )}
        </button>

        <div className="flex items-center gap-2.5 min-w-0">
          <AppLogo size="sm" rounded="lg" />
          <h1
            className={`truncate font-display tracking-tight ${
              isHomeTitle
                ? 'text-[14px] font-bold text-white'
                : 'text-[13px] font-medium text-zinc-100'
            }`}
          >
            {chatTitle || 'SPLENDID AI'}
          </h1>
          {isHomeTitle && (
            <span className="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.12] text-[10px] font-medium text-slate-300 whitespace-nowrap shrink-0">
              v2.5
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {onOpenChatAnalytics && (
          <button
            type="button"
            onClick={onOpenChatAnalytics}
            aria-label="View chat analytics and model latencies"
            title="Chat Analytics & Latency Benchmarks"
            className="w-9 h-9 rounded-full liquid-glass-pill text-zinc-200 hover:text-white flex items-center justify-center shrink-0"
          >
            <BarChart3 className="w-4 h-4" style={{ color: 'var(--glass-accent-soft)' }} />
          </button>
        )}

        <button
          type="button"
          onClick={onOpenChatSettings}
          aria-label="Configure custom instructions, AI mode, and chat settings"
          className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full liquid-glass-pill text-xs font-medium text-zinc-100 hover:text-white whitespace-nowrap shrink-0 min-h-[36px]"
        >
          <SlidersHorizontal
            className="w-3.5 h-3.5 shrink-0"
            style={{ color: 'var(--glass-accent-soft)' }}
          />
          <span>Settings</span>
          <span className="hidden sm:inline text-zinc-500" aria-hidden="true">
            ·
          </span>
          <span className="hidden sm:inline text-zinc-300">{MODE_LABELS[intelligenceMode]}</span>
          {customInstructionsActive && (
            <span
              className="hidden md:inline-flex items-center gap-1"
              style={{ color: 'var(--glass-accent-soft)' }}
            >
              <Sparkles className="w-3 h-3" />
              <span>Custom Rules</span>
            </span>
          )}
        </button>
      </div>
    </header>
  );
}
