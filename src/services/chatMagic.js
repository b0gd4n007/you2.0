// src/services/chatMagic.js
import { loadProfileMemory, addProfileNote, getThreadSummary } from '../lib/aiMemoryStore';
import { getThreadMessages, loadChatState } from '../lib/chatStorage';
import { rankSnippets } from '../lib/retrieval';
import { loadNotes } from '../lib/notes';
import { loadLogs } from '../lib/logsStorage';
import { OPENAI_API_KEY, OPENAI_API_URL, OPENAI_DEFAULT_MODEL } from './AImagic';

const API_URL = OPENAI_API_URL;
const MODEL = OPENAI_DEFAULT_MODEL || 'gpt-4o-mini';
const API_KEY = OPENAI_API_KEY;

function safeLower(s) {
  return String(s || '').toLowerCase();
}

function normalizeTitle(s) {
  return safeLower(s).replace(/\s+/g, ' ').trim();
}

function formatThreadTree(node, depth = 0) {
  const pad = '  '.repeat(depth);
  const out = [];
  const title = String(node?.text ?? node?.title ?? '').trim();
  if (title) out.push(`${pad}- ${title}`);

  const steps = Array.isArray(node?.steps) ? node.steps : [];
  for (const st of steps.slice(0, 80)) {
    out.push(formatThreadTree(st, depth + 1));
  }
  return out.filter(Boolean).join('\n');
}

function pickRelevantTaskThread(threads, userText) {
  // Accept either array-of-threads or the app's {baseline, execution, creative} structure.
  const t = Array.isArray(threads)
    ? threads
    : ['execution', 'baseline', 'creative']
        .flatMap((lvl) => (Array.isArray(threads?.[lvl]) ? threads[lvl] : []));
  const q = normalizeTitle(userText);
  let best = null;
  let bestLen = 0;

  for (const th of t) {
    const title = String(th?.text ?? th?.title ?? '').trim();
    if (!title) continue;
    const key = normalizeTitle(title);
    if (!key) continue;

    // exact or substring match
    if (q === key || q.includes(key)) {
      if (key.length > bestLen) {
        best = th;
        bestLen = key.length;
      }
      continue;
    }

    // also match if user mentions a major word from the title (cheap heuristic)
    const words = key.split(' ').filter(Boolean);
    if (words.length >= 2) {
      const hit = words.filter((w) => w.length >= 4 && q.includes(w)).length;
      if (hit >= Math.min(2, words.length)) {
        if (key.length > bestLen) {
          best = th;
          bestLen = key.length;
        }
      }
    }
  }

  return best;
}

function shouldSaveToMemory(userText) {
  const txt = String(userText || '').trim();
  const lower = txt.toLowerCase();

  if (lower.startsWith('remember ')) return true;

  // "save ..." only counts as memory if it explicitly mentions memory/fact/profile
  if (lower.startsWith('save ')) {
    return (
      lower.includes('memory') ||
      lower.includes('fact') ||
      lower.includes('profile') ||
      lower.startsWith('save the fact') ||
      lower.startsWith('save to memory')
    );
  }

  if (lower.startsWith('store ') && lower.includes('memory')) return true;
  if (lower.startsWith('add to memory')) return true;

  return false;
}

function extractMemoryPayload(userText) {
  const txt = String(userText || '').trim();

  // remove leading directive phrases
  const cleaned = txt
    .replace(/^remember\b[:\s-]*/i, '')
    .replace(/^save to memory\b[:\s-]*/i, '')
    .replace(/^add to memory\b[:\s-]*/i, '')
    .replace(/^store (this|that|it)?\s*in memory\b[:\s-]*/i, '')
    .replace(/^save the fact that\b[:\s-]*/i, '')
    .replace(/^save\b[:\s-]*/i, '');

  return cleaned.trim() || txt;
}

function flattenLogs(logsObj) {
  const out = [];
  const obj = logsObj && typeof logsObj === 'object' ? logsObj : {};
  for (const [cat, arr] of Object.entries(obj)) {
    if (!Array.isArray(arr)) continue;
    for (const e of arr.slice(0, 50)) {
      const text = String(e?.text || '').trim();
      if (!text) continue;
      out.push({ source: `log:${cat}`, text, ts: e?.timestamp || null });
    }
  }
  return out;
}

