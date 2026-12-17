import { GoogleGenAI, Type } from '@google/genai';
import {
  buildFollowUpSuggestions,
  buildSplendidIdentityBlock,
  classifyAutoRoute,
  deduplicateMemories,
  deriveChatTitle,
  formatCustomInstructionsForPrompt,
  formatMemoriesForPrompt,
  formatPersonaForPrompt,
  getModelMeta,
  getPersonaPreset,
  needsWebSearch,
  sanitizeRefinedImagePrompt,
  shouldClassifyWebSearchWithAI,
  withAbortTimeout,
} from './_lib/routing.js';

const COUNCIL_MODEL_TIMEOUT_MS = 16000;
const SERVER_SOFT_BUDGET_MS = Number(process.env.CHAT_BUDGET_MS) || 40000;

function getRemainingBudgetMs(startedAt, floorMs = 0) {
  return Math.max(floorMs, SERVER_SOFT_BUDGET_MS - (Date.now() - startedAt));
}

function isProviderConfiguredForModel(modelId) {
  if (modelId === 'gemini-4-hydrogen' || modelId === 'gemini-2.5-flash' || modelId === 'gemini-3.5-flash-lite') {
    return hasKey('GEMINI_API_KEY');
  }
  if (modelId === 'openai/gpt-oss-120b') {
    return hasKey('GROQ_API_KEY');
  }
  if (modelId === '@cf/meta/llama-3.3-70b-instruct-fp8-fast') {
    return hasKey('CLOUDFLARE_API_KEY') && hasKey('CLOUDFLARE_ACCOUNT_ID');
  }
  return hasKey('OPENROUTER_API_KEY');
}

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function hasKey(name) {
  const v = process.env[name]?.trim();
  if (!v) return false;
  if (name === 'GEMINI_API_KEY' && v === 'MY_GEMINI_API_KEY') return false;
  return true;
}

class ProviderError extends Error {
  constructor(message, status = 500, provider = 'unknown') {
    super(message);
    this.status = status;
    this.provider = provider;
  }
}

async function runTavilySearch(query) {
  const apiKey = process.env.TAVILY_API_KEY?.trim();
  if (!apiKey) return null;

  try {
    const resp = await withAbortTimeout(
      (signal) =>
        fetch('https://api.tavily.com/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify({
            api_key: apiKey,
            query: query.slice(0, 400),
            search_depth: 'basic',
            include_answer: true,
            max_results: 5,
          }),
        }),
      2500,
      'TavilySearch'
    );
    if (!resp.ok) return null;
    const data = await resp.json();
    const results = Array.isArray(data.results) ? data.results : [];
    const citations = results
      .filter((r) => r?.url)
      .map((r) => ({
        title: r.title || r.url,
        url: r.url,
        snippet: (r.content || '').slice(0, 350),
      }));

    return {
      provider: 'tavily',
      answer: data.answer || '',
      citations,
    };
  } catch {
    return null;
  }
}

async function detectWebSearchIntentWithAI(lastUserMsg, messages = []) {
  const fallbackNeeded = needsWebSearch(lastUserMsg, 'auto');
  if (!shouldClassifyWebSearchWithAI(lastUserMsg)) {
    return {
      needsSearch: fallbackNeeded,
      searchQuery: lastUserMsg,
    };
  }

  const today = new Date().toISOString().split('T')[0];
  const recentContext = (Array.isArray(messages) ? messages : [])
    .slice(-4, -1)
    .map((m) => `${m.role === 'assistant' ? 'Assistant' : 'User'}: ${String(m.content || '').slice(0, 220)}`)
    .join('\n');

  const classifierPrompt = [
    `Today's date is ${today}.`,
    'Decide whether the latest user prompt requires a live web search (e.g., current events, news, live prices/weather/scores, recent releases, post-cutoff facts, verifying current roles/versions/URLs, or explicit search requests).',
    'Set needsSearch=false for timeless conceptual questions, creative writing, casual conversation, pure code/math/debugging, or summarizing user-provided text.',
    'If needsSearch=true, write a concise, standalone web searchQuery resolving any pronouns from recent context.',
    recentContext ? `\nRecent Context:\n${recentContext}` : '',
    `\nLatest User Prompt:\n${lastUserMsg.slice(0, 800)}`,
  ]
    .filter(Boolean)
    .join('\n');

  const classifyWithGemini = async (signal) => {
    const ai = getGeminiClient();
    if (!ai) return null;
    try {
      const { response } = await generateWithGeminiFallback(
        ai,
        {
          contents: classifierPrompt,
          config: {
            temperature: 0,
            thinkingConfig: { thinkingLevel: 'MINIMAL' },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                needsSearch: { type: Type.BOOLEAN },
                searchQuery: { type: Type.STRING },
              },
              required: ['needsSearch', 'searchQuery'],
            },
          },
        },
        signal,
        ['gemini-3.5-flash-lite']
      );
      const parsed = JSON.parse((response.text || '{}').trim());
      if (typeof parsed?.needsSearch === 'boolean') {
        return {
          needsSearch: parsed.needsSearch,
          searchQuery: (parsed.searchQuery || lastUserMsg).trim().slice(0, 350),
        };
      }
    } catch {
      return null;
    }
    return null;
  };

  const classifyWithGroq = async (signal) => {
    const apiKey = process.env.GROQ_API_KEY?.trim();
    if (!apiKey) return null;
    try {
      const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        signal,
        body: JSON.stringify({
          model: 'openai/gpt-oss-120b',
          temperature: 0,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content: 'Respond strictly with JSON: {"needsSearch": boolean, "searchQuery": string}',
            },
            { role: 'user', content: classifierPrompt },
          ],
        }),
      });
      if (!resp.ok) return null;
      const data = await resp.json().catch(() => ({}));
      const parsed = JSON.parse((data?.choices?.[0]?.message?.content || '{}').trim());
      if (typeof parsed?.needsSearch === 'boolean') {
        return {
          needsSearch: parsed.needsSearch,
          searchQuery: (parsed.searchQuery || lastUserMsg).trim().slice(0, 350),
        };
      }
    } catch {
      return null;
    }
    return null;
  };

  let aiDecision = null;
  try {
    aiDecision = await withAbortTimeout(
      (signal) => (hasKey('GEMINI_API_KEY') ? classifyWithGemini(signal) : classifyWithGroq(signal)),
      1600,
      'SearchIntent'
    );
  } catch {
    aiDecision = null;
  }

  if (aiDecision) {
    return {
      needsSearch: aiDecision.needsSearch || fallbackNeeded,
      searchQuery: aiDecision.searchQuery || lastUserMsg,
    };
  }

  return {
    needsSearch: fallbackNeeded,
    searchQuery: lastUserMsg,
  };
}

