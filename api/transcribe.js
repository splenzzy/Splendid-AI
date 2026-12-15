import { withAbortTimeout } from './_lib/routing.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (!groqKey) {
    return res.status(503).json({
      error: 'GROQ_API_KEY is not configured on the server. Add GROQ_API_KEY to enable Whisper voice transcription.',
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
      15000,
      'Whisper transcription'
    );

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const msg = data?.error?.message || `Groq Whisper returned HTTP ${response.status}`;
      return res.status(response.status).json({ error: msg });
    }

    return res.status(200).json({
      text: (data?.text || '').trim(),
      model: 'whisper-large-v3-turbo',
      latencyMs: Date.now() - startedAt,
    });
  } catch (err) {
    const status = err?.status === 504 ? 504 : 500;
    return res.status(status).json({
      error: err instanceof Error ? err.message : 'Transcription failed.',
    });
  }
}
