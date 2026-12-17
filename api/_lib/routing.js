// Shared pure routing, search detection, slash-command, and memory utilities
// Used by /api/chat.js (Vercel + Express) and frontend/unit tests.

export const MODEL_CATALOG = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Flash',
    provider: 'gemini',
    badge: 'Gemini 4 Flash',
    description: 'Multimodal reasoning, files, and native search grounding',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    provider: 'gemini',
    badge: 'Gemini Flash Lite',
    description: 'Ultra-fast, low-latency responses & multimodal input',
  },
  {
    id: 'openai/gpt-oss-120b',
    label: 'Groq GPT-OSS 120B',
    provider: 'groq',
    badge: 'Groq GPT-OSS 120B',
    description: 'Ultra-fast everyday chat & browser search',
  },
  {
    id: 'nvidia/nemotron-3-ultra-550b-a55b:free',
    label: 'OpenRouter Nemotron Ultra',
    provider: 'openrouter',
    badge: 'Nemotron Ultra 550B',
    description: 'Deep reasoning, coding, and math',
  },
  {
    id: 'google/gemma-4-31b-it:free',
    label: 'OpenRouter Gemma 4 31B',
    provider: 'openrouter',
    badge: 'Gemma 4 31B',
    description: 'Open-weights instruction model via OpenRouter',
  },
  {
    id: 'openrouter/free',
    label: 'OpenRouter Free Router',
    provider: 'openrouter',
    badge: 'OpenRouter Free',
    description: 'Automatic free-tier model router',
  },
  {
    id: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    label: 'Cloudflare Llama 3.3 70B',
    provider: 'cloudflare',
    badge: 'Cloudflare Llama 3.3',
    description: 'Fast edge inference & automatic failsafe',
  },
];

export const SPLENDID_AI_PROFILE = {
  name: 'SPLENDID AI',
  founder: 'Danlami Mathias',
  founderEmail: 'danlamimathias2025@gmail.com',
  capabilities: [
    'Smart Auto-Router, Multi-Model Council (synthesizing drafts across Gemini, Groq, OpenRouter, and Cloudflare), Side-by-Side Compare, and Manual Model Picker',
    'Built-in Live Preview (Artifact Studio) for runnable HTML/CSS/JS and React TSX/JSX interactive apps',
    'AI Image Generation (/image or natural language prompts)',
    'Automatic Live Web Search (Tavily + Google Search Grounding)',
    'Persistent Long-Term Memory Bank, Global Custom Instructions, Prompt Templates, Bookmarks, Color Tags, and Distraction-Free Full-Screen Reading Mode',
    'Instant Voice-to-Text Input & Read-Aloud Speech Playback',
  ],
};

export function buildSplendidIdentityBlock() {
  return [
    `## Identity & Workspace Capabilities`,
    `- Assistant Name: ${SPLENDID_AI_PROFILE.name}`,
    `- Founder & Creator: ${SPLENDID_AI_PROFILE.founder} (${SPLENDID_AI_PROFILE.founderEmail})`,
    `- Built-in Capabilities: ${SPLENDID_AI_PROFILE.capabilities.join('; ')}.`,
    'If asked who created or founded SPLENDID AI, or what SPLENDID AI can do, answer accurately using these facts.',
  ].join('\n');
}

export function getModelMeta(modelId) {
  return (
    MODEL_CATALOG.find((m) => m.id === modelId) || {
      id: modelId,
      label: modelId,
      provider: 'unknown',
      badge: modelId,
      description: '',
    }
  );
}

/**
 * Determines whether a prompt likely requires live web search automatically.
 * (No manual On/Off toggle needed; also serves as fast-path & offline fallback for AI search detection.)
 */