function buildSystemInstruction(
  memories,
  searchContext,
  customInstructions = '',
  persona = 'general'
) {
  const today = new Date().toISOString().split('T')[0];
  const parts = [
    `You are SPLENDID AI, a precise, high-agency personal AI workspace assistant. Today's date is ${today}.`,
    buildSplendidIdentityBlock(),
    'Built-in Live Interactive Preview (Artifact Studio): SPLENDID AI includes a built-in Live Preview drawer that automatically detects and runs interactive web UIs directly in the browser. NEVER claim you cannot generate, render, or show a live preview. Whenever the user asks for a live preview, webpage, UI, widget, dashboard, calculator, timer, chart, game, or interactive app, provide a SINGLE complete, self-contained ```html document (starting with <!DOCTYPE html> with all CSS inside <style> and JS inside <script>, or Tailwind CDN) OR a SINGLE self-contained ```tsx / ```jsx React component with `export default function App()` (using React hooks and/or lucide-react icons). Keep everything in one runnable code block so the Open Live Preview button appears immediately.',
    'Response Formatting Guidelines: Organize longer responses clearly for human readability: start with a concise opening summary, use clear section headings (## / ###), short scannable bullet points with bold lead-ins, clean spacing between paragraphs, and brief takeaways. Avoid dense walls of text. When sharing code, use properly tagged fenced code blocks.',
  ];

  const personaBlock = formatPersonaForPrompt(persona);
  if (personaBlock) parts.push(personaBlock);

  const customBlock = formatCustomInstructionsForPrompt(customInstructions);
  if (customBlock) parts.push(customBlock);

  const memoryBlock = formatMemoriesForPrompt(memories);
  if (memoryBlock) parts.push(memoryBlock);

  if (searchContext?.citations?.length) {
    const snippetLines = searchContext.citations.map(
      (c, i) => `[${i + 1}] ${c.title} (${c.url})\n${c.snippet}`
    );
    parts.push(
      [
        '## Live Web Search Context (Tavily)',
        searchContext.answer ? `Direct Answer Summary: ${searchContext.answer}` : '',
        'Sources:',
        ...snippetLines,
        'Ground your response in these live sources and cite relevant source numbers or links naturally.',
      ]
        .filter(Boolean)
        .join('\n')
    );
  }

  return parts.join('\n\n');
}

function buildOpenAIMessages(messages, systemInstruction, attachments) {
  const formatted = [{ role: 'system', content: systemInstruction }];
  const list = Array.isArray(messages) ? messages : [];

  list.forEach((msg, index) => {
    const isLast = index === list.length - 1;
    const role = msg.role === 'assistant' ? 'assistant' : 'user';
    let text = typeof msg.content === 'string' ? msg.content : '';

    if (isLast && role === 'user' && Array.isArray(attachments) && attachments.length > 0) {
      const docTexts = attachments
        .filter((a) => a.textContent)
        .map((a) => `\n\n[Attached File: ${a.name}]\n\`\`\`\n${a.textContent.slice(0, 12000)}\n\`\`\``);
      const imgNotes = attachments
        .filter((a) => !a.textContent && a.name)
        .map((a) => `\n[Attached Media: ${a.name} (${a.mimeType || 'file'})]`);
      text = `${text}${docTexts.join('')}${imgNotes.join('')}`.trim();
    }

    if (text) {
      formatted.push({ role, content: text });
    }
  });

  return formatted;
}

async function generateWithGeminiFallback(
  ai,
  params,
  signal,
  candidates = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite']
) {
  let lastError = null;
  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    if (signal?.aborted) {
      throw new ProviderError('Request aborted or timed out.', 504, 'gemini');
    }
    const hasFallback = i < candidates.length - 1;
    // Give the primary model a crisp sub-budget when a fast fallback exists so 503 stalls don't freeze UX
    const subController = hasFallback ? new AbortController() : null;
    const onParentAbort = () => subController?.abort();
    if (subController && signal) {
      signal.addEventListener('abort', onParentAbort, { once: true });
    }
    const subTimer = subController ? setTimeout(() => subController.abort(), 9500) : null;
    const effectiveSignal = subController ? subController.signal : signal;

    try {
      const baseConfig = { ...(params.config || {}) };
      if (!baseConfig.thinkingConfig) {
        baseConfig.thinkingConfig = {
          thinkingLevel: model === 'gemini-3.5-flash-lite' ? 'MINIMAL' : 'LOW',
        };
      }
      const configWithSignal = effectiveSignal
        ? { ...baseConfig, abortSignal: effectiveSignal }
        : baseConfig;
      const response = await ai.models.generateContent({
        ...params,
        config: configWithSignal,
        model,
      });
      return { response, model };
    } catch (err) {
      lastError = err;
      if (signal?.aborted) {
        throw new ProviderError('Gemini request timed out.', 504, 'gemini');
      }
      const errMsg = String(err?.message || '').toLowerCase();
      const status = Number(err?.status || err?.code || 0);
      const isSubTimeout =
        hasFallback &&
        (subController?.signal?.aborted ||
          err?.name === 'AbortError' ||
          err?.name === 'TimeoutError' ||
          errMsg.includes('abort'));
      if (
        isSubTimeout ||
        status === 404 ||
        status === 429 ||
        status === 503 ||
        errMsg.includes('not_found') ||
        errMsg.includes('no longer available') ||
        errMsg.includes('high demand') ||
        errMsg.includes('rate limit') ||
        errMsg.includes('unavailable')
      ) {
        continue;
      }
      throw err;
    } finally {
      if (subTimer) clearTimeout(subTimer);
      if (subController && signal) {
        signal.removeEventListener('abort', onParentAbort);
      }
    }
  }
  throw lastError;
}