export async function chatMagic({ threads, history, userText, threadId = 'main' }) {
  const user = String(userText || '').trim();
  const id = String(threadId || 'main');

  // --- Explicit memory saves (local, deterministic) --------------------------
  if (shouldSaveToMemory(user)) {
    const payload = extractMemoryPayload(user);
    await addProfileNote(payload, { source: 'chat', threadId: id });
    return {
      reply: `Saved to memory: "${payload}"`,
      task_instructions: [],
    };
  }

  // --- Load durable memory + summaries --------------------------------------
  const profile = await loadProfileMemory();
  const { summary, updatedAt } = await getThreadSummary(id);

  // --- Retrieve relevant snippets -------------------------------------------
  // Pull from current thread AND older threads (so it can "remember yesterday").
  let archive = [];
  let allThreadsArchive = [];
  try {
    archive = await getThreadMessages(id);
  } catch {
    archive = [];
  }
  try {
    const st = await loadChatState();
    const entries = Object.entries(st?.threads || {});
    for (const [tid, obj] of entries) {
      const msgs = Array.isArray(obj?.messages) ? obj.messages : [];
      for (const m of msgs.slice(-120)) {
        const text = String(m?.content || '').trim();
        if (!text) continue;
        allThreadsArchive.push({ source: `chat:${tid}`, text, ts: m?.ts ?? null });
      }
    }
  } catch {
    allThreadsArchive = [];
  }

  // include current in-memory history if provided (can be more recent than storage)
  const hist = Array.isArray(history)
    ? history.map((m) => ({
        role: m?.role === 'assistant' ? 'assistant' : 'user',
        content: String(m?.content ?? m?.text ?? '').trim(),
        ts: m?.ts ?? null,
        source: 'history',
      }))
    : [];

  const archiveItems = (Array.isArray(archive) ? archive : [])
    .map((m) => ({
      source: `chat:${id}`,
      text: String(m?.content || '').trim(),
      ts: m?.ts ?? null,
    }))
    .filter((x) => x.text);

  const allArchiveItems = [...archiveItems, ...allThreadsArchive]
    .filter((x) => x.text)
    .slice(-800);

  const notesList = await loadNotes().catch(() => []);
  const noteItems = (Array.isArray(notesList) ? notesList : [])
    .slice(0, 80)
    .map((n) => ({
      source: 'note',
      text: `${String(n?.title || '').trim()}\n${String(n?.body || '').trim()}`.trim(),
    }))
    .filter((x) => x.text);

  const logsObj = await loadLogs().catch(() => ({}));
  const logItems = flattenLogs(logsObj);

  const retrieved = rankSnippets(user, [...allArchiveItems, ...noteItems, ...logItems], 6);

  // --- Task-tree context -----------------------------------------------------
  const matchedThread = pickRelevantTaskThread(threads, user);
  const matchedTreeText = matchedThread ? formatThreadTree(matchedThread) : '';

  const topTitles = (Array.isArray(threads)
    ? threads.map((t) => String(t?.text ?? t?.title ?? '').trim()).filter(Boolean)
    : ['execution', 'baseline', 'creative'].flatMap((lvl) =>
        (Array.isArray(threads?.[lvl]) ? threads[lvl] : [])
          .map((t) => String(t?.text ?? t?.title ?? '').trim())
          .filter(Boolean)
      )
  ).slice(0, 18);

  // If no key, return a decent local reply (so app is usable offline)
  if (!API_KEY || API_KEY === 'YOUR_OPENAI_KEY_HERE') {
    const label = String(matchedThread?.text ?? matchedThread?.title ?? '').trim();
    const hint = matchedThread
      ? `I can't call the model right now, but here's what I see under "${label}":\n${matchedTreeText}`
      : `I can't call the model right now. If you reference a thread by name, I can at least show its next steps.`;
    return { reply: hint, task_instructions: [] };
  }

  // --- Build prompt ----------------------------------------------------------
  const systemPrompt = `You are a sharp, grounded assistant helping someone manage their life in a task-based app.
Output JSON only with this exact shape:
{
  "reply": string,
  "task_instructions": [
    { "action": "add"|"delete"|"edit"|"complete", "type": "thread"|"step"|"substep", "title": string, "old_title": string|null, "parent_title": string|null, "targetDate": null }
  ]
}

Rules:
- Be concise, normal, not corporate.
- Use the provided context: profile memory, thread summary, retrieved snippets, and task tree.
- Only emit task_instructions when user clearly asked for task changes. Otherwise return [].
- If the user asks for a "plan" and to save it into the task tree, you MUST propose concrete tasks
  (usually 1 thread + 5-12 steps/substeps) and output them as task_instructions.
- Don't hallucinate. If context is missing, say so.`;

  const contextBlock = `PROFILE MEMORY (durable):
- projects: ${(profile.projects || []).join(', ')}
- constraints: ${(profile.constraints || []).join(', ')}
- recurring_context: ${(profile.recurring_context || []).join(', ')}
- notes (recent): ${(profile.notes || []).slice(0, 5).map((n) => n.text).join(' | ')}

THREAD SUMMARY (${id}) ${updatedAt ? `(updated ${new Date(updatedAt).toLocaleString()})` : ''}:
${summary || '(none yet)'}

TOP TASK THREADS:
${topTitles.join(' | ')}

${matchedThread ? `FOCUSED THREAD CONTEXT ("${String(matchedThread?.text ?? matchedThread?.title ?? '').trim()}"):
${matchedTreeText}` : ''}

RETRIEVED SNIPPETS (may be relevant):
${retrieved.map((r, i) => `${i + 1}) [${r.source}] ${r.text}`).join('\n') || '(none)'}`;

  // We only send the last 20 messages to the model, but retrieval handled above.
  const recent = hist
    .filter((m) => m.content)
    .slice(-20)
    .map((m) => ({ role: m.role, content: m.content }));

  const messages = [
    { role: 'system', content: systemPrompt },
    { role: 'system', content: contextBlock },
    ...recent,
    { role: 'user', content: user },
  ];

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
        messages,
      }),
    });

    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content || '';
    const parsed = JSON.parse(content);

    const reply = String(parsed?.reply || '').trim() || 'Okay.';
    const raw = Array.isArray(parsed?.task_instructions) ? parsed.task_instructions : [];

    const task_instructions = raw
      .filter((x) => x && typeof x === 'object')
      .map((ins) => {
        const action =
          ins.action === 'delete' || ins.action === 'edit' || ins.action === 'complete'
            ? ins.action
            : 'add';
        const type = ins.type === 'step' || ins.type === 'substep' ? ins.type : 'thread';
        const title = typeof ins.title === 'string' ? ins.title.trim() : '';
        const old_title =
          typeof ins.old_title === 'string' && ins.old_title.trim() ? ins.old_title.trim() : null;
        const parent_title =
          typeof ins.parent_title === 'string' && ins.parent_title.trim()
            ? ins.parent_title.trim()
            : null;

        return { action, type, title, old_title, parent_title, targetDate: null };
      })
      .filter((x) => x.title || x.old_title);

    return { reply, task_instructions };
  } catch (err) {
    console.log('[chatMagic] network/error', err);
    return { reply: 'Network error. Try again.', task_instructions: [] };
  }
}
