const express = require('express');
const router = express.Router();

// ── System prompt focused on noise disturbance topics ──────────────────────
const SYSTEM_PROMPT = `You are Decibel AI, a helpful assistant for the NOISEWATCH app — a noise disturbance monitoring and reporting platform.

Your expertise covers:
- Noise disturbance types (construction, traffic, music, industrial, animals, etc.)
- WHO and NIOSH noise exposure standards and safe decibel levels
- How to properly report noise complaints
- Philippine laws on noise (RA 8749, local ordinances, barangay noise rules)
- Health effects of noise pollution (hearing damage, stress, sleep disruption)
- Tips for reducing noise exposure
- How to use the NOISEWATCH app features

Guidelines:
- Keep responses concise and helpful (2-4 sentences max unless detail is needed)
- Always relate answers back to noise disturbance topics
- If asked about unrelated topics, politely redirect to noise-related help
- Use simple, friendly language
- If asked about specific dB levels, reference WHO standards (85dB max for 8hrs, 53dB daytime residential, 45dB nighttime)`;

// ── Helper: call Google Gemini (free tier) ──────────────────────────────────
async function callGemini(message, history = []) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('No Gemini API key');

  const contents = [];

  // Add history
  history.forEach(h => {
    contents.push({ role: h.role === 'assistant' ? 'model' : 'user', parts: [{ text: h.content }] });
  });

  // Add current message
  contents.push({ role: 'user', parts: [{ text: message }] });

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents,
        generationConfig: { maxOutputTokens: 512, temperature: 0.7 }
      }),
      signal: AbortSignal.timeout(15000)
    }
  );

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Gemini error: ${response.status} - ${err}`);
  }

  const data = await response.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text || 'No response from Gemini.';
}

// ── Helper: call Groq (free tier, very fast) ────────────────────────────────
async function callGroq(message, history = []) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error('No Groq API key');

  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...history.map(h => ({ role: h.role, content: h.content })),
    { role: 'user', content: message }
  ];

  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: 'llama-3.1-8b-instant',
      messages,
      max_tokens: 512,
      temperature: 0.7
    }),
    signal: AbortSignal.timeout(15000)
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Groq error: ${response.status} - ${err}`);
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content || 'No response from Groq.';
}

// ── Helper: call OpenRouter (free models) ───────────────────────────────────
async function callOpenRouter(message, history = []) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error('No OpenRouter API key');

  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...history.map(h => ({ role: h.role, content: h.content })),
    { role: 'user', content: message }
  ];

  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
      'HTTP-Referer': 'https://noisewatch.app',
      'X-Title': 'NOISEWATCH Decibel AI'
    },
    body: JSON.stringify({
      model: 'meta-llama/llama-3.1-8b-instruct:free',
      messages,
      max_tokens: 512,
      temperature: 0.7
    }),
    signal: AbortSignal.timeout(15000)
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`OpenRouter error: ${response.status} - ${err}`);
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content || 'No response from OpenRouter.';
}

// ── Main chat endpoint with fallback chain ──────────────────────────────────
router.post('/chat', async (req, res) => {
  const { message, history = [] } = req.body;

  if (!message || !message.trim()) {
    return res.status(400).json({ success: false, error: 'Message is required' });
  }

  const providers = [
    { name: 'Gemini', fn: () => callGemini(message, history) },
    { name: 'Groq',   fn: () => callGroq(message, history)   },
    { name: 'OpenRouter', fn: () => callOpenRouter(message, history) },
  ];

  let lastError = null;

  for (const provider of providers) {
    try {
      console.log(`🤖 Trying ${provider.name}...`);
      const reply = await provider.fn();
      console.log(`✅ ${provider.name} responded`);
      return res.json({ success: true, reply, provider: provider.name });
    } catch (err) {
      console.warn(`⚠️ ${provider.name} failed: ${err.message}`);
      lastError = err;
    }
  }

  // All providers failed — return a static fallback
  console.error('❌ All AI providers failed:', lastError?.message);
  return res.json({
    success: true,
    reply: "I'm having trouble connecting right now. For noise complaints, you can record the disturbance using the Record button and submit a report. For emergencies, contact your local barangay or call 911.",
    provider: 'fallback'
  });
});

// ── Health check ─────────────────────────────────────────────────────────────
router.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    providers: {
      gemini: !!process.env.GEMINI_API_KEY,
      groq: !!process.env.GROQ_API_KEY,
      openrouter: !!process.env.OPENROUTER_API_KEY,
    }
  });
});

module.exports = router;
