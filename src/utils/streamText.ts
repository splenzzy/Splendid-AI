import { classifyAutoRoute, MODEL_CATALOG, needsWebSearch } from '../../api/_lib/routing.js';
import type { IntelligenceMode, PersonaPresetId } from '../types';

export interface ThinkingStepsInput {
  intelligenceMode: IntelligenceMode;
  selectedModel: string;
  prompt: string;
  hasAttachments: boolean;
  persona?: PersonaPresetId;
}

export function buildThinkingSteps({
  intelligenceMode,
  selectedModel,
  prompt,
  hasAttachments,
  persona = 'general',
}: ThinkingStepsInput): string[] {
  const steps: string[] = [];

  if (
    persona === 'researcher' ||
    (intelligenceMode !== 'compare' && needsWebSearch(prompt))
  ) {
    steps.push('Searching live web...');
  }

  if (intelligenceMode === 'council') {
    steps.push('Routing to multi-model council...');
    steps.push('Synthesizing consensus answer...');
    return steps;
  }

  if (intelligenceMode === 'compare') {
    steps.push('Dispatching to selected models...');
    steps.push('Comparing parallel drafts...');
    return steps;
  }

  if (intelligenceMode === 'manual') {
    const label =
      MODEL_CATALOG.find((m) => m.id === selectedModel)?.label || selectedModel;
    steps.push(`Routing to ${label}...`);
    steps.push('Synthesizing...');
    return steps;
  }

  const route = classifyAutoRoute(prompt, hasAttachments);
  const label =
    MODEL_CATALOG.find((m) => m.id === route.modelId)?.label || route.modelId;
  steps.push(`Routing to ${label}...`);
  steps.push('Synthesizing...');
  return steps;
}

/**
 * Advances a streaming character cursor cleanly along word boundaries
 * so short responses stream word-by-word and long responses remain responsive.
 */
export function getNextStreamIndex(currentIndex: number, text: string): number {
  const total = text.length;
  if (currentIndex >= total) return total;

  // Scale words per tick smoothly for long outputs so replies settle in <= 2.5s
  const wordsPerTick = total > 1400 ? 4 : total > 700 ? 3 : total > 260 ? 2 : 1;

  let idx = currentIndex;
  for (let w = 0; w < wordsPerTick && idx < total; w++) {
    while (idx < total && /\s/.test(text[idx])) {
      idx++;
    }
    while (idx < total && !/\s/.test(text[idx])) {
      idx++;
    }
  }

  return Math.min(total, idx);
}
