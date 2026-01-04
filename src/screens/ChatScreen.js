import React, { useEffect, useMemo, useState } from 'react';
import { View, TextInput, Text, StyleSheet, KeyboardAvoidingView, Platform, ScrollView, TouchableOpacity } from 'react-native';
import MicButton from '../components/MicButton';
import { useSpeech } from '../services/speech';
import { chatAndMaybeAct } from '../services/aiRouter';
import { appendThreadMessage, getThreadMessages, loadChatState, saveChatState } from '../lib/chatStorage';
import { getThreadSummary } from '../lib/aiMemoryStore';
import { updateThreadSummary } from '../services/memoryMagic';

/**
 * ChatScreen provides an interface to converse with the AI.
 * It persists chat messages locally and maintains a lightweight thread summary.
 */
export default function ChatScreen() {
  const [input, setInput] = useState('');
  const [log, setLog] = useState([]); // [{role, text}]
  const [threadId, setThreadId] = useState('main');
  const [summaryMeta, setSummaryMeta] = useState({ summary: '', updatedAt: null });

  const { recording, text, start, stop } = useSpeech();

  useEffect(() => {
    (async () => {
      const st = await loadChatState();
      const id = st.activeThreadId || 'main';
      setThreadId(id);
      const msgs = await getThreadMessages(id);
      setLog(msgs.map((m) => ({ role: m.role, text: m.content })));
      const sm = await getThreadSummary(id);
      setSummaryMeta(sm);
    })();
  }, []);

  const historyForAI = useMemo(() => {
    // Convert to chatMagic format: [{role, content}]
    return (log || [])
      .slice(-30)
      .map((m) => ({ role: m.role, content: String(m.text || '') }));
  }, [log]);

  const maybeUpdateSummary = async (nextMessages) => {
    const count = nextMessages.length;
    if (count > 0 && count % 8 === 0) {
      const messages = nextMessages.map((m) => ({
        role: m.role,
        content: m.text,
      }));
      await updateThreadSummary({ threadId, messages });
      const sm = await getThreadSummary(threadId);
      setSummaryMeta(sm);
    }
  };

  const send = async (txt) => {
    const message = (txt ?? input).trim();
    if (!message) return;

    setInput('');

    // user message
    setLog((prev) => [...prev, { role: 'user', text: message }]);
    await appendThreadMessage(threadId, { role: 'user', content: message });

    const { reply, actions } = await chatAndMaybeAct(message, historyForAI, { threadId });

    const suffix = actions?.length ? `\n\nDone: ${actions.join(', ')}` : '';
    const finalReply = String(reply || '') + suffix;

    setLog((prev) => {
      const next = [...prev, { role: 'assistant', text: finalReply }];
      // fire and forget summary update (still awaited but after setLog)
      maybeUpdateSummary(next);
      return next;
    });

    await appendThreadMessage(threadId, { role: 'assistant', content: finalReply });

    // persist active thread marker
    const st = await loadChatState();
    await saveChatState({ ...st, activeThreadId: threadId });
  };

  // When speech recognition stops, send the captured text automatically.
  useEffect(() => {
    if (text) {
      send(text);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Chat</Text>
        {!!summaryMeta?.summary && (
          <TouchableOpacity style={styles.summaryPill}>
            <Text style={styles.summaryPillText}>
              Summary {summaryMeta?.updatedAt ? '• updated' : ''}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView style={styles.chat} contentContainerStyle={{ padding: 14 }}>
        {log.map((m, idx) => (
          <View
            key={idx}
            style={[
              styles.bubble,
              m.role === 'user' ? styles.bubbleUser : styles.bubbleAI,
            ]}
          >
            <Text style={styles.bubbleText}>{m.text}</Text>
          </View>
        ))}
      </ScrollView>

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.composer}>
          <MicButton recording={recording} onStart={start} onStop={stop} />
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Type…"
            placeholderTextColor="#6B7A90"
            style={styles.input}
            onSubmitEditing={() => send()}
            returnKeyType="send"
          />
          <TouchableOpacity style={styles.sendBtn} onPress={() => send()}>
            <Text style={styles.sendText}>Send</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    backgroundColor: '#0B1220',
  },
  header: {
    paddingTop: 12,
    paddingBottom: 10,
    paddingHorizontal: 14,
    borderBottomColor: '#1E2A3A',
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    color: '#EAF2FF',
    fontSize: 18,
    fontWeight: '700',
  },
  summaryPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#1E2A3A',
    backgroundColor: '#121826',
  },
  summaryPillText: {
    color: '#AFC3E8',
    fontSize: 12,
  },
  chat: {
    flex: 1,
  },
  bubble: {
    maxWidth: '88%',
    marginBottom: 10,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  bubbleUser: {
    alignSelf: 'flex-end',
    backgroundColor: '#0F172A',
    borderColor: '#23304A',
  },
  bubbleAI: {
    alignSelf: 'flex-start',
    backgroundColor: '#0C2236',
    borderColor: '#1E2A3A',
  },
  bubbleText: {
    color: '#EAF2FF',
  },
  composer: {
    flexDirection: 'row',
    gap: 8,
    padding: 12,
    borderTopColor: '#1E2A3A',
    borderTopWidth: 1,
    alignItems: 'center',
  },
  input: {
    flex: 1,
    backgroundColor: '#121826',
    borderColor: '#1E2A3A',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    color: '#EAF2FF',
  },
  sendBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: '#1E2A3A',
  },
  sendText: {
    color: '#EAF2FF',
    fontWeight: '700',
  },
});