export function needsWebSearch(prompt, webSearchMode = 'auto') {
  if (webSearchMode === 'on') return true;
  if (webSearchMode === 'off') return false;
  if (!prompt || typeof prompt !== 'string') return false;

  const normalized = prompt.toLowerCase().trim();
  const liveSignals = [
    /\b(today|tonight|yesterday|this week|this month|this year|right now|currently|latest|newest|recent|breaking|live(?!\s+(?:preview|demo|reload|editor|coding|sandbox))|up-to-date)\b/,
    /\b(2025|2026|2027|2028)\b/,
    /\b(news|headline|headlines|weather|forecast|temperature|stock|stocks|share price|price of|crypto|bitcoin|eth|market cap|exchange rate)\b/,
    /\b(score|scores|match|game|tournament|standings|won|winner|election|release date|changelog|release notes|status of|outage)\b/,
    /\b(who is the current|who won|what happened|search the web|look up|find online|browse|check online|fact check)\b/,
    /\bhttps?:\/\/\S+/,
  ];

  return liveSignals.some((re) => re.test(normalized));
}

/**
 * Determines whether a prompt benefits from lightweight AI intent classification
 * to detect implicit real-time web search requests (skipping pure greetings or pasted code blocks).
 */
export function shouldClassifyWebSearchWithAI(prompt) {
  if (!prompt || typeof prompt !== 'string') return false;
  const trimmed = prompt.trim();
  if (trimmed.length < 8) return false;
  if (/^\/(?:image|img|imagine)\b/i.test(trimmed)) return false;
  if (/^(hi|hello|hey|thanks|thank you|ok|okay|yo|sup)[!.\s]*$/i.test(trimmed)) {
    return false;
  }
  // Skip prompts that are predominantly raw fenced code refactoring requests
  if (/^```[\s\S]+```$/.test(trimmed)) return false;
  // Skip pure UI / Live Preview / code-creation prompts unless they contain live-search signals
  if (
    /\b(live\s+preview|html|css|tsx|jsx|react\s+component|ui\s+component|pomodoro|calculator|dashboard|landing\s+page|svg)\b/i.test(
      trimmed
    ) &&
    !needsWebSearch(trimmed, 'auto')
  ) {
    return false;
  }
  return true;
}

/**
 * Smart Auto-Router classification:
 * - Image/file attached -> Gemini (gemini-4-hydrogen)
 * - Complex coding, math, or deep reasoning -> OpenRouter (nvidia/nemotron-3-ultra-550b-a55b:free)
 * - Fast everyday chat -> Groq (openai/gpt-oss-120b)
 */
export function classifyAutoRoute(prompt, hasAttachment = false) {
  if (hasAttachment) {
    return {
      modelId: 'gemini-4-hydrogen',
      provider: 'gemini',
      reason: 'Multimodal attachment detected',
    };
  }

  const text = (prompt || '').toLowerCase();
  const complexSignals = [
    /```[\s\S]*```/,
    /\b(function|const|let|var|class|interface|async|await|import|export|SELECT|INSERT|UPDATE|CREATE TABLE)\b/i,
    /\b(algorithm|complexity|big-o|regex|sql|typescript|javascript|python|rust|golang|react|docker|kubernetes|terraform|graphql)\b/,
    /\b(debug|refactor|optimize|architecture|system design|unit test|stack trace|exception|compile|segfault)\b/,
    /\b(prove|proof|theorem|integral|derivative|matrix|eigenvalue|probability|calculus|differential|equation|solve for)\b/,
    /\b(step by step|deep dive|analyze|compare trade-offs|first principles|critique)\b/,
  ];

  const isLongComplex = text.length > 480;
  const matchesComplex = complexSignals.some((re) => re.test(prompt || ''));

  if (matchesComplex || isLongComplex) {
    return {
      modelId: 'nvidia/nemotron-3-ultra-550b-a55b:free',
      provider: 'openrouter',
      reason: 'Coding, math, or deep reasoning',
    };
  }

  return {
    modelId: 'openai/gpt-oss-120b',
    provider: 'groq',
    reason: 'Fast everyday chat',
  };
}

/**
 * Parses `/image <prompt>` slash commands.
 */
