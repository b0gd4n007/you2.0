// intentRouter.js
// Super simple, rule-based classifier for turning a natural sentence
// into log entries (food / gym / sleep / walk / mood) plus a cleaned
// text that can go to the main chat AI.
//
// This is deliberately dumb-but-predictable. Later a cheaper LLM model
// can replace / augment this, but the shape should stay similar.

import { appendLog as appendStoredLog } from '../lib/logsStorage';

/**
 * Inspect a free-form user string and decide which parts should become
 * structured logs.  Returns both the logs to store and a cleanedText for AI.
 */
export function classifyForLogs(rawText) {
  if (!rawText || !rawText.trim()) {
    return { cleanedText: '', logs: [] };
  }

  const text = rawText.trim();

  // First, split on fairly hard boundaries. This keeps the classifier simple.
  const segments = text
    .split(/(?<=[.!?])\s+|\band also\b|\balso\b/gi)
    .map((s) => s.trim())
    .filter(Boolean);

  const logs = [];
  const leftover = [];

  for (const seg of segments) {
    const lower = seg.toLowerCase();

    // Food log heuristics
    if (
      /(i\s+ate|i\s+had|for\s+(breakfast|lunch|dinner)|meal)/.test(lower)
    ) {
      logs.push({ category: 'food', text: seg });
      continue;
    }

    // Gym / training
    if (
      /(gym|training|workout|crossfit|boxing|sparring|run|jog)/.test(lower)
    ) {
      logs.push({ category: 'gym', text: seg });
      continue;
    }

    // Sleep
    if (/(slept|sleep|woke up|went to bed|insomnia)/.test(lower)) {
      logs.push({ category: 'sleep', text: seg });
      continue;
    }

    // Walk
    if (/(walk|steps|stroll|went outside)/.test(lower)) {
      logs.push({ category: 'walk', text: seg });
      continue;
    }

    // Mood
    if (
      /(happy|sad|angry|anxious|anxiety|calm|excited|frustrated|depressed|low mood)/.test(
        lower
      )
    ) {
      logs.push({ category: 'mood', text: seg });
      continue;
    }

    // If we didn't classify it, keep it for the main AI.
    leftover.push(seg);
  }

  return {
    cleanedText: leftover.join('. ').trim(),
    logs,
  };
}

/**
 * High-level helper used by the AI router:
 *  - Runs classifyForLogs(rawText)
 *  - Persists the logs via AsyncStorage
 *  - Returns cleanedText so the main AI sees only what's left.
 */
export async function processUserTextForLogs(rawText) {
  const { cleanedText, logs } = classifyForLogs(rawText);

  if (logs.length > 0) {
    try {
      for (const entry of logs) {
        await appendStoredLog(entry.category, entry.text);
      }
    } catch (err) {
      console.log('[intentRouter] failed to append logs', err?.message || err);
    }
  }

  return {
    cleanedText,
    createdLogs: logs,
  };
}