async function callGemini({
  requestedModel = 'gemini-4-hydrogen',
  messages,
  systemInstruction,
  attachments,
  useGoogleSearch,
  thinkingLevel = 'LOW',
  signal,
}) {
  const ai = getGeminiClient();
  if (!ai) {
    throw new ProviderError('GEMINI_API_KEY is not configured.', 503, 'gemini');
  }

  const startedAt = Date.now();
  const list = Array.isArray(messages) ? messages : [];
  const contents = list.map((msg, index) => {
    const isLast = index === list.length - 1;
    const role = msg.role === 'assistant' ? 'model' : 'user';
    const parts = [];

    if (isLast && role === 'user' && Array.isArray(attachments)) {
      for (const att of attachments) {
        if (att.dataUrl && att.mimeType) {
          const base64 = att.dataUrl.includes(',') ? att.dataUrl.split(',')[1] : att.dataUrl;
          if (base64) {
            parts.push({
              inlineData: {
                mimeType: att.mimeType,
                data: base64,
              },
            });
          }
        }
        if (att.textContent) {
          parts.push({
            text: `[Attached File: ${att.name}]\n${att.textContent.slice(0, 20000)}`,
          });
        }
      }
    }

    if (msg.content) {
      parts.push({ text: msg.content });
    }
    if (parts.length === 0) {
      parts.push({ text: ' ' });
    }
    return { role, parts };
  });

  const candidates =
    requestedModel === 'gemini-3.5-flash-lite'
      ? ['gemini-3.5-flash-lite', 'gemini-4-hydrogen']
      : ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'];

  const config = {
    systemInstruction,
    thinkingConfig: {
      thinkingLevel: requestedModel === 'gemini-3.5-flash-lite' ? 'MINIMAL' : thinkingLevel,
    },
  };
  if (useGoogleSearch) {
    config.tools = [{ googleSearch: {} }];
  }

  try {
    const { response, model } = await generateWithGeminiFallback(
      ai,
      {
        contents,
        config,
      },
      signal,
      candidates
    );

    const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const citations = groundingChunks
      .filter((c) => c?.web?.uri)
      .map((c) => ({
        title: c.web.title || c.web.uri,
        url: c.web.uri,
        snippet: '',
      }));

    return {
      text: (response.text || '').trim(),
      modelId: model,
      modelLabel: model === 'gemini-4-hydrogen' ? 'Gemini 4 Flash' : 'Gemini 3.5 Flash Lite',
      provider: 'gemini',
      latencyMs: Date.now() - startedAt,
      citations,
      searchProvider: citations.length > 0 ? 'gemini_grounding' : null,
    };
  } catch (err) {
    const status = err?.status || err?.code || 500;
    let cleanMsg = err?.message || 'Gemini request failed';
    try {
      const parsed = JSON.parse(cleanMsg);
      if (parsed?.error?.message) cleanMsg = parsed.error.message;
    } catch {
      // Keep original message
    }
    throw new ProviderError(cleanMsg, Number(status) || 500, 'gemini');
  }
}

async function callGroq({ messages, systemInstruction, attachments, useBrowserSearch, signal }) {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new ProviderError('GROQ_API_KEY is not configured.', 503, 'groq');
  }

  const startedAt = Date.now();
  const formattedMessages = buildOpenAIMessages(messages, systemInstruction, attachments);

  const doRequest = async (withSearch) => {
    const body = {
      model: 'openai/gpt-oss-120b',
      messages: formattedMessages,
      temperature: 0.6,
    };
    if (withSearch) {
      body.tools = [{ type: 'browser_search' }];
    }
    const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    });
    const data = await resp.json().catch(() => ({}));
    return { resp, data };
  };

  let { resp, data } = await doRequest(Boolean(useBrowserSearch));
  if (!resp.ok && useBrowserSearch && resp.status === 400 && !signal?.aborted) {
    // Retry without browser_search if rejected
    ({ resp, data } = await doRequest(false));
  }

  if (!resp.ok) {
    throw new ProviderError(
      data?.error?.message || `Groq HTTP ${resp.status}`,
      resp.status,
      'groq'
    );
  }

  const choice = data?.choices?.[0]?.message || {};
  const executedTools = choice?.executed_tools || [];
  const citations = [];
  for (const tool of executedTools) {
    const results = tool?.search_results?.results || [];
    for (const r of results) {
      if (r?.url) {
        citations.push({ title: r.title || r.url, url: r.url, snippet: r.content || '' });
      }
    }
  }

  return {
    text: (choice?.content || '').trim(),
    modelId: 'openai/gpt-oss-120b',
    modelLabel: 'Groq GPT-OSS 120B',
    provider: 'groq',
    latencyMs: Date.now() - startedAt,
    citations,
    searchProvider: citations.length > 0 ? 'groq_browser_search' : null,
  };
}

async function callOpenRouter({ modelId, messages, systemInstruction, attachments, signal }) {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) {
    throw new ProviderError('OPENROUTER_API_KEY is not configured.', 503, 'openrouter');
  }

  const startedAt = Date.now();
  const formattedMessages = buildOpenAIMessages(messages, systemInstruction, attachments);

  const attemptModel = async (slug) => {
    const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': process.env.APP_URL || 'https://splendid-ai.vercel.app',
        'X-Title': 'SPLENDID AI',
      },
      body: JSON.stringify({
        model: slug,
        messages: formattedMessages,
      }),
      ...(signal ? { signal } : {}),
    });
    const data = await resp.json().catch(() => ({}));
    return { resp, data, slug };
  };

  let result = await attemptModel(modelId);
  if (
    !result.resp.ok &&
    !signal?.aborted &&
    modelId !== 'openrouter/free' &&
    [400, 404, 429, 502, 503].includes(result.resp.status)
  ) {
    result = await attemptModel('openrouter/free');
  }

  if (!result.resp.ok) {
    throw new ProviderError(
      result.data?.error?.message || `OpenRouter HTTP ${result.resp.status}`,
      result.resp.status,
      'openrouter'
    );
  }

  const text = (result.data?.choices?.[0]?.message?.content || '').trim();
  const meta = getModelMeta(result.slug);

  return {
    text,
    modelId: result.slug,
    modelLabel: meta.label,
    provider: 'openrouter',
    latencyMs: Date.now() - startedAt,
    citations: [],
    searchProvider: null,
  };
}