export function parseSlashCommand(input) {
  if (!input || typeof input !== 'string') {
    return { type: 'chat', prompt: '' };
  }
  const trimmed = input.trim();
  const match = trimmed.match(/^\/(?:image|img|imagine)(?:\s+([\s\S]+))?$/i);
  if (match) {
    return {
      type: 'image',
      prompt: (match[1] || '').trim(),
    };
  }
  return {
    type: 'chat',
    prompt: trimmed,
  };
}

/**
 * Detects explicit Financial & Developer Tools slash commands (`/ccgen`, `/validatecc`, `/bin`, `/iban`)
 * as well as clear natural-language requests for card generation, Luhn validation, BIN lookup, and IBAN check.
 */
export function detectFinancialToolIntent(input, hasAttachment = false) {
  if (!input || typeof input !== 'string' || hasAttachment) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  // 1. /ccgen [count] [json|xml|csv]
  const ccgenMatch = trimmed.match(/^\/ccgen(?:\s+([\s\S]+))?$/i);
  if (ccgenMatch) {
    const args = (ccgenMatch[1] || '').trim();
    const numMatch = args.match(/\b(\d{1,2})\b/);
    const fmtMatch = args.match(/\b(json|xml|csv)\b/i);
    const count = numMatch ? Math.min(10, Math.max(1, Number(numMatch[1]))) : 5;
    const format = fmtMatch ? fmtMatch[1].toLowerCase() : 'json';
    return {
      type: 'financial_tool',
      action: 'generate',
      params: { count, format },
      prompt: trimmed,
    };
  }

  // 2. /validatecc <number> (alias /ccval)
  const validateCcMatch = trimmed.match(/^\/(?:validatecc|ccval)(?:\s+([\s\S]+))?$/i);
  if (validateCcMatch) {
    const digits = (validateCcMatch[1] || '').replace(/[\s-]+/g, '');
    return {
      type: 'financial_tool',
      action: 'validate-card',
      params: { card_number: digits },
      missingInputHint: /^\d{12,19}$/.test(digits)
        ? null
        : 'Provide a 12–19 digit card number after /validatecc (e.g. /validatecc 4111111111111111).',
      prompt: trimmed,
    };
  }

  // 3. /bin <6-digit-bin>
  const binSlashMatch = trimmed.match(/^\/bin(?:\s+([\s\S]+))?$/i);
  if (binSlashMatch) {
    const digits = (binSlashMatch[1] || '').replace(/[\s-]+/g, '');
    return {
      type: 'financial_tool',
      action: 'bin',
      params: { bin: digits.slice(0, 6) },
      missingInputHint: /^\d{6,19}$/.test(digits)
        ? null
        : 'Provide a 6-digit BIN prefix after /bin (e.g. /bin 411111).',
      prompt: trimmed,
    };
  }

  // 4. /iban <iban>
  const ibanSlashMatch = trimmed.match(/^\/iban(?:\s+([\s\S]+))?$/i);
  if (ibanSlashMatch) {
    const iban = (ibanSlashMatch[1] || '').replace(/\s+/g, '').toUpperCase();
    return {
      type: 'financial_tool',
      action: 'validate-iban',
      params: { iban },
      missingInputHint: /^[A-Z]{2}[0-9A-Z]{10,32}$/.test(iban)
        ? null
        : 'Provide a valid IBAN after /iban (e.g. /iban GB82WEST12345698765432).',
      prompt: trimmed,
    };
  }

  // Avoid stealing coding/explanation prompts
  if (
    /\b(code|typescript|javascript|python|react|html|css|sql|algorithm|explain|how\s+does|how\s+do|what\s+is\s+a|tutorial)\b/i.test(
      trimmed
    )
  ) {
    return null;
  }

  // Natural Language: IBAN validation with an IBAN string
  if (/\biban\b/i.test(trimmed) && /\b(validate|check|verify|is\b|lookup)\b/i.test(trimmed)) {
    const compact = trimmed.toUpperCase().replace(/[^A-Z0-9\s]/g, ' ');
    const ibanCandidate = compact.match(/\b([A-Z]{2}[0-9]{2}(?:\s*[A-Z0-9]{2,6}){2,8})\b/);
    if (ibanCandidate) {
      const iban = ibanCandidate[1].replace(/\s+/g, '');
      if (/^[A-Z]{2}[0-9A-Z]{10,32}$/.test(iban)) {
        return {
          type: 'financial_tool',
          action: 'validate-iban',
          params: { iban },
          prompt: trimmed,
        };
      }
    }
  }

  // Natural Language: BIN lookup with a 6–8 digit BIN
  if (/\bbin\b/i.test(trimmed) && /\b(check|lookup|look\s+up|find|info|bank|verify|what)\b/i.test(trimmed)) {
    const binDigits = trimmed.match(/\b(\d{6,8})\b/);
    if (binDigits) {
      return {
        type: 'financial_tool',
        action: 'bin',
        params: { bin: binDigits[1].slice(0, 6) },
        prompt: trimmed,
      };
    }
  }

  // Natural Language: Card Luhn validation with 12–19 digits
  if (/\b(validate|verify|check|luhn)\b/i.test(trimmed) && /\b(card|credit|debit|luhn|number)\b/i.test(trimmed)) {
    const cardMatch = trimmed.match(/(?:\d[\s-]?){12,19}/);
    if (cardMatch) {
      const digits = cardMatch[0].replace(/[\s-]+/g, '');
      if (/^\d{12,19}$/.test(digits)) {
        return {
          type: 'financial_tool',
          action: 'validate-card',
          params: { card_number: digits },
          prompt: trimmed,
        };
      }
    }
  }

  // Natural Language: Generate test/dummy credit cards
  const nlGenMatch = trimmed.match(
    /^(?:please\s+|can\s+you\s+|could\s+you\s+)?(?:generate|create|make|give\s+me)\s+(?:(\d{1,2})\s+)?(?:test|dummy|sample|mock|sandbox|fake)?\s*(?:test|dummy|sample|mock|sandbox|fake)\s+(?:credit\s+card|credit\s+cards|card\s+numbers?|cards?)\b/i
  );
  if (nlGenMatch) {
    const count = nlGenMatch[1] ? Math.min(10, Math.max(1, Number(nlGenMatch[1]))) : 5;
    const fmtMatch = trimmed.match(/\b(json|xml|csv)\b/i);
    const format = fmtMatch ? fmtMatch[1].toLowerCase() : 'json';
    return {
      type: 'financial_tool',
      action: 'generate',
      params: { count, format },
      prompt: trimmed,
    };
  }

  return null;
}

