// logsStorage.js
// Lightweight helper for reading/writing logs from non-React code (AI layer, dev tools).
// This mirrors the structure used in src/hooks/useLogs.js so both stay in sync.

import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'you2_logs';

// Keep in sync with DEFAULT_LOGS in useLogs.js
const DEFAULT_LOGS = {
  food: [],
  supplements: [],
  gym: [],
  sleep: [],
  walk: [],
  mood: [],
  dreams: [],
  events: [],
  insights: [],
};

export async function loadLogs() {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    if (!stored) return { ...DEFAULT_LOGS };
    const parsed = JSON.parse(stored);
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_LOGS };
    }
    return { ...DEFAULT_LOGS, ...parsed };
  } catch (err) {
    console.log('[logsStorage] loadLogs failed', err?.message || err);
    return { ...DEFAULT_LOGS };
  }
}

export async function saveLogs(nextLogs) {
  try {
    const merged = { ...DEFAULT_LOGS, ...(nextLogs || {}) };
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    return merged;
  } catch (err) {
    console.log('[logsStorage] saveLogs failed', err?.message || err);
    throw err;
  }
}

/**
 * Append a single log entry to a given category.
 * Returns the updated logs object.
 */
export async function appendLog(category, text) {
  const cat = category && DEFAULT_LOGS.hasOwnProperty(category) ? category : null;
  if (!cat) {
    console.log('[logsStorage] unknown category, skipping:', category);
    return loadLogs();
  }

  const current = await loadLogs();
  const timestamp = new Date().toISOString();

  const entry = {
    text: String(text || '').trim(),
    timestamp,
    source: 'ai',
  };

  const next = {
    ...current,
    [cat]: [entry, ...(current[cat] || [])],
  };

  await saveLogs(next);
  return next;
}
