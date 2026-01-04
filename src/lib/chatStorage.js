// src/lib/chatStorage.js
import AsyncStorage from '@react-native-async-storage/async-storage';

const CHAT_KEY = 'you2.chat.v1';

function defaultChatState() {
  return {
    version: 1,
    activeThreadId: 'main',
    threads: {
      main: { messages: [], updatedAt: null },
    },
  };
}

export async function loadChatState() {
  try {
    const raw = await AsyncStorage.getItem(CHAT_KEY);
    if (!raw) return defaultChatState();
    const parsed = JSON.parse(raw);
    const base = defaultChatState();
    return {
      ...base,
      ...(parsed || {}),
      threads: { ...(base.threads || {}), ...((parsed || {}).threads || {}) },
    };
  } catch {
    return defaultChatState();
  }
}

export async function saveChatState(state) {
  const base = defaultChatState();
  const next = {
    ...base,
    ...(state || {}),
    threads: { ...(base.threads || {}), ...((state || {}).threads || {}) },
  };
  await AsyncStorage.setItem(CHAT_KEY, JSON.stringify(next));
  return next;
}

export async function getThreadMessages(threadId) {
  const st = await loadChatState();
  const id = String(threadId || '').trim() || 'main';
  const t = st.threads?.[id];
  return Array.isArray(t?.messages) ? t.messages : [];
}

export async function appendThreadMessage(threadId, msg) {
  const id = String(threadId || '').trim() || 'main';
  const st = await loadChatState();
  const existing = st.threads?.[id]?.messages;
  const messages = Array.isArray(existing) ? existing : [];
  const m = {
    role: msg?.role === 'assistant' ? 'assistant' : 'user',
    content: String(msg?.content ?? msg?.text ?? '').trim(),
    ts: msg?.ts ?? Date.now(),
  };
  const nextMsgs = [...messages, m].slice(-400); // archive cap
  const next = {
    ...st,
    threads: {
      ...(st.threads || {}),
      [id]: { messages: nextMsgs, updatedAt: Date.now() },
    },
    activeThreadId: id,
  };
  await saveChatState(next);
  return next;
}

export async function clearChatState() {
  await AsyncStorage.removeItem(CHAT_KEY);
}

export const __keys = { CHAT_KEY };
