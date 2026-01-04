// src/components/LogsPanel.js
// Minimal logs UI + AI Memory viewer (debug) as requested.

import { useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AIMemoryDebugModal from './AIMemoryDebugModal';

function formatTime(ts) {
  try {
    const d = new Date(ts);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  } catch {
    return '';
  }
}

export default function LogsPanel({ logs, appendLog, setLogs, activeThreadId = 'main' }) {
  const [text, setText] = useState('');
  const [cat, setCat] = useState('');
  const [showMemory, setShowMemory] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editCat, setEditCat] = useState('');
  const [editIdx, setEditIdx] = useState(-1);
  const [editText, setEditText] = useState('');

  const obj = logs && typeof logs === 'object' ? logs : {};

  const categories = useMemo(() => {
    const keys = Object.keys(obj || {});
    // newest activity first
    const scored = keys
      .map((k) => {
        const arr = Array.isArray(obj[k]) ? obj[k] : [];
        const last = arr[0]?.timestamp || arr[arr.length - 1]?.timestamp || 0;
        return { k, last };
      })
      .sort((a, b) => (b.last || 0) - (a.last || 0))
      .map((x) => x.k);

    return scored.length ? scored : ['general'];
  }, [logs]);

  const onAdd = () => {
    const t = String(text || '').trim();
    if (!t) return;
    const c = String(cat || '').trim() || 'general';
    if (typeof appendLog === 'function') appendLog(t, c);
    setText('');
  };

  const openEntryMenu = (category, index) => {
    Alert.alert(
      'Log',
      `${category}`,
      [
        {
          text: 'Edit',
          onPress: () => {
            const arr = Array.isArray(obj[category]) ? obj[category] : [];
            const entry = arr[index];
            setEditCat(category);
            setEditIdx(index);
            setEditText(String(entry?.text || ''));
            setEditOpen(true);
          },
        },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            const next = { ...(obj || {}) };
            const arr = Array.isArray(next[category]) ? [...next[category]] : [];
            arr.splice(index, 1);
            next[category] = arr;
            if (typeof setLogs === 'function') setLogs(next);
          },
        },
        { text: 'Cancel', style: 'cancel' },
      ],
      { cancelable: true }
    );
  };

  const saveEdit = () => {
    const t = String(editText || '').trim();
    if (!t || editIdx < 0 || !editCat) {
      setEditOpen(false);
      return;
    }
    const next = { ...(obj || {}) };
    const arr = Array.isArray(next[editCat]) ? [...next[editCat]] : [];
    if (!arr[editIdx]) {
      setEditOpen(false);
      return;
    }
    arr[editIdx] = { ...arr[editIdx], text: t };
    next[editCat] = arr;
    if (typeof setLogs === 'function') setLogs(next);
    setEditOpen(false);
  };

  return (
    <View style={{ flex: 1, padding: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
        <Text style={{ fontSize: 18, fontWeight: '700', flex: 1 }}>Logs</Text>

        <TouchableOpacity
          onPress={() => setShowMemory(true)}
          style={{
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderRadius: 999,
            backgroundColor: 'rgba(255,255,255,0.08)',
            borderWidth: 1,
            borderColor: 'rgba(255,255,255,0.12)',
          }}
        >
          <Text style={{ fontWeight: '600' }}>AI Memory</Text>
        </TouchableOpacity>
      </View>

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          marginBottom: 10,
        }}
      >
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Add a log..."
          placeholderTextColor="rgba(255,255,255,0.45)"
          style={{
            flex: 1,
            paddingHorizontal: 12,
            paddingVertical: 10,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: 'rgba(255,255,255,0.10)',
            backgroundColor: 'rgba(255,255,255,0.06)',
            color: 'white',
          }}
        />
        <TextInput
          value={cat}
          onChangeText={setCat}
          placeholder="tag"
          placeholderTextColor="rgba(255,255,255,0.45)"
          style={{
            width: 92,
            paddingHorizontal: 10,
            paddingVertical: 10,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: 'rgba(255,255,255,0.10)',
            backgroundColor: 'rgba(255,255,255,0.06)',
            color: 'white',
          }}
        />
        <TouchableOpacity
          onPress={onAdd}
          style={{
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: 14,
            backgroundColor: 'rgba(45,140,255,0.35)',
            borderWidth: 1,
            borderColor: 'rgba(45,140,255,0.45)',
          }}
        >
          <Text style={{ fontWeight: '700' }}>Add</Text>
        </TouchableOpacity>
      </View>

      <ScrollView style={{ flex: 1 }}>
        {categories.map((k) => {
          const arr = Array.isArray(obj[k]) ? obj[k] : [];
          if (!arr.length) return null;
          const items = [...arr].sort((a, b) => (b?.timestamp || 0) - (a?.timestamp || 0));
          return (
            <View
              key={k}
              style={{
                marginBottom: 14,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: 'rgba(255,255,255,0.10)',
                backgroundColor: 'rgba(255,255,255,0.04)',
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  borderBottomWidth: 1,
                  borderBottomColor: 'rgba(255,255,255,0.08)',
                  flexDirection: 'row',
                  alignItems: 'center',
                }}
              >
                <Text style={{ fontWeight: '700', flex: 1 }}>{k}</Text>
                <Text style={{ opacity: 0.6, fontSize: 12 }}>{items.length}</Text>
              </View>
              {items.slice(0, 60).map((e, idx) => (
                <Pressable
                  key={`${k}-${idx}-${e?.timestamp || idx}`}
                  onLongPress={() => openEntryMenu(k, arr.indexOf(e))}
                  style={{ paddingHorizontal: 12, paddingVertical: 10 }}
                >
                  <Text style={{ opacity: 0.65, fontSize: 12, marginBottom: 2 }}>
                    {e?.timestamp ? formatTime(e.timestamp) : ''}
                  </Text>
                  <Text style={{ fontSize: 14 }}>{String(e?.text || '')}</Text>
                </Pressable>
              ))}
            </View>
          );
        })}
      </ScrollView>

      <AIMemoryDebugModal
        visible={showMemory}
        onClose={() => setShowMemory(false)}
        activeThreadId={activeThreadId}
      />

      <Modal visible={editOpen} transparent animationType="fade">
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.55)',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <View
            style={{
              width: '100%',
              borderRadius: 18,
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.12)',
              backgroundColor: 'rgba(20,20,30,0.95)',
              padding: 12,
            }}
          >
            <Text style={{ fontWeight: '700', marginBottom: 8 }}>Edit log</Text>
            <Text style={{ opacity: 0.65, marginBottom: 8 }}>{editCat}</Text>
            <TextInput
              value={editText}
              onChangeText={setEditText}
              multiline
              placeholder="Text"
              placeholderTextColor="rgba(255,255,255,0.45)"
              style={{
                minHeight: 90,
                paddingHorizontal: 12,
                paddingVertical: 10,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: 'rgba(255,255,255,0.10)',
                backgroundColor: 'rgba(255,255,255,0.06)',
                color: 'white',
              }}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 12 }}>
              <TouchableOpacity onPress={() => setEditOpen(false)} style={{ padding: 10 }}>
                <Text style={{ opacity: 0.75 }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={saveEdit}
                style={{
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  borderRadius: 14,
                  backgroundColor: 'rgba(45,140,255,0.35)',
                  borderWidth: 1,
                  borderColor: 'rgba(45,140,255,0.45)',
                }}
              >
                <Text style={{ fontWeight: '700' }}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