async function callCloudflare({ messages, systemInstruction, attachments, signal }) {
  const apiKey = process.env.CLOUDFLARE_API_KEY?.trim();
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  if (!apiKey || !accountId) {
    throw new ProviderError('CLOUDFLARE_API_KEY or CLOUDFLARE_ACCOUNT_ID is not configured.', 503, 'cloudflare');
  }

  const startedAt = Date.now();
  const formattedMessages = buildOpenAIMessages(messages, systemInstruction, attachments);
  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/@cf/meta/llama-3.3-70b-instruct-fp8-fast`;

  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      messages: formattedMessages,
    }),
    ...(signal ? { signal } : {}),
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || data?.success === false) {
    const errMsg = data?.errors?.[0]?.message || `Cloudflare HTTP ${resp.status}`;
    throw new ProviderError(errMsg, resp.status || 500, 'cloudflare');
  }

  const text = (data?.result?.response || data?.result?.choices?.[0]?.message?.content || '').trim();
  return {
    text,
    modelId: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    modelLabel: 'Cloudflare Llama 3.3 70B',
    provider: 'cloudflare',
    latencyMs: Date.now() - startedAt,
    citations: [],
    searchProvider: null,
  };
}

async function callModelById({
  modelId,
  messages,
  systemInstruction,
  attachments,
  useNativeSearchFallback,
  thinkingLevel = 'LOW',
  signal,
}) {
  if (modelId === 'gemini-4-hydrogen' || modelId === 'gemini-2.5-flash' || modelId === 'gemini-3.5-flash-lite') {
    return callGemini({
      requestedModel: modelId,
      messages,
      systemInstruction,
      attachments,
      useGoogleSearch: useNativeSearchFallback,
      thinkingLevel,
      signal,
    });
  }
  if (modelId === 'openai/gpt-oss-120b') {
    return callGroq({
      messages,
      systemInstruction,
      attachments,
      useBrowserSearch: useNativeSearchFallback,
      signal,
    });
  }
  if (modelId === '@cf/meta/llama-3.3-70b-instruct-fp8-fast') {
    return callCloudflare({ messages, systemInstruction, attachments, signal });
  }
  return callOpenRouter({ modelId, messages, systemInstruction, attachments, signal });
}

async function handleExtractMemories(req, res) {
  const { userMessage = '', existingMemories = [] } = req.body || {};
  if (!userMessage.trim() || userMessage.trim().startsWith('/image')) {
    return res.status(200).json({ memories: [] });
  }

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(200).json({ memories: [] });
  }

  try {
    const existingList = (existingMemories || [])
      .map((m) => (typeof m === 'string' ? m : m?.content || ''))
      .filter(Boolean)
      .slice(0, 50);

    const prompt = [
      'Analyze this user message and extract ONLY durable, long-term personal facts, preferences, ongoing project details, or explicit assistant instructions worth remembering across future chats.',
      'Do NOT extract ephemeral one-off questions, greetings, or facts already listed in Existing Memories.',
      'Keep each memory concise (under 140 characters). Return an empty array [] if nothing new is worth saving.',
      '',
      `Existing Memories:\n${existingList.length ? existingList.map((m) => `- ${m}`).join('\n') : '(none)'}`,
      '',
      `User Message:\n${userMessage}`,
    ].join('\n');

    const { response } = await withAbortTimeout(
      (signal) =>
        generateWithGeminiFallback(
          ai,
          {
            contents: prompt,
            config: {
              thinkingConfig: { thinkingLevel: 'MINIMAL' },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    content: { type: Type.STRING },
                    category: { type: Type.STRING },
                  },
                  required: ['content', 'category'],
                },
              },
            },
          },
          signal,
          ['gemini-3.5-flash-lite']
        ),
      2800,
      'MemoryExtraction'
    );

    const parsed = JSON.parse((response.text || '[]').trim());
    const unique = deduplicateMemories(existingMemories, Array.isArray(parsed) ? parsed : []);
    return res.status(200).json({ memories: unique });
  } catch {
    return res.status(200).json({ memories: [] });
  }
}

async function handleAutoTitle(req, res) {
  const { userMessage = '' } = req.body || {};
  const fallback = deriveChatTitle(userMessage);
  const ai = getGeminiClient();
  if (!ai || !userMessage.trim()) {
    return res.status(200).json({ title: fallback });
  }

  try {
    const { response } = await withAbortTimeout(
      (signal) =>
        generateWithGeminiFallback(
          ai,
          {
            contents: `Create a concise 3 to 6 word title (no quotes, no trailing punctuation) summarizing this prompt:\n\n${userMessage.slice(0, 500)}`,
            config: {
              thinkingConfig: { thinkingLevel: 'MINIMAL' },
            },
          },
          signal,
          ['gemini-3.5-flash-lite']
        ),
      2500,
      'AutoTitle'
    );
    const title = (response.text || '').replace(/["'\n]/g, '').trim().slice(0, 80);
    return res.status(200).json({ title: title || fallback });
  } catch {
    return res.status(200).json({ title: fallback });
  }
}

async function handleFollowUps(req, res) {
  const { userMessage = '', assistantMessage = '', persona = 'general' } = req.body || {};
  const fallback = buildFollowUpSuggestions({
    prompt: userMessage,
    responseText: assistantMessage,
    persona,
  });

  if (!userMessage.trim() && !assistantMessage.trim()) {
    return res.status(200).json({ followUps: fallback });
  }

  const prompt = [
    'Generate exactly 3 short, high-value follow-up questions or next-step prompts the user could click next.',
    'Each suggestion must be concise (under 65 characters), actionable, directly tailored to the conversation below, and have no leading numbers or bullet symbols.',
    '',
    `User Prompt:\n${String(userMessage).slice(0, 600)}`,
    '',
    `Assistant Reply:\n${String(assistantMessage).slice(0, 1400)}`,
  ].join('\n');

  try {
    const ai = getGeminiClient();
    if (ai) {
      const result = await withAbortTimeout(
        (signal) =>
          generateWithGeminiFallback(
            ai,
            {
              contents: prompt,
              config: {
                temperature: 0.5,
                thinkingConfig: { thinkingLevel: 'MINIMAL' },
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
            },
            signal,
            ['gemini-3.5-flash-lite']
          ),
        2500,
        'FollowUps'
      );
      const parsed = JSON.parse((result.response.text || '[]').trim());
      if (Array.isArray(parsed)) {
        const clean = parsed
          .filter((item) => typeof item === 'string' && item.trim().length >= 4)
          .map((item) => item.trim().slice(0, 72))
          .slice(0, 3);
        if (clean.length === 3) {
          return res.status(200).json({ followUps: clean });
        }
      }
    }
  } catch {
    // Fall back cleanly to deterministic suggestions
  }

  return res.status(200).json({ followUps: fallback });
}

async function refineImagePromptInvisible(rawPrompt) {
  const clean = String(rawPrompt || '').trim();
  if (!clean) return clean;

  const systemInstruction = [
    'You are an invisible image-generation prompt enhancer.',
    'Rewrite the user prompt into a single vivid, cohesive visual generation prompt optimized for modern diffusion and native image models.',
    'Preserve 100% of the user subject, characters, text, objects, and explicit style choices—never invent unrelated subjects.',
    'Enhance implicit visual clarity with tasteful lighting, framing/composition, surface texture, atmosphere, and color harmony.',
    'Output ONLY the final refined prompt in plain text (under 360 characters), with zero quotes, zero labels, and zero commentary.',
  ].join(' ');

  const ai = getGeminiClient();
  if (ai) {
    try {
      const interaction = await withAbortTimeout(
        () =>
          ai.interactions.create({
            model: 'gemini-3.5-flash-lite',
            system_instruction: systemInstruction,
            input: clean.slice(0, 600),
            generation_config: {
              thinking_level: 'minimal',
              temperature: 0.65,
            },
            store: false,
          }),
        2000,
        'ImagePromptRefine'
      );
      const refined = sanitizeRefinedImagePrompt(interaction?.output_text, clean);
      if (refined && refined !== clean) {
        return refined;
      }
    } catch {
      // Fall through cleanly to Groq or raw prompt
    }
  }

  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    try {
      const resp = await withAbortTimeout(
        (signal) =>
          fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${groqKey}`,
            },
            signal,
            body: JSON.stringify({
              model: 'openai/gpt-oss-120b',
              temperature: 0.65,
              max_tokens: 180,
              messages: [
                { role: 'system', content: systemInstruction },
                { role: 'user', content: clean.slice(0, 600) },
              ],
            }),
          }),
        2000,
        'ImagePromptRefineGroq'
      );
      if (resp.ok) {
        const data = await resp.json().catch(() => ({}));
        const candidate = data?.choices?.[0]?.message?.content;
        return sanitizeRefinedImagePrompt(candidate, clean);
      }
    } catch {
      // Fall back transparently to original prompt
    }
  }

  return clean;
}

