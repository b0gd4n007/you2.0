// src/services/memoryMagic.js
import { getThreadSummary, saveThreadSummary } from '../lib/aiMemoryStore';
import { OPENAI_API_KEY, OPENAI_API_URL, OPENAI_DEFAULT_MODEL } from './AImagic';

const API_URL = OPENAI_API_URL;
// Summaries can be a bit higher quality without being expensive.
const MODEL = OPENAI_DEFAULT_MODEL || 'gpt-4o-mini';
const API_KEY = OPENAI_API_KEY;

function fallbackSummary(messages) {
  const last = (messages || []).slice(-20);
  const bullets = [];
  for (const m of last) {
    if (m?.role === 'user') {
      const t = String(m.content || '').trim();
      if (t) bullets.push(t.length > 90 ? t.slice(0, 90) + '…' : t);
    }
    if (bullets.length >= 6) break;
  }
  if (!bullets.length) return '';
  return bullets.map((b) => `- ${b}`).join('\n');
}

export async function updateThreadSummary({ threadId = 'main', messages = [] }) {
  const id = String(threadId || 'main');
  const existing = await getThreadSummary(id);

  // If no key, just do local summary so UI isn't blank.
  if (!API_KEY || API_KEY === 'YOUR_OPENAI_KEY_HERE') {
    const s = fallbackSummary(messages);
    if (s) await saveThreadSummary(id, s);
    return { summary: s, updatedAt: Date.now(), usedModel: false };
  }

  const last = (messages || []).slice(-30);
  const convo = last.map((m) => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: String(m.content || '').trim(),
  }));

  const system = `You update a running thread summary for a personal productivity chat.
Rules:
- Output JSON only: {"summary":"..."}
- Keep it short: 6-12 bullets max.
- Keep durable decisions, goals, constraints, and current work. Drop fluff.
- If user asked to "remember" something, mention it as a durable fact.`;

  const user = `Existing summary (may be empty):
${existing.summary || ''}

New messages:
${convo.map((m) => `${m.role.toUpperCase()}: ${m.content}`).join('\n')}

Update the summary now.`;

  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${API_KEY}`,
      },
      body: JSON.stringify({
        model: MODEL,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
    });

    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content || '';
    const parsed = JSON.parse(content);
    const summary = String(parsed?.summary || '').trim() || fallbackSummary(messages);

    await saveThreadSummary(id, summary);
    return { summary, updatedAt: Date.now(), usedModel: true };
  } catch (e) {
    const s = fallbackSummary(messages);
    if (s) await saveThreadSummary(id, s);
    return { summary: s, updatedAt: Date.now(), usedModel: false };
  }
}