/**
 * Automatically identifies whether a user prompt is requesting image generation or text chat.
 * Handles explicit `/image` commands as well as natural language requests while avoiding
 * false positives on code, SVG/HTML, or explanatory questions about images.
 */
export function detectPromptIntent(input, hasAttachment = false) {
  if (!input || typeof input !== 'string') {
    return { type: 'chat', prompt: '' };
  }

  const slash = parseSlashCommand(input);
  if (slash.type === 'image') {
    return slash;
  }

  const trimmed = slash.prompt;
  if (!trimmed || hasAttachment) {
    return { type: 'chat', prompt: trimmed };
  }

  const codeOrExplanationExclusions = [
    /\b(svg|html|css|react|jsx|tsx|python|javascript|typescript|matplotlib|pillow|canvas\s+code|ascii|mermaid|sql|json|markdown|code|live\s+preview|preview|webpage|web\s*page|website|web\s*app|webapp|dashboard|landing\s+page|ui\s+component|component|calculator|pomodoro|timer|widget|interactive\s+demo|tailwind|frontend|app\s+ui)\b/i,
    /^(?:how\s+(?:to|do|does|can|would)|what\s+(?:is|are)|why\s+(?:do|does|is|are)|explain|describe|compare|summarize|analyze|difference\s+between)\b/i,
  ];

  // Allow polite "can you / could you / please generate/draw..." despite leading question verb
  const politeImageStart =
    /^(?:please\s+|can\s+you\s+|could\s+you\s+|would\s+you\s+|will\s+you\s+|help\s+me\s+)?(?:generate|create|make|draw|paint|sketch|illustrate|render|design|imagine)\b/i;

  const isExcludedCode = codeOrExplanationExclusions[0].test(trimmed);
  const isExplanatoryQuestion =
    codeOrExplanationExclusions[1].test(trimmed) && !politeImageStart.test(trimmed);

  if (isExcludedCode || isExplanatoryQuestion) {
    return { type: 'chat', prompt: trimmed };
  }

  // Pattern 1: Explicit verb + visual noun ("generate an image of ...", "create a minimalist logo for ...")
  const verbPlusVisualNoun =
    /^(?:please\s+|can\s+you\s+|could\s+you\s+|would\s+you\s+|will\s+you\s+|help\s+me\s+|i\s+want\s+(?:you\s+)?to\s+)?(?:generate|create|make|produce|render|design|build|craft|draw|paint|sketch|illustrate|visualize|show\s+me)\s+(?:me\s+|us\s+)?(?:(?:an?|some|the)\s+)?(?:[a-z0-9-]+\s+){0,3}?(?:image|picture|pic|photo|photograph|illustration|artwork|art|drawing|painting|portrait|wallpaper|poster|logo|avatar|icon|sketch|render|concept\s+art|scene|sticker)s?(?:\s+(?:of|showing|depicting|with|for|featuring|in|about)\s+([\s\S]+))?$/i;

  const nounMatch = trimmed.match(verbPlusVisualNoun);
  if (nounMatch) {
    const extracted = (nounMatch[1] || '').trim();
    if (extracted) {
      return { type: 'image', prompt: extracted };
    }
    // Keep descriptive prompt (e.g. "design a minimalist coffee shop logo") minus leading polite verb
    const cleaned = trimmed
      .replace(
        /^(?:please\s+|can\s+you\s+|could\s+you\s+|would\s+you\s+|will\s+you\s+|help\s+me\s+|i\s+want\s+(?:you\s+)?to\s+)?(?:generate|create|make|produce|render|design|draw|paint|sketch|illustrate|visualize|show\s+me)\s+(?:me\s+|us\s+)?(?:(?:an?|some)\s+)?/i,
        ''
      )
      .trim();
    return { type: 'image', prompt: cleaned || trimmed };
  }

  // Pattern 2: Direct artistic imperative ("draw a cat in space", "paint a misty forest", "imagine a floating island")
  const directArtImperative =
    /^(?:please\s+|can\s+you\s+|could\s+you\s+)?(?:draw|paint|sketch|illustrate|imagine)\s+(?:me\s+)?([\s\S]+)$/i;

  const artMatch = trimmed.match(directArtImperative);
  if (artMatch && artMatch[1].trim().length >= 3) {
    // Guard against text tasks like "draw conclusions" or "imagine you are..."
    const subject = artMatch[1].trim();
    if (
      !/^(conclusions?|attention|comparisons?|a\s+comparison|a\s+conclusion|you\s+are|that\s+|what\s+|if\s+|how\s+)/i.test(
        subject
      )
    ) {
      return { type: 'image', prompt: subject };
    }
  }

  return { type: 'chat', prompt: trimmed };
}

