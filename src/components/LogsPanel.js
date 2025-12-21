// LogsPanel.js
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  Alert,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'you2_logs';

export default function LogsPanel() {
  const [logs, setLogs] = useState([]);
  const [showEditor, setShowEditor] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [editingIndex, setEditingIndex] = useState(null);

  useEffect(() => {
    loadLogs();
  }, []);

  async function loadLogs() {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setLogs(parsed);
        }
      }
    } catch (e) {
      console.log('Failed to load logs', e);
    }
  }

  async function saveLogs(next) {
    setLogs(next);
    try {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch (e) {
      console.log('Failed to save logs', e);
    }
  }

  function resetEditor() {
    setTitle('');
    setBody('');
    setEditingIndex(null);
    setShowEditor(false);
  }

  function openNew() {
    setTitle('');
    setBody('');
    setEditingIndex(null);
    setShowEditor(true);
  }

  function openEdit(index) {
    const log = logs[index];
    if (!log) return;
    setTitle(log.title || '');
    setBody(log.body || '');
    setEditingIndex(index);
    setShowEditor(true);
  }

  async function onSave() {
    const trimmedTitle = title.trim();
    const trimmedBody = body.trim();

    // ignore completely empty log
    if (!trimmedTitle && !trimmedBody) {
      resetEditor();
      return;
    }

    const base = editingIndex != null ? logs[editingIndex] : null;
    const newLog = {
      title: trimmedTitle,
      body: trimmedBody,
      createdAt: base?.createdAt || Date.now(),
      updatedAt: Date.now(),
    };

    let updated;
    if (editingIndex != null) {
      updated = [
        ...logs.slice(0, editingIndex),
        newLog,
        ...logs.slice(editingIndex + 1),
      ];
    } else {
      // new logs appear at the top
      updated = [newLog, ...logs];
    }

    await saveLogs(updated);
    resetEditor();
  }

  function deleteLog(index) {
    const log = logs[index];
    if (!log) return;
    Alert.alert(
      'Delete note?',
      log.title ? `“${log.title}” will be removed.` : 'This note will be removed.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            const next = [...logs];
            next.splice(index, 1);
            await saveLogs(next);
          },
        },
      ]
    );
  }

  const renderItem = ({ item, index }) => (
    <TouchableOpacity
      onPress={() => openEdit(index)}          // tap = edit
      onLongPress={() => deleteLog(index)}    // long press = delete
      style={styles.card}
    >
      <Text style={styles.cardTitle}>{item.title || 'Untitled'}</Text>
      <Text
        style={styles.cardBody}
        numberOfLines={2}
        ellipsizeMode="tail"
      >
        {item.body}
      </Text>
    </TouchableOpacity>
  );

  if (showEditor) {
    return (
      <View style={styles.container}>
        <Text style={styles.editorTitle}>
          {editingIndex != null ? 'Edit note' : 'New note'}
        </Text>
        <TextInput
          placeholder="Title"
          value={title}
          onChangeText={setTitle}
          style={styles.inputTitle}
        />
        <TextInput
          placeholder="Write something..."
          value={body}
          onChangeText={setBody}
          style={styles.inputBody}
          multiline
        />
        <View style={styles.editorButtonsRow}>
          <TouchableOpacity onPress={resetEditor} style={styles.cancelBtn}>
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={onSave} style={styles.saveBtn}>
            <Text style={styles.saveText}>
              {editingIndex != null ? 'Save' : 'Add'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.topRow}>
        <Text style={styles.title}>Notes & logs</Text>
        <TouchableOpacity onPress={openNew} style={styles.addBtn}>
          <Text style={styles.addBtnText}>+ New</Text>
        </TouchableOpacity>
      </View>

      {logs.length === 0 ? (
        <Text style={styles.emptyText}>
          Nothing here yet. Capture a thought, a dream, or a quick log.
        </Text>
      ) : (
        <FlatList
          data={logs}
          keyExtractor={(_, i) => String(i)}
          renderItem={renderItem}
          contentContainerStyle={styles.listContainer}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    color: '#111827',
  },
  addBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#d1d5db',
    backgroundColor: '#f9fafb',
  },
  addBtnText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#111827',
  },
  listContainer: {
    paddingVertical: 4,
    gap: 6,
  },
  card: {
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 0.5,
    borderColor: '#cbd5e1',
    backgroundColor: '#fdfefe',
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '500',
    marginBottom: 2,
    color: '#0f172a',
  },
  cardBody: {
    fontSize: 13,
    color: '#4b5563',
    lineHeight: 18,
  },
  emptyText: {
    marginTop: 12,
    fontSize: 13,
    color: '#6b7280',
  },

  // editor
  editorTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 8,
    color: '#111827',
  },
  inputTitle: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 15,
    marginBottom: 8,
    backgroundColor: '#f9fafb',
  },
  inputBody: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
    fontSize: 14,
    minHeight: 140,
    textAlignVertical: 'top',
    backgroundColor: '#f9fafb',
  },
  editorButtonsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 10,
    gap: 8,
  },
  cancelBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  cancelText: {
    fontSize: 13,
    color: '#6b7280',
  },
  saveBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#2563eb',
  },
  saveText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#ffffff',
  },
});
