// src/dev/memoryTests.js
// Quick local tests so you don't have to spam 20 messages and squint.
// These are deterministic and don't hit the network.

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as aiMemoryStore from '../lib/aiMemoryStore';
import { loadChatState, appendThreadMessage, clearChatState } from '../lib/chatStorage';
import { rankSnippets } from '../lib/retrieval';

export async function runMemoryTests() {
  const results = [];

  // Some builds may have partial patches or Metro cache an older module.
  // Be defensive so the test button never hard-crashes the app.
  const clearAI =
    aiMemoryStore.clearAIMemory ||
    aiMemoryStore.clearAiMemory ||
    aiMemoryStore.clearAIProfileMemory;

  const loadProfile = aiMemoryStore.loadProfileMemory;
  const addNote = aiMemoryStore.addProfileNote;
  const keys = aiMemoryStore.__keys;

  // Test 1: profile default loads
  try {
    if (typeof clearAI === 'function') {
      await clearAI();
    } else if (keys) {
      await AsyncStorage.multiRemove([keys.PROFILE_KEY, keys.THREAD_SUMMARIES_KEY, keys.SAVES_KEY].filter(Boolean));
    }
  } catch {}

  const p1 = await loadProfile();
  results.push({
    test: 'Profile loads default',
    ok: p1 && p1.version === 1 && Array.isArray(p1.projects),
  });

  // Test 2: saving a note
  await addNote('Test note: working on app', { source: 'test' });
  const p2 = await loadProfile();
  results.push({
    test: 'Profile saves note',
    ok: Array.isArray(p2.notes) && p2.notes[0]?.text?.includes('Test note'),
  });

  // Test 3: chat archive append + retrieval rank
  await clearChatState();
  await appendThreadMessage('main', { role: 'user', content: 'I need to work on job hunting and CV.' });
  await appendThreadMessage('main', { role: 'assistant', content: 'Got it. Add tasks under Job Hunting.' });
  const st = await loadChatState();
  const msgs = st.threads?.main?.messages || [];
  const ranked = rankSnippets('job hunting CV', msgs.map((m) => ({ source: 'chat', text: m.content })), 3);
  results.push({
    test: 'Retrieval finds relevant snippet',
    ok: ranked.length > 0 && /job|hunting|cv/i.test(ranked[0].text),
  });

  return results;
}