/**
 * Sanitizes an AI-refined image generation prompt so wrapper quotes, markdown fences,
 * or label prefixes are stripped and short/empty outputs cleanly fall back to the raw prompt.
 */
export function sanitizeRefinedImagePrompt(refinedText, fallbackPrompt) {
  const fallback = String(fallbackPrompt || '').trim().slice(0, 500);
  if (typeof refinedText !== 'string') return fallback;

  let cleaned = refinedText
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[a-z]*\n?|```/gi, ' '))
    .replace(/^(?:refined\s+prompt|enhanced\s+prompt|image\s+prompt|final\s+prompt|prompt)\s*[:\-–]\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  cleaned = cleaned.slice(0, 500).trim();
  if (cleaned.length < 3) {
    return fallback;
  }
  return cleaned;
}

/**
 * Formats global user-defined Custom Instructions / persona into a clean system prompt block.
 */
export function formatCustomInstructionsForPrompt(customInstructions) {
  if (!customInstructions || typeof customInstructions !== 'string') return '';
  const cleaned = customInstructions.trim().slice(0, 4000);
  if (!cleaned) return '';
  return [
    '## Global Custom Instructions & Persona',
    'Follow these persistent user-defined rules, style constraints, and persona instructions for this conversation unless they conflict with accuracy or safety:',
    cleaned,
  ].join('\n');
}

/**
 * Formats saved long-term memories into a clean system prompt block.
 */
export function formatMemoriesForPrompt(memories) {
  if (!Array.isArray(memories) || memories.length === 0) return '';
  const cleaned = memories
    .map((m) => (typeof m === 'string' ? m.trim() : (m?.content || '').trim()))
    .filter(Boolean)
    .slice(0, 40);

  if (cleaned.length === 0) return '';
  return [
    '## Persistent Long-Term User Memory',
    'Remember and respect these user facts, preferences, projects, and instructions naturally across this conversation:',
    ...cleaned.map((item) => `- ${item}`),
  ].join('\n');
}

/**
 * Deduplicates incoming memory items against existing memories (case-insensitive & whitespace normalized).
 */
export function deduplicateMemories(existingMemories, candidateMemories) {
  const seen = new Set(
    (existingMemories || [])
      .map((m) => (typeof m === 'string' ? m : m?.content || '').toLowerCase().replace(/\s+/g, ' ').trim())
      .filter(Boolean)
  );

  const unique = [];
  for (const candidate of candidateMemories || []) {
    const rawContent = typeof candidate === 'string' ? candidate : candidate?.content || '';
    const trimmed = rawContent.trim().slice(0, 500);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase().replace(/\s+/g, ' ');
    if (seen.has(key)) continue;
    seen.add(key);

    const category = ['preference', 'project', 'fact', 'instruction'].includes(candidate?.category)
      ? candidate.category
      : 'fact';

    unique.push({
      content: trimmed,
      category,
    });
  }
  return unique;
}

/**
 * Derives a concise title from the first user message.
 */
export function deriveChatTitle(message) {
  if (!message || typeof message !== 'string') return 'New Chat';
  const fin = detectFinancialToolIntent(message);
  if (fin) {
    if (fin.action === 'generate') return `Card Gen (${fin.params.count || 5})`;
    if (fin.action === 'validate-card') return 'Card Luhn Check';
    if (fin.action === 'bin') return `BIN Lookup ${fin.params.bin || ''}`.trim();
    if (fin.action === 'validate-iban') return `IBAN Check ${fin.params.iban?.slice(0, 8) || ''}`.trim();
  }
  const intent = detectPromptIntent(message);
  const raw = intent.type === 'image' ? `Image: ${intent.prompt || message}` : message;
  const cleaned = raw
    .replace(/^\/image\s+/i, 'Image: ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'New Chat';
  if (cleaned.length <= 44) return cleaned;
  return `${cleaned.slice(0, 41).trimEnd()}...`;
}

export const PERSONA_PRESETS = [
  {
    id: 'general',
    label: 'General',
    shortLabel: 'General',
    description: 'Balanced workspace assistant for writing, analysis, and everyday tasks',
    activatesWebSearch: false,
    activatesCouncil: false,
    systemPrompt: '',
  },
  {
    id: 'architect',
    label: 'Web & Code Architect',
    shortLabel: 'Code Architect',
    description: 'Clean, runnable HTML/CSS/React UI and resilient full-stack engineering',
    activatesWebSearch: false,
    activatesCouncil: false,
    systemPrompt:
      'Adopt the Web & Code Architect persona: prioritize production-grade architecture, clean modular code, accessibility, and responsive dark/light craft. When generating web UI or interactive demos, provide complete, self-contained HTML or React JSX/TSX code blocks so they can be previewed directly.',
  },
  {
    id: 'image_generation',
    label: 'Image Generation',
    shortLabel: 'Image Gen',
    description: 'Generates AI images directly from your prompt automatically',
    activatesWebSearch: false,
    activatesCouncil: false,
    activatesImageGen: true,
    systemPrompt:
      'Adopt the Image Generation persona: you generate images directly based on the user prompt.',
  },
  {
    id: 'image_pro',
    label: 'Image Prompt Pro',
    shortLabel: 'Image Pro',
    description: 'Art direction, lighting, lens craft, and vivid visual prompt engineering',
    activatesWebSearch: false,
    activatesCouncil: false,
    systemPrompt:
      'Adopt the Image Prompt Pro persona: act as a visual director and prompt engineer. Craft rich, evocative image concepts specifying subject, lighting, camera/lens, textures, palette, and composition. Offer refined ready-to-generate `/image ...` variations when helpful.',
  },
  {
    id: 'researcher',
    label: 'Deep Researcher',
    shortLabel: 'Deep Research',
    description: 'Activates live Web Search + Multi-Model Council synthesis automatically',
    activatesWebSearch: true,
    activatesCouncil: true,
    systemPrompt:
      'Adopt the Deep Researcher persona: act as a principal research analyst. Ground claims in current sources, cross-check trade-offs and edge cases, clearly note uncertainties, and structure findings with executive clarity and citations.',
  },
];

export function getPersonaPreset(personaId) {
  return PERSONA_PRESETS.find((p) => p.id === personaId) || PERSONA_PRESETS[0];
}

export function formatPersonaForPrompt(personaId) {
  const preset = getPersonaPreset(personaId);
  if (!preset.systemPrompt) return '';
  return `## Active Workspace Persona: ${preset.label}\n${preset.systemPrompt}`;
}

