import type { GlassAccentId } from '../types';

export interface GlassAccentTheme {
  id: GlassAccentId;
  label: string;
  tagline: string;
  swatchGradient: string;
  orb1Color: string;
  orb2Color: string;
  orb3Color: string;
  accentHex: string;
  accentSoftHex: string;
  buttonGradient: string;
  sparkleGradient: string;
  glowRgba: string;
  tintBgRgba: string;
  borderRgba: string;
  textClass: string;
}

export const GLASS_ACCENT_STORAGE_KEY = 'splendid_ai_glass_accent_v1';

export const GLASS_ACCENT_THEMES: Record<GlassAccentId, GlassAccentTheme> = {
  indigo: {
    id: 'indigo',
    label: 'Indigo',
    tagline: 'Astral sapphire',
    swatchGradient: 'linear-gradient(135deg, #6366f1 0%, #3b82f6 55%, #06b6d4 100%)',
    orb1Color: 'rgba(79, 70, 229, 0.16)',
    orb2Color: 'rgba(6, 182, 212, 0.13)',
    orb3Color: 'rgba(124, 58, 237, 0.13)',
    accentHex: '#818cf8',
    accentSoftHex: '#a5b4fc',
    buttonGradient: 'linear-gradient(145deg, #818cf8 0%, #4f46e5 55%, #3730a3 100%)',
    sparkleGradient: 'linear-gradient(135deg, #60a5fa 0%, #6366f1 50%, #22d3ee 100%)',
    glowRgba: 'rgba(99, 102, 241, 0.42)',
    tintBgRgba: 'rgba(99, 102, 241, 0.18)',
    borderRgba: 'rgba(129, 140, 248, 0.45)',
    textClass: 'text-indigo-300',
  },
  cyan: {
    id: 'cyan',
    label: 'Cyan',
    tagline: 'Glacial teal',
    swatchGradient: 'linear-gradient(135deg, #22d3ee 0%, #0ea5e9 55%, #3b82f6 100%)',
    orb1Color: 'rgba(6, 182, 212, 0.16)',
    orb2Color: 'rgba(56, 189, 248, 0.14)',
    orb3Color: 'rgba(59, 130, 246, 0.12)',
    accentHex: '#22d3ee',
    accentSoftHex: '#67e8f9',
    buttonGradient: 'linear-gradient(145deg, #22d3ee 0%, #0284c7 55%, #0369a1 100%)',
    sparkleGradient: 'linear-gradient(135deg, #67e8f9 0%, #0ea5e9 50%, #2563eb 100%)',
    glowRgba: 'rgba(34, 211, 238, 0.38)',
    tintBgRgba: 'rgba(6, 182, 212, 0.18)',
    borderRgba: 'rgba(34, 211, 238, 0.45)',
    textClass: 'text-cyan-300',
  },
  emerald: {
    id: 'emerald',
    label: 'Emerald',
    tagline: 'Aurora mint',
    swatchGradient: 'linear-gradient(135deg, #34d399 0%, #10b981 55%, #06b6d4 100%)',
    orb1Color: 'rgba(16, 185, 129, 0.15)',
    orb2Color: 'rgba(20, 184, 166, 0.13)',
    orb3Color: 'rgba(6, 182, 212, 0.11)',
    accentHex: '#34d399',
    accentSoftHex: '#6ee7b7',
    buttonGradient: 'linear-gradient(145deg, #34d399 0%, #059669 55%, #047857 100%)',
    sparkleGradient: 'linear-gradient(135deg, #6ee7b7 0%, #10b981 50%, #06b6d4 100%)',
    glowRgba: 'rgba(16, 185, 129, 0.38)',
    tintBgRgba: 'rgba(16, 185, 129, 0.18)',
    borderRgba: 'rgba(52, 211, 153, 0.45)',
    textClass: 'text-emerald-300',
  },
  rose: {
    id: 'rose',
    label: 'Rose',
    tagline: 'Dusk coral',
    swatchGradient: 'linear-gradient(135deg, #fb7185 0%, #e11d48 55%, #a855f7 100%)',
    orb1Color: 'rgba(244, 63, 94, 0.15)',
    orb2Color: 'rgba(217, 70, 239, 0.12)',
    orb3Color: 'rgba(139, 92, 246, 0.12)',
    accentHex: '#fb7185',
    accentSoftHex: '#fda4af',
    buttonGradient: 'linear-gradient(145deg, #fb7185 0%, #e11d48 55%, #9f1239 100%)',
    sparkleGradient: 'linear-gradient(135deg, #fda4af 0%, #f43f5e 50%, #c084fc 100%)',
    glowRgba: 'rgba(244, 63, 94, 0.38)',
    tintBgRgba: 'rgba(244, 63, 94, 0.18)',
    borderRgba: 'rgba(251, 113, 133, 0.45)',
    textClass: 'text-rose-300',
  },
};

export const GLASS_ACCENT_LIST: GlassAccentTheme[] = [
  GLASS_ACCENT_THEMES.indigo,
  GLASS_ACCENT_THEMES.cyan,
  GLASS_ACCENT_THEMES.emerald,
  GLASS_ACCENT_THEMES.rose,
];

export function isValidGlassAccent(value: unknown): value is GlassAccentId {
  return value === 'indigo' || value === 'cyan' || value === 'emerald' || value === 'rose';
}

export function getGlassAccentTheme(id: GlassAccentId | string | null | undefined): GlassAccentTheme {
  if (isValidGlassAccent(id)) {
    return GLASS_ACCENT_THEMES[id];
  }
  return GLASS_ACCENT_THEMES.indigo;
}

export function loadSavedGlassAccent(): GlassAccentId {
  try {
    if (typeof window === 'undefined') return 'indigo';
    const stored = window.localStorage.getItem(GLASS_ACCENT_STORAGE_KEY);
    return isValidGlassAccent(stored) ? stored : 'indigo';
  } catch {
    return 'indigo';
  }
}

export function saveGlassAccent(accent: GlassAccentId): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(GLASS_ACCENT_STORAGE_KEY, accent);
  } catch {
    // Ignore storage quota or private-mode error
  }
}

export function getAccentCssVars(accent: GlassAccentId): Record<string, string> {
  const theme = getGlassAccentTheme(accent);
  return {
    '--glass-orb-1': theme.orb1Color,
    '--glass-orb-2': theme.orb2Color,
    '--glass-orb-3': theme.orb3Color,
    '--glass-accent': theme.accentHex,
    '--glass-accent-soft': theme.accentSoftHex,
    '--glass-btn-gradient': theme.buttonGradient,
    '--glass-sparkle-gradient': theme.sparkleGradient,
    '--glass-accent-glow': theme.glowRgba,
    '--glass-accent-tint': theme.tintBgRgba,
    '--glass-accent-border': theme.borderRgba,
  };
}
