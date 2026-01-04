// src/lib/aiMemoryStore.js
import AsyncStorage from '@react-native-async-storage/async-storage';

const PROFILE_KEY = 'you2.ai.profile.v1';
const THREAD_SUMMARIES_KEY = 'you2.ai.threadSummaries.v1';
const SAVES_KEY = 'you2.ai.saves.v1';

// NOTE:
// We intentionally export multiple "clear" function names for backwards
// compatibility. If you applied patches in pieces (or Metro cached an older
// module), some files might still call the old name.

export function defaultProfileMemory() {
  return {
    version: 1,
    updatedAt: null,
    preferences: {},
    projects: [],
    constraints: [],
    recurring_context: [],
    notes: [],
  };
}

export async function loadProfileMemory() {
  try {
    const raw = await AsyncStorage.getItem(PROFILE_KEY);
    if (!raw) return defaultProfileMemory();
    const parsed = JSON.parse(raw);
    return { ...defaultProfileMemory(), ...(parsed || {}) };
  } catch {
    return defaultProfileMemory();
  }
}

export async function saveProfileMemory(profile) {
  const next = { ...defaultProfileMemory(), ...(profile || {}) };
  next.updatedAt = Date.now();
  await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(next));
  return next;
}

export async function addProfileNote(text, meta = {}) {
  const t = String(text || '').trim();
  if (!t) return await loadProfileMemory();

  const profile = await loadProfileMemory();
  const entry = {
    id: `${Date.now()}_${Math.random().toString(16).slice(2)}`,
    text: t,
    createdAt: Date.now(),
    meta: meta && typeof meta === 'object' ? meta : {},
  };

  const next = {
    ...profile,
    notes: [entry, ...(Array.isArray(profile.notes) ? profile.notes : [])].slice(0, 200),
  };

  await saveProfileMemory(next);
  await appendMemorySave({
    kind: 'profile_note',
    text: t,
    meta: entry.meta,
    at: entry.createdAt,
  });

  return next;
}

export async function loadThreadSummaries() {
  try {
    const raw = await AsyncStorage.getItem(THREAD_SUMMARIES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export async function getThreadSummary(threadId) {
  const all = await loadThreadSummaries();
  const obj = all?.[threadId];
  if (!obj || typeof obj !== 'object') return { summary: '', updatedAt: null };
  return { summary: String(obj.summary || ''), updatedAt: obj.updatedAt || null };
}

export async function saveThreadSummary(threadId, summary) {
  const id = String(threadId || '').trim() || 'main';
  const all = await loadThreadSummaries();
  const nextAll = {
    ...(all || {}),
    [id]: { summary: String(summary || '').trim(), updatedAt: Date.now() },
  };
  await AsyncStorage.setItem(THREAD_SUMMARIES_KEY, JSON.stringify(nextAll));
  await appendMemorySave({
    kind: 'thread_summary',
    threadId: id,
    text: String(summary || '').trim(),
    at: Date.now(),
  });
  return nextAll[id];
}

export async function loadMemorySaves() {
  try {
    const raw = await AsyncStorage.getItem(SAVES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function appendMemorySave(entry) {
  try {
    const list = await loadMemorySaves();
    const e = {
      id: `${Date.now()}_${Math.random().toString(16).slice(2)}`,
      at: Date.now(),
      ...(entry && typeof entry === 'object' ? entry : { text: String(entry || '') }),
    };
    const next = [e, ...list].slice(0, 200);
    await AsyncStorage.setItem(SAVES_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}

export async function clearAIMemory() {
  await AsyncStorage.multiRemove([PROFILE_KEY, THREAD_SUMMARIES_KEY, SAVES_KEY]);
}

// Backwards compatible aliases
export const clearAiMemory = clearAIMemory;
export const clearAIProfileMemory = clearAIMemory;

export const __keys = { PROFILE_KEY, THREAD_SUMMARIES_KEY, SAVES_KEY };