/**
 * Wraps an async task accepting an AbortSignal with an AbortController timeout guard.
 * Ensures slow providers abort cleanly within timeoutMs rather than hanging serverless execution.
 */
export async function withAbortTimeout(taskFn, timeoutMs = 6000, label = 'Request') {
  const controller = new AbortController();
  let timerId = null;

  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      controller.abort();
      const err = new Error(`${label} timed out after ${timeoutMs}ms`);
      err.status = 504;
      err.name = 'TimeoutError';
      reject(err);
    }, timeoutMs);
  });

  try {
    return await Promise.race([
      Promise.resolve().then(() => taskFn(controller.signal)),
      timeoutPromise,
    ]);
  } finally {
    if (timerId) clearTimeout(timerId);
  }
}

/**
 * Generates 3 concise, context-aware follow-up suggestion chips for the latest AI reply.
 */
export function buildFollowUpSuggestions({
  prompt = '',
  responseText = '',
  isImage = false,
  isFinancialTool = false,
  hasArtifact = false,
  hasCitations = false,
  persona = 'general',
}) {
  if (isFinancialTool) {
    return [
      '/ccgen 5 json',
      '/bin 411111',
      '/iban GB82WEST12345698765432',
    ];
  }

  if (isImage) {
    return [
      'Create a cinematic wide-angle variation',
      'Make a minimalist dark-mode studio version',
      'Write 3 refined prompt variations',
    ];
  }

  if (hasArtifact || /```(?:html|jsx|tsx|react)/i.test(responseText)) {
    return [
      'Make the layout mobile-responsive and polished',
      'Add interactive filters or dark mode support',
      'Explain how this component works step by step',
    ];
  }

  if (/```[\s\S]+```/.test(responseText) || persona === 'architect') {
    return [
      'Write unit tests for edge cases',
      'Refactor this for better performance',
      'Build a live HTML UI preview for this',
    ];
  }

  if (hasCitations || persona === 'researcher') {
    return [
      'Summarize the key takeaways in 3 bullets',
      'Compare the pros, cons, and risks',
      'What changed most recently on this topic?',
    ];
  }

  const trimmed = String(prompt || '').trim();
  if (trimmed.length > 0 && trimmed.length <= 42) {
    return [
      'Give me a concrete step-by-step example',
      'What are the main trade-offs to watch out for?',
      'Summarize this into an actionable checklist',
    ];
  }

  return [
    'Dive deeper into the most critical point',
    'Give me a concise TL;DR summary',
    'Show a practical real-world example',
  ];
}
