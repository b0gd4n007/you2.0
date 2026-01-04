// src/services/chatReply.js
// Lightweight "real" chat replies (separate from task edits).
// Uses the same OpenAI config as AImagic, plus local profile memory.

import { OPENAI_API_KEY, OPENAI_API_URL } from './AImagic';
import { loadProfileMemory, addProfileNote } from '../lib/aiMemoryStore';

const MODEL = 'gpt-4o-mini';

function norm(s) {
  return String(s || '').toLowerCase();
}

export function shouldSaveToMemory(text) {
  const t = norm(text);

  // Humans love saying "save" when they mean "save this into my tasks".
  // Memory saves must be explicit (memory/profile/fact), otherwise we risk
  // swallowing perfectly normal task requests.
  const mentionsTasks =
    t.includes('task tree') ||
    t.includes('tasktree') ||
    t.includes('tasks') ||
    t.includes('thread') ||
    t.includes('subtask') ||
    t.includes('step');

  if (t.startsWith('remember ')) return true;
  if (t.startsWith('add to memory')) return true;
  if (t.startsWith('store ') && t.includes('memory')) return true;
  if (t.startsWith('save to memory')) return true;
  if (t.startsWith('save the fact')) return true;

  // "save ..." counts only if it explicitly references memory/profile/facts.
  if (t.startsWith('save ')) {
    const explicit =
      t.includes('memory') ||
      t.includes('profile') ||
      t.includes('fact');
    return explicit && !mentionsTasks;
  }

  return false;
}

function extractMemoryPayload(text) {
  let t = String(text || '').trim();
  // Simple strip of leading commands
  t = t.replace(/^\s*(remember|save|store)\s+(this\s+)?/i, '');
  t = t.replace(/^\s*(the\s+fact\s+that)\s+/i, '');
  t = t.replace(/^\s*to\s+memory\s*[:\-]?\s*/i, '');
  return t.trim();
}

function buildTasksContext(threads, userText) {
  const state = threads && typeof threads === 'object' ? threads : { baseline: [], execution: [], creative: [] };

  const allNodes = [];
  for (const lvl of ['execution', 'baseline', 'creative']) {
    const arr = Array.isArray(state[lvl]) ? state[lvl] : [];
    arr.forEach((n, i) => {
      allNodes.push({ level: lvl, path: [i], node: n });
      const stack = [{ level: lvl, path: [i], node: n }];
      while (stack.length) {
        const cur = stack.pop();
        const kids = Array.isArray(cur.node?.steps) ? cur.node.steps : [];
        for (let k = 0; k < kids.length; k++) {
          const child = kids[k];
          const p = cur.path.concat(k);
          allNodes.push({ level: lvl, path: p, node: child });
          stack.push({ level: lvl, path: p, node: child });
        }
      }
    });
  }

  const query = norm(userText)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3)
    .slice(0, 12);

  const scored = allNodes
    .map((x) => {
      const txt = norm(x.node?.text);
      let score = 0;
      for (const w of query) {
        if (txt.includes(w)) score += 2;
      }
      // Prefer higher-level nodes a bit
      if (x.path.length === 1) score += 1;
      return { ...x, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);

  const topThreads = [];
  for (const lvl of ['execution', 'baseline', 'creative']) {
    const arr = Array.isArray(state[lvl]) ? state[lvl] : [];
    for (let i = 0; i < Math.min(arr.length, 6); i++) {
      const th = arr[i];
      const steps = Array.isArray(th?.steps) ? th.steps.slice(0, 4) : [];
      const stepText = steps.map((s) => `- ${s?.text}`).filter(Boolean).join('\n');
      topThreads.push(`[${lvl}] ${th?.text}${stepText ? `\n${stepText}` : ''}`);
    }
  }

  const relevant = scored
    .map((x) => {
      const p = x.path.join('>');
      return `(${x.level} ${p}) ${x.node?.text}`;
    })
    .join('\n');

  return {
    overview: topThreads.slice(0, 12).join('\n\n'),
    relevant: relevant || 'None',
  };
}

export async function getChatReply({ threadId = 'main', history = [], threads, userText }) {
  const text = String(userText || '').trim();
  if (!text) return '…';

  // Explicit save/remember: store without calling the model.
  if (shouldSaveToMemory(text)) {
    const payload = extractMemoryPayload(text);
    if (payload) {
      await addProfileNote(payload, { threadId });
      return `Saved to AI memory: ${payload}`;
    }
    return 'Tell me what you want saved.';
  }

  // If key missing, fallback to a deterministic reply.
  if (!OPENAI_API_KEY || OPENAI_API_KEY === 'YOUR_OPENAI_KEY_HERE') {
    return 'No API key set, so I can only do task edits right now.';
  }

  const profile = await loadProfileMemory();
  const notes = Array.isArray(profile?.notes) ? profile.notes.slice(-12) : [];

  const { overview, relevant } = buildTasksContext(threads, text);

  const recent = (history || [])
    .slice(-20)
    .map((m) => {
      const role = m?.role === 'assistant' ? 'assistant' : 'user';
      const content = String(m?.text || m?.content || '').trim();
      return { role, content };
    })
    .filter((m) => m.content);

  const system = `You are the assistant inside a personal productivity app.
Tone: sharp, practical, slightly cynical, but helpful.
Rules:
- Answer the user's question.
- Use the provided task context and saved profile memory when relevant.
- Be specific. If the user asks "what first", pick one thing and justify briefly.
- Do NOT ask for the exact task titles unless you truly need it.
- Output JSON only: {"reply":"..."}`;

  const user = `Saved profile memory notes (may be empty):
${notes.map((n) => `- ${n.text}`).join('\n') || 'None'}

Task tree overview:
${overview || 'No tasks yet.'}

Most relevant task snippets:
${relevant}

User message:
${text}`;

  try {
    const res = await fetch(OPENAI_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: MODEL,
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: system }, ...recent, { role: 'user', content: user }],
      }),
    });

    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content || '';
    const parsed = JSON.parse(content);
    const reply = String(parsed?.reply || '').trim();
    return reply || 'Okay.';
  } catch (e) {
    console.log('[chatReply] error', e);
    return 'Chat error. Try again.';
  }
}
