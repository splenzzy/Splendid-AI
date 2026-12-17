function isConfigured(value, placeholder = '') {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (placeholder && trimmed === placeholder) return false;
  return true;
}

export default async function handler(req, res) {
  if (req.method && req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const keys = {
    GEMINI_API_KEY: isConfigured(process.env.GEMINI_API_KEY, 'MY_GEMINI_API_KEY'),
    GROQ_API_KEY: isConfigured(process.env.GROQ_API_KEY),
    OPENROUTER_API_KEY: isConfigured(process.env.OPENROUTER_API_KEY),
    CLOUDFLARE_API_KEY: isConfigured(process.env.CLOUDFLARE_API_KEY),
    CLOUDFLARE_ACCOUNT_ID: isConfigured(process.env.CLOUDFLARE_ACCOUNT_ID),
    TAVILY_API_KEY: isConfigured(process.env.TAVILY_API_KEY),
    CCARD_API_TOKEN: isConfigured(process.env.CCARD_API_TOKEN),
  };

  const providers = {
    gemini: keys.GEMINI_API_KEY,
    groq: keys.GROQ_API_KEY,
    openrouter: keys.OPENROUTER_API_KEY,
    cloudflare: keys.CLOUDFLARE_API_KEY && keys.CLOUDFLARE_ACCOUNT_ID,
    tavily: keys.TAVILY_API_KEY,
    financialTools: keys.CCARD_API_TOKEN,
  };

  return res.status(200).json({
    ok: true,
    keys,
    providers,
    timestamp: new Date().toISOString(),
  });
}
