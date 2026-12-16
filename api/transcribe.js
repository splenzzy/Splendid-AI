import { GoogleGenAI } from '@google/genai';
import { withAbortTimeout } from './_lib/routing.js';

const geminiApiKey = process.env.GEMINI_API_KEY?.trim();
const validGeminiKey =
  geminiApiKey && geminiApiKey !== 'MY_GEMINI_API_KEY' ? geminiApiKey : null;

const audioAi = validGeminiKey
  ? new GoogleGenAI({
      apiKey: validGeminiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

const ai = validGeminiKey
  ? new GoogleGenAI({
      apiKey: validGeminiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

async function transcribeWithGroq(audioBuffer, mimeType, filename, groqKey) {
  const blob = new Blob([audioBuffer], { type: mimeType });
  const formData = new FormData();
  formData.append('file', blob, filename);
  formData.append('model', 'whisper-large-v3-turbo');
  formData.append('response_format', 'json');

  const response = await withAbortTimeout(
    (signal) =>
      fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${groqKey}`,
        },
        body: formData,
        signal,
      }),
    10000,
    'Whisper transcription'
  );

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error?.message || `Groq Whisper returned HTTP ${response.status}`);
  }

  return {
    text: (data?.text || '').trim(),
    model: 'whisper-large-v3-turbo',
  };
}

async function transcribeWithGemini(cleanBase64, mimeType) {
  if (!audioAi && !ai) {
    throw new Error('GEMINI_API_KEY is not configured.');
  }

  const normalizedMime = (mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';

  // Prefer gemini-3.5-flash-lite with minimal thinking for fastest turnaround,
  // falling back to dedicated gemini-3.5-transcribe on v1beta.
  if (ai) {
    try {
      const fastInteraction = await withAbortTimeout(
        () =>
          ai.interactions.create({
            model: 'gemini-3.5-flash-lite',
            input: [
              {
                type: 'audio',
                data: cleanBase64,
                mime_type: normalizedMime,
              },
              {
                type: 'text',
                text: 'Transcribe the spoken words verbatim. Return only the exact transcript text with no extra commentary. If there is no speech, return an empty string.',
              },
            ],
            generation_config: { thinking_level: 'minimal' },
            store: false,
          }),
        14000,
        'Gemini Flash Lite transcription'
      );

      return {
        text: (fastInteraction.output_text || '').trim(),
        model: 'gemini-3.5-flash-lite',
      };
    } catch {
      // Fall through to gemini-3.5-transcribe
    }
  }

  const client = audioAi || ai;
  const interaction = await withAbortTimeout(
    () =>
      client.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: cleanBase64,
            mime_type: normalizedMime,
          },
          {
            type: 'text',
            text: 'Transcribe this audio.',
          },
        ],
        store: false,
      }),
    20000,
    'Gemini transcription'
  );

  return {
    text: (interaction.output_text || '').trim(),
    model: 'gemini-3.5-transcribe',
  };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (!groqKey && !validGeminiKey) {
    return res.status(503).json({
      error: 'No transcription provider is configured. Set GROQ_API_KEY or GEMINI_API_KEY on the server.',
    });
  }

  const { audioBase64, mimeType = 'audio/webm', filename = 'recording.webm' } = req.body || {};
  if (!audioBase64 || typeof audioBase64 !== 'string') {
    return res.status(400).json({ error: 'Missing audioBase64 payload.' });
  }

  const startedAt = Date.now();
  try {
    const cleanBase64 = audioBase64.includes(',') ? audioBase64.split(',')[1] : audioBase64;
    const audioBuffer = Buffer.from(cleanBase64, 'base64');
    if (audioBuffer.length === 0) {
      return res.status(400).json({ error: 'Empty audio recording.' });
    }
    if (audioBuffer.length > 24 * 1024 * 1024) {
      return res.status(413).json({ error: 'Audio recording exceeds 24MB limit.' });
    }

    let result = null;
    if (groqKey) {
      try {
        result = await transcribeWithGroq(audioBuffer, mimeType, filename, groqKey);
      } catch (groqErr) {
        if (!validGeminiKey) throw groqErr;
      }
    }

    if (!result && validGeminiKey) {
      result = await transcribeWithGemini(cleanBase64, mimeType);
    }

    return res.status(200).json({
      text: result?.text || '',
      model: result?.model || 'unknown',
      latencyMs: Date.now() - startedAt,
    });
  } catch (err) {
    const status = err?.status === 504 ? 504 : 500;
    return res.status(status).json({
      error: err instanceof Error ? err.message : 'Transcription failed.',
    });
  }
}
