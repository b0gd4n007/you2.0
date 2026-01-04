import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  ScrollView,
  TextInput,
  StyleSheet,
} from 'react-native';
import {
  loadProfileMemory,
  saveProfileMemory,
  loadMemorySaves,
  loadThreadSummaries,
} from '../lib/aiMemoryStore';

function linesToList(s) {
  return String(s || '')
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 100);
}

function listToLines(arr) {
  return (Array.isArray(arr) ? arr : []).join('\n');
}

export default function AIMemoryDebugModal({ visible, onClose, activeThreadId = 'main' }) {
  const [tab, setTab] = useState('profile'); // profile | threads | saves
  const [profile, setProfile] = useState(null);
  const [saves, setSaves] = useState([]);
  const [threadSummaries, setThreadSummaries] = useState({});
  const [draft, setDraft] = useState({
    projects: '',
    constraints: '',
    recurring_context: '',
    notes: '',
    preferences: '',
  });

  const updatedLabel = useMemo(() => {
    if (!profile?.updatedAt) return 'Never';
    try {
      return new Date(profile.updatedAt).toLocaleString();
    } catch {
      return 'Unknown';
    }
  }, [profile]);

  const refresh = async () => {
    const p = await loadProfileMemory();
    setProfile(p);
    setDraft({
      projects: listToLines(p.projects),
      constraints: listToLines(p.constraints),
      recurring_context: listToLines(p.recurring_context),
      notes: (Array.isArray(p.notes) ? p.notes : [])
        .slice(0, 30)
        .map((n) => (typeof n === 'string' ? n : n.text))
        .filter(Boolean)
        .join('\n'),
      preferences: JSON.stringify(p.preferences || {}, null, 2),
    });

    const s = await loadMemorySaves();
    setSaves(s);

    const ts = await loadThreadSummaries();
    setThreadSummaries(ts || {});
  };

  useEffect(() => {
    if (visible) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const save = async () => {
    const next = {
      ...(profile || {}),
      projects: linesToList(draft.projects),
      constraints: linesToList(draft.constraints),
      recurring_context: linesToList(draft.recurring_context),
      preferences: (() => {
        try {
          return JSON.parse(draft.preferences || '{}');
        } catch {
          return profile?.preferences || {};
        }
      })(),
      notes: linesToList(draft.notes).map((t) => ({ text: t, createdAt: Date.now(), meta: { source: 'manual' } })),
    };
    const saved = await saveProfileMemory(next);
    setProfile(saved);
    await refresh();
  };

  const renderTabButtons = () => (
    <View style={styles.tabs}>
      <TouchableOpacity
        style={[styles.tabBtn, tab === 'profile' && styles.tabBtnActive]}
        onPress={() => setTab('profile')}
      >
        <Text style={[styles.tabText, tab === 'profile' && styles.tabTextActive]}>About you</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.tabBtn, tab === 'threads' && styles.tabBtnActive]}
        onPress={() => setTab('threads')}
      >
        <Text style={[styles.tabText, tab === 'threads' && styles.tabTextActive]}>Threads</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.tabBtn, tab === 'saves' && styles.tabBtnActive]}
        onPress={() => setTab('saves')}
      >
        <Text style={[styles.tabText, tab === 'saves' && styles.tabTextActive]}>Recent saves</Text>
      </TouchableOpacity>
    </View>
  );

  const renderProfile = () => (
    <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
      <Text style={styles.h1}>AI Memory (debug)</Text>
      <Text style={styles.sub}>Last updated: {updatedLabel}</Text>

      <Text style={styles.h2}>Projects</Text>
      <TextInput
        value={draft.projects}
        onChangeText={(v) => setDraft((d) => ({ ...d, projects: v }))}
        placeholder="One per line"
        placeholderTextColor="#6B7A90"
        multiline
        style={styles.input}
      />

      <Text style={styles.h2}>Constraints</Text>
      <TextInput
        value={draft.constraints}
        onChangeText={(v) => setDraft((d) => ({ ...d, constraints: v }))}
        placeholder="One per line"
        placeholderTextColor="#6B7A90"
        multiline
        style={styles.input}
      />

      <Text style={styles.h2}>Recurring context</Text>
      <TextInput
        value={draft.recurring_context}
        onChangeText={(v) => setDraft((d) => ({ ...d, recurring_context: v }))}
        placeholder="One per line"
        placeholderTextColor="#6B7A90"
        multiline
        style={styles.input}
      />

      <Text style={styles.h2}>Notes (durable facts)</Text>
      <TextInput
        value={draft.notes}
        onChangeText={(v) => setDraft((d) => ({ ...d, notes: v }))}
        placeholder="One per line"
        placeholderTextColor="#6B7A90"
        multiline
        style={[styles.input, { minHeight: 140 }]}
      />

      <Text style={styles.h2}>Preferences (JSON)</Text>
      <TextInput
        value={draft.preferences}
        onChangeText={(v) => setDraft((d) => ({ ...d, preferences: v }))}
        placeholder='{"tone":"sharp"}'
        placeholderTextColor="#6B7A90"
        multiline
        style={[styles.input, { minHeight: 120, fontFamily: 'monospace' }]}
      />

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
        <TouchableOpacity style={styles.btn} onPress={refresh}>
          <Text style={styles.btnText}>Refresh</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={save}>
          <Text style={[styles.btnText, styles.btnTextPrimary]}>Save</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );

  const renderThreads = () => {
    const entries = Object.entries(threadSummaries || {}).sort((a, b) => {
      // pin the current thread to the top so you don't have to hunt for it
      if (a[0] === activeThreadId && b[0] !== activeThreadId) return -1;
      if (b[0] === activeThreadId && a[0] !== activeThreadId) return 1;
      return (b[1]?.updatedAt || 0) - (a[1]?.updatedAt || 0);
    });
    return (
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <Text style={styles.h1}>Thread summaries</Text>
        <Text style={styles.sub}>What the AI thinks matters in each thread.</Text>
        {entries.length === 0 ? (
          <Text style={styles.empty}>No thread summaries yet.</Text>
        ) : (
          entries.map(([id, obj]) => (
            <View
              key={id}
              style={[styles.card, id === activeThreadId && { borderColor: 'rgba(45,140,255,0.55)' }]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={[styles.cardTitle, { flex: 1 }]}>{id}</Text>
                {id === activeThreadId ? (
                  <View
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: 999,
                      backgroundColor: 'rgba(45,140,255,0.25)',
                      borderWidth: 1,
                      borderColor: 'rgba(45,140,255,0.45)',
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#CFE3FF' }}>Current</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.cardMeta}>
                {obj?.updatedAt ? new Date(obj.updatedAt).toLocaleString() : 'Never'}
              </Text>
              <Text style={styles.cardBody}>{String(obj?.summary || '').trim() || '(empty)'}</Text>
            </View>
          ))
        )}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
          <TouchableOpacity style={styles.btn} onPress={refresh}>
            <Text style={styles.btnText}>Refresh</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    );
  };

  const renderSaves = () => (
    <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
      <Text style={styles.h1}>Recent saves</Text>
      <Text style={styles.sub}>Log of what got written to durable memory.</Text>
      {(saves || []).length === 0 ? (
        <Text style={styles.empty}>Nothing saved yet.</Text>
      ) : (
        (saves || []).slice(0, 40).map((s) => (
          <View key={s.id} style={styles.card}>
            <Text style={styles.cardTitle}>{s.kind || 'save'}</Text>
            <Text style={styles.cardMeta}>{s.at ? new Date(s.at).toLocaleString() : ''}</Text>
            <Text style={styles.cardBody}>{String(s.text || '').trim()}</Text>
          </View>
        ))
      )}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
        <TouchableOpacity style={styles.btn} onPress={refresh}>
          <Text style={styles.btnText}>Refresh</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.wrap}>
        <View style={styles.topBar}>
          <TouchableOpacity onPress={onClose}>
            <Text style={styles.topLink}>Close</Text>
          </TouchableOpacity>
          <Text style={styles.topTitle}>AI Memory (debug)</Text>
          <View style={{ width: 60 }} />
        </View>

        {renderTabButtons()}

        <View style={styles.body}>
          {tab === 'profile' && renderProfile()}
          {tab === 'threads' && renderThreads()}
          {tab === 'saves' && renderSaves()}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#0B1220' },
  topBar: {
    paddingTop: 14,
    paddingBottom: 10,
    paddingHorizontal: 14,
    borderBottomColor: '#1E2A3A',
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topLink: { color: '#7DA7FF', fontSize: 16, fontWeight: '700' },
  topTitle: { color: '#EAF2FF', fontSize: 16, fontWeight: '800' },
  tabs: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 10,
  },
  tabBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#1E2A3A',
    backgroundColor: '#121826',
  },
  tabBtnActive: {
    borderColor: '#7DA7FF',
    backgroundColor: '#0C2236',
  },
  tabText: { color: '#AFC3E8', fontWeight: '700' },
  tabTextActive: { color: '#EAF2FF' },
  body: { flex: 1, paddingHorizontal: 14, paddingTop: 6 },
  h1: { color: '#EAF2FF', fontSize: 18, fontWeight: '900', marginBottom: 4 },
  sub: { color: '#AFC3E8', marginBottom: 14 },
  h2: { color: '#EAF2FF', fontWeight: '800', marginTop: 12, marginBottom: 6 },
  input: {
    minHeight: 70,
    borderWidth: 1,
    borderColor: '#1E2A3A',
    backgroundColor: '#121826',
    color: '#EAF2FF',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  btn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1E2A3A',
    backgroundColor: '#121826',
  },
  btnPrimary: {
    borderColor: '#7DA7FF',
    backgroundColor: '#0C2236',
  },
  btnText: { color: '#AFC3E8', fontWeight: '800' },
  btnTextPrimary: { color: '#EAF2FF' },
  card: {
    borderWidth: 1,
    borderColor: '#1E2A3A',
    backgroundColor: '#121826',
    borderRadius: 16,
    padding: 12,
    marginBottom: 10,
  },
  cardTitle: { color: '#EAF2FF', fontWeight: '900' },
  cardMeta: { color: '#6B7A90', marginTop: 2, marginBottom: 8 },
  cardBody: { color: '#EAF2FF', lineHeight: 18 },
  empty: { color: '#AFC3E8' },
});