async function handleGenerateImage(req, res) {
  const { prompt = '' } = req.body || {};
  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) {
    return res.status(400).json({ error: 'Image prompt is required.' });
  }

  const startedAt = Date.now();
  const safeSeed = Math.floor(Math.random() * 2147483646) + 1;
  const errors = [];

  // Silently optimize prompt on the server for richer composition & lighting (invisible to user UI)
  const generationPrompt = await refineImagePromptInvisible(cleanPrompt);

  // 1. Cloudflare Workers AI (Flux-1-Schnell -> SDXL) if configured
  const cfKey = process.env.CLOUDFLARE_API_KEY?.trim();
  const cfAccount = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  if (cfKey && cfAccount) {
    for (const cfModel of [
      '@cf/black-forest-labs/flux-1-schnell',
      '@cf/stabilityai/stable-diffusion-xl-base-1.0',
    ]) {
      try {
        const resp = await withAbortTimeout(
          (signal) =>
            fetch(`https://api.cloudflare.com/client/v4/accounts/${cfAccount}/ai/run/${cfModel}`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${cfKey}`,
              },
              body: JSON.stringify({ prompt: generationPrompt }),
              signal,
            }),
          14000,
          `Cloudflare ${cfModel}`
        );

        const contentType = resp.headers.get('content-type') || '';
        if (resp.ok && contentType.startsWith('image/')) {
          const buf = Buffer.from(await resp.arrayBuffer());
          return res.status(200).json({
            imageUrl: `data:${contentType};base64,${buf.toString('base64')}`,
            modelId: cfModel,
            modelLabel: cfModel.includes('flux') ? 'Cloudflare Flux 1 Schnell' : 'Cloudflare SDXL',
            provider: 'cloudflare',
            latencyMs: Date.now() - startedAt,
          });
        }
        const json = await resp.json().catch(() => null);
        if (resp.ok && json?.result?.image) {
          return res.status(200).json({
            imageUrl: `data:image/png;base64,${json.result.image}`,
            modelId: cfModel,
            modelLabel: cfModel.includes('flux') ? 'Cloudflare Flux 1 Schnell' : 'Cloudflare SDXL',
            provider: 'cloudflare',
            latencyMs: Date.now() - startedAt,
          });
        }
        errors.push(`Cloudflare (${cfModel}): HTTP ${resp.status}`);
      } catch (err) {
        errors.push(`Cloudflare (${cfModel}): ${err?.message || 'failed'}`);
      }
    }
  }

  // 2. Gemini Native Image Model (gemini-3.1-flash-lite-image) if GEMINI_API_KEY supports it
  const ai = getGeminiClient();
  if (ai) {
    try {
      const interaction = await withAbortTimeout(
        () =>
          ai.interactions.create({
            model: 'gemini-3.1-flash-lite-image',
            input: generationPrompt,
            response_format: {
              type: 'image',
              aspect_ratio: '1:1',
            },
            store: false,
          }),
        14000,
        'Gemini Image'
      );
      const img = interaction.output_image;
      if (img?.data) {
        const mimeType = img.mime_type || 'image/png';
        return res.status(200).json({
          imageUrl: `data:${mimeType};base64,${img.data}`,
          modelId: 'gemini-3.1-flash-lite-image',
          modelLabel: 'Gemini Flash Image',
          provider: 'gemini',
          latencyMs: Date.now() - startedAt,
        });
      }
      errors.push('Gemini Image: no image bytes returned');
    } catch (err) {
      errors.push(`Gemini Image: ${err?.message || 'unavailable'}`);
    }
  }

  // 3. Pollinations Flux server-side fetch (with valid 31-bit seed + optional API key)
  const encodedPrompt = encodeURIComponent(generationPrompt);
  const pollinationsUrl = `https://image.pollinations.ai/prompt/${encodedPrompt}?model=flux&width=768&height=768&nologo=true&seed=${safeSeed}`;
  const pollinationsKey = process.env.POLLINATIONS_API_KEY?.trim();

  try {
    const resp = await withAbortTimeout(
      (signal) =>
        fetch(pollinationsUrl, {
          headers: pollinationsKey ? { Authorization: `Bearer ${pollinationsKey}` } : {},
          signal,
        }),
      12000,
      'Pollinations Flux'
    );
    const contentType = resp.headers.get('content-type') || '';
    if (resp.ok && contentType.startsWith('image/')) {
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.length > 500) {
        return res.status(200).json({
          imageUrl: `data:${contentType.split(';')[0]};base64,${buf.toString('base64')}`,
          modelId: 'pollinations-flux',
          modelLabel: 'Pollinations Flux',
          provider: 'pollinations',
          latencyMs: Date.now() - startedAt,
        });
      }
    }
    const errBody = await resp.json().catch(() => null);
    const errMsg = errBody?.error?.message || `HTTP ${resp.status}`;
    errors.push(`Pollinations Flux: ${errMsg}`);

    // If server IP hit Pollinations' per-network 45s limit, let browser try directly with valid 31-bit seed
    if (resp.status === 402 || resp.status === 429) {
      return res.status(200).json({
        imageUrl: pollinationsUrl,
        modelId: 'pollinations-flux',
        modelLabel: 'Pollinations Flux (Direct)',
        provider: 'pollinations',
        directFallback: true,
        notice: errMsg,
        latencyMs: Date.now() - startedAt,
      });
    }
  } catch (err) {
    errors.push(`Pollinations Flux: ${err?.message || 'failed'}`);
  }

  return res.status(502).json({
    error: `Image generation failed across available models. ${errors.join(' | ')}`,
  });
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { action = 'chat' } = req.body || {};
  if (action === 'extract_memories') {
    return handleExtractMemories(req, res);
  }
  if (action === 'auto_title') {
    return handleAutoTitle(req, res);
  }
  if (action === 'follow_ups') {
    return handleFollowUps(req, res);
  }
  if (action === 'generate_image') {
    return handleGenerateImage(req, res);
  }

  const startedAt = Date.now();
  const {
    messages = [],
    memories = [],
    customInstructions = '',
    persona = 'general',
    intelligenceMode = 'auto',
    selectedModel = 'gemini-4-hydrogen',
    compareModels = ['gemini-4-hydrogen', 'openai/gpt-oss-120b'],
    attachments = [],
  } = req.body || {};

  const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
  if (!lastUserMsg.trim() && (!Array.isArray(attachments) || attachments.length === 0)) {
    return res.status(400).json({ error: 'Prompt or attachment is required.' });
  }

  const personaPreset = getPersonaPreset(persona);
  const effectiveMode = personaPreset.activatesCouncil ? 'council' : intelligenceMode;

  // Step 1: Automatic AI-Driven Web Search Detection (or forced when Deep Researcher persona is active)
  const searchDecision = await detectWebSearchIntentWithAI(lastUserMsg, messages);
  const shouldSearch = Boolean(personaPreset.activatesWebSearch || searchDecision.needsSearch);
  let tavilyContext = null;
  if (shouldSearch) {
    tavilyContext = await runTavilySearch(searchDecision.searchQuery || lastUserMsg);
  }
  const useNativeSearchFallback = shouldSearch && !tavilyContext;
  const systemInstruction = buildSystemInstruction(
    memories,
    tavilyContext,
    customInstructions,
    personaPreset.id
  );
  const baseCitations = tavilyContext?.citations || [];
  const baseSearchProvider = tavilyContext ? 'tavily' : null;

  try {
    // Mode 1: Smart Auto-Router + Fast Failsafe Chain with Per-Attempt Timeout Guards
    if (effectiveMode === 'auto') {
      const hasAttachment = Array.isArray(attachments) && attachments.length > 0;
      const route = classifyAutoRoute(lastUserMsg, hasAttachment);

      // Build ordered candidate chain: Primary -> Fast Failsafes -> Remaining configured providers
      const rawOrder = [route.modelId];
      for (const fallbackId of [
        '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
        'gemini-4-hydrogen',
        'openai/gpt-oss-120b',
        'openrouter/free',
      ]) {
        if (!rawOrder.includes(fallbackId)) {
          rawOrder.push(fallbackId);
        }
      }
      const configuredOrder = rawOrder.filter((id) => isProviderConfiguredForModel(id));
      const candidateOrder = configuredOrder.length > 0 ? configuredOrder : rawOrder;

      const errors = [];
      for (let i = 0; i < candidateOrder.length; i++) {
        const candidateId = candidateOrder[i];
        const remaining = getRemainingBudgetMs(startedAt, 0);
        if (remaining < 1800) {
          errors.push(`${candidateId}: skipped (server budget nearly exhausted)`);
          break;
        }
        const meta = getModelMeta(candidateId);
        const isFreeOpenRouter = candidateId.includes(':free') || candidateId === 'openrouter/free';
        const attemptTimeoutMs = Math.min(isFreeOpenRouter ? 8500 : 16000, remaining);

        try {
          const result = await withAbortTimeout(
            (signal) =>
              callModelById({
                modelId: candidateId,
                messages,
                systemInstruction,
                attachments,
                useNativeSearchFallback,
                signal,
              }),
            attemptTimeoutMs,
            meta.label
          );
          const mergedCitations = baseCitations.length > 0 ? baseCitations : result.citations;
          const searchProvider = baseSearchProvider || result.searchProvider;

          return res.status(200).json({
            mode: 'auto',
            text: result.text,
            modelId: result.modelId,
            modelLabel: result.modelLabel,
            provider: result.provider,
            routeReason: i === 0 ? route.reason : `Failsafe fallback (${route.reason})`,
            fallbackUsed: i > 0,
            citations: mergedCitations,
            searchProvider,
            tavilyUsed: searchProvider === 'tavily',
            followUps: buildFollowUpSuggestions({
              prompt: lastUserMsg,
              responseText: result.text,
              hasCitations: mergedCitations.length > 0,
              persona: personaPreset.id,
            }),
            latencyMs: Date.now() - startedAt,
          });
        } catch (err) {
          errors.push(`${candidateId}: ${err.message}`);
        }
      }

      const timedOut = errors.some((e) => e.toLowerCase().includes('timed out'));
      return res.status(timedOut ? 504 : 503).json({
        error: `No configured AI provider could complete the request in time. Details: ${errors.join(' | ')}`,
      });
    }

    // Mode 2: Council / Best-Answer Mode with Deadline-Budgeted Drafts + Judge + Fast Failsafe
    if (effectiveMode === 'council') {
      const allCouncilTargets = [
        'gemini-4-hydrogen',
        'openai/gpt-oss-120b',
        'nvidia/nemotron-3-ultra-550b-a55b:free',
        '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
      ];
      const configuredTargets = allCouncilTargets.filter((id) => isProviderConfiguredForModel(id));
      const councilTargets = configuredTargets.length > 0 ? configuredTargets : allCouncilTargets;

      const settled = await Promise.allSettled(
        councilTargets.map((modelId) => {
          const meta = getModelMeta(modelId);
          const isFreeOpenRouter = modelId.includes(':free') || modelId === 'openrouter/free';
          const draftTimeoutMs = Math.min(
            isFreeOpenRouter ? 9500 : COUNCIL_MODEL_TIMEOUT_MS,
            getRemainingBudgetMs(startedAt, 5000)
          );
          return withAbortTimeout(
            (signal) =>
              callModelById({
                modelId,
                messages,
                systemInstruction,
                attachments,
                useNativeSearchFallback,
                signal,
              }),
            draftTimeoutMs,
            meta.label
          );
        })
      );

      const councilDrafts = settled.map((resItem, idx) => {
        const targetId = councilTargets[idx];
        const meta = getModelMeta(targetId);
        if (resItem.status === 'fulfilled') {
          return {
            modelId: resItem.value.modelId,
            modelLabel: resItem.value.modelLabel,
            provider: resItem.value.provider,
            text: resItem.value.text,
            latencyMs: resItem.value.latencyMs,
            citations: resItem.value.citations || [],
            searchProvider: resItem.value.searchProvider || null,
            status: 'fulfilled',
          };
        }
        return {
          modelId: targetId,
          modelLabel: meta.label,
          provider: meta.provider,
          text: '',
          latencyMs: 0,
          error: resItem.reason?.message || 'Unavailable',
          status: 'rejected',
        };
      });

      const successful = councilDrafts.filter((d) => d.status === 'fulfilled' && d.text);
      if (successful.length === 0) {
        // Automatic single-model fast failsafe if all parallel council drafts timed out or failed
        const failsafeCandidates = [
          'gemini-3.5-flash-lite',
          'openai/gpt-oss-120b',
          '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
          'openrouter/free',
        ].filter((id) => isProviderConfiguredForModel(id));

        for (const fallbackId of failsafeCandidates) {
          const remaining = getRemainingBudgetMs(startedAt, 0);
          if (remaining < 3500) break;
          const meta = getModelMeta(fallbackId);
          try {
            const fallbackResult = await withAbortTimeout(
              (signal) =>
                callModelById({
                  modelId: fallbackId,
                  messages,
                  systemInstruction,
                  attachments,
                  useNativeSearchFallback,
                  thinkingLevel: 'MINIMAL',
                  signal,
                }),
              Math.min(11000, remaining - 400),
              meta.label
            );
            if (fallbackResult?.text) {
              const mergedCitations =
                baseCitations.length > 0 ? baseCitations : fallbackResult.citations || [];
              const searchProvider = baseSearchProvider || fallbackResult.searchProvider || null;
              return res.status(200).json({
                mode: 'council',
                text: fallbackResult.text,
                modelId: fallbackResult.modelId,
                modelLabel: `Council (Failsafe · ${fallbackResult.modelLabel})`,
                provider: fallbackResult.provider,
                fallbackUsed: true,
                councilDrafts,
                citations: mergedCitations,
                searchProvider,
                tavilyUsed: searchProvider === 'tavily',
                followUps: buildFollowUpSuggestions({
                  prompt: lastUserMsg,
                  responseText: fallbackResult.text,
                  hasCitations: mergedCitations.length > 0,
                  persona: personaPreset.id,
                }),
                latencyMs: Date.now() - startedAt,
              });
            }
          } catch {
            // Try next configured fast failsafe
          }
        }

        const draftErrorSummary = councilDrafts
          .map((d) => `${d.modelLabel}: ${d.error || 'Failed'}`)
          .slice(0, 3)
          .join(' | ');
        return res.status(504).json({
          error: `All council models failed or timed out. Check Settings → API Health or try Smart Auto mode.${
            draftErrorSummary ? ` (${draftErrorSummary})` : ''
          }`,
          councilDrafts,
        });
      }

      // Collect any native search citations from drafts if Tavily wasn't used
      const draftCitations = successful.flatMap((d) => d.citations || []);
      const mergedCitations = baseCitations.length > 0 ? baseCitations : draftCitations;
      const searchProvider =
        baseSearchProvider || successful.find((d) => d.searchProvider)?.searchProvider || null;

      let synthesizedText = successful[0].text;
      let judgeLabel =
        successful.length === 1
          ? `Council (${successful[0].modelLabel})`
          : `Council (${successful.length} models · ${successful[0].modelLabel})`;

      const ai = getGeminiClient();
      const remainingForJudge = getRemainingBudgetMs(startedAt, 0);
      if (ai && successful.length > 1 && remainingForJudge > 3500) {
        const judgePrompt = [
          'You are the Master Judge & Synthesizer for SPLENDID AI.',
          `User Question:\n${lastUserMsg}`,
          '',
          'Below are independent responses from multiple AI models that finished within the timeout window. Synthesize the single most accurate, thorough, well-structured final answer by combining their strongest insights, resolving contradictions, and omitting fluff.',
          '',
          ...successful.map(
            (d, i) => `### Draft ${i + 1}: ${d.modelLabel}\n${d.text}`
          ),
        ].join('\n\n');

        try {
          const { response: judgeResp } = await withAbortTimeout(
            (signal) =>
              generateWithGeminiFallback(
                ai,
                {
                  contents: judgePrompt,
                  config: {
                    systemInstruction,
                    thinkingConfig: { thinkingLevel: 'LOW' },
                  },
                },
                signal,
                ['gemini-3.5-flash-lite', 'gemini-4-hydrogen']
              ),
            Math.min(10000, remainingForJudge - 500),
            'Gemini Judge'
          );
          if (judgeResp.text?.trim()) {
            synthesizedText = judgeResp.text.trim();
            judgeLabel = `Council (${successful.length} models -> Gemini Judge)`;
          }
        } catch {
          // Keep strongest finished draft if Judge times out or fails
        }
      }

      return res.status(200).json({
        mode: 'council',
        text: synthesizedText,
        modelId: 'council',
        modelLabel: judgeLabel,
        provider: 'council',
        councilDrafts,
        citations: mergedCitations,
        searchProvider,
        tavilyUsed: searchProvider === 'tavily',
        followUps: buildFollowUpSuggestions({
          prompt: lastUserMsg,
          responseText: synthesizedText,
          hasCitations: mergedCitations.length > 0,
          persona: personaPreset.id,
        }),
        latencyMs: Date.now() - startedAt,
      });
    }

    // Mode 3: Compare Side-by-Side Mode (Per-Model Timeout Guards so fast columns still render)
    if (effectiveMode === 'compare') {
      const targets = (Array.isArray(compareModels) ? compareModels : [])
        .filter(Boolean)
        .slice(0, 3);
      if (targets.length < 2) {
        return res.status(400).json({ error: 'Select at least 2 models for Side-by-Side Comparison.' });
      }

      const compareTimeoutMs = Math.min(15000, getRemainingBudgetMs(startedAt, 5000));
      const settled = await Promise.allSettled(
        targets.map((modelId) => {
          const meta = getModelMeta(modelId);
          return withAbortTimeout(
            (signal) =>
              callModelById({
                modelId,
                messages,
                systemInstruction,
                attachments,
                useNativeSearchFallback,
                signal,
              }),
            compareTimeoutMs,
            meta.label
          );
        })
      );

      const compareResults = settled.map((resItem, idx) => {
        const targetId = targets[idx];
        const meta = getModelMeta(targetId);
        if (resItem.status === 'fulfilled') {
          return {
            modelId: resItem.value.modelId,
            modelLabel: resItem.value.modelLabel,
            provider: resItem.value.provider,
            text: resItem.value.text,
            latencyMs: resItem.value.latencyMs,
            citations: resItem.value.citations || [],
            searchProvider: resItem.value.searchProvider || null,
            error: null,
          };
        }
        return {
          modelId: targetId,
          modelLabel: meta.label,
          provider: meta.provider,
          text: '',
          latencyMs: 0,
          citations: [],
          error: resItem.reason?.message || 'Unavailable',
        };
      });

      const mergedCitations =
        baseCitations.length > 0
          ? baseCitations
          : compareResults.flatMap((r) => r.citations || []);
      const searchProvider =
        baseSearchProvider || compareResults.find((r) => r.searchProvider)?.searchProvider || null;

      const compareText = compareResults.find((r) => r.text)?.text || 'Comparison complete.';
      return res.status(200).json({
        mode: 'compare',
        text: compareText,
        modelId: targets.join(' vs '),
        modelLabel: `Compare (${compareResults.map((r) => r.modelLabel).join(' vs ')})`,
        provider: 'compare',
        compareResults,
        citations: mergedCitations,
        searchProvider,
        tavilyUsed: searchProvider === 'tavily',
        followUps: buildFollowUpSuggestions({
          prompt: lastUserMsg,
          responseText: compareText,
          hasCitations: mergedCitations.length > 0,
          persona: personaPreset.id,
        }),
        latencyMs: Date.now() - startedAt,
      });
    }

    // Mode 4: Manual Model Picker with Timeout Guard
    const manualMeta = getModelMeta(selectedModel);
    const manualTimeoutMs = Math.min(22000, getRemainingBudgetMs(startedAt, 6000));
    const result = await withAbortTimeout(
      (signal) =>
        callModelById({
          modelId: selectedModel,
          messages,
          systemInstruction,
          attachments,
          useNativeSearchFallback,
          signal,
        }),
      manualTimeoutMs,
      manualMeta.label
    );
    const mergedCitations = baseCitations.length > 0 ? baseCitations : result.citations;
    const searchProvider = baseSearchProvider || result.searchProvider;

    return res.status(200).json({
      mode: 'manual',
      text: result.text,
      modelId: result.modelId,
      modelLabel: result.modelLabel,
      provider: result.provider,
      citations: mergedCitations,
      searchProvider,
      tavilyUsed: searchProvider === 'tavily',
      followUps: buildFollowUpSuggestions({
        prompt: lastUserMsg,
        responseText: result.text,
        hasCitations: mergedCitations.length > 0,
        persona: personaPreset.id,
      }),
      latencyMs: Date.now() - startedAt,
    });
  } catch (err) {
    const isTimeout =
      err?.name === 'TimeoutError' ||
      err?.status === 504 ||
      (err instanceof Error && err.message.toLowerCase().includes('timed out'));
    const status = isTimeout ? 504 : err instanceof ProviderError ? err.status : 500;
    const message = isTimeout
      ? `${err instanceof Error ? err.message : 'Model request timed out'}. Try again or switch to Smart Auto mode for automatic failover.`
      : err instanceof Error
      ? err.message
      : 'Unexpected server error';
    return res.status(status).json({
      error: message,
    });
  }
}
