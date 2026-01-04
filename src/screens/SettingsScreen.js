// SettingsScreen.js
// Basic settings page with a few UI toggles. For now these are mostly
// prepared and persisted; other screens can start reading them as
// needed (e.g. dark mode, auto-capitalisation, font scale, debug).

import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';
import { Alert, ScrollView, Switch, Text, TouchableOpacity, View } from 'react-native';

import { runMemoryTests } from '../dev/memoryTests';
import useSettings from '../hooks/useSettings';
import * as aiMemoryStore from '../lib/aiMemoryStore';
import { clearChatState } from '../lib/chatStorage';
import styles from '../styles';

export default function SettingsScreen({ navigation }) {
  const { settings, updateSetting, resetSettings } = useSettings();

  async function onDeleteEverything() {
    Alert.alert(
      'Delete everything',
      'Clears tasks, chat, AI memory, logs, notes and settings. (It does NOT clear app code.) This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              // Known keys across old + new storage
              await AsyncStorage.multiRemove([
                // tasks (old)
                'you2_threads',
                // tasks (zustand persist)
                'task-storage',

                // UI + settings
                'you2_ui',
                'you2_settings',

                // notes/logs variants
                'you2_notes',
                'you2_logs',
                'you2.logs.v1',

                // any legacy chat
                'you2_chat',
              ]);

              // Newer stores
              await clearChatState();
              const clearAI =
                aiMemoryStore.clearAIMemory ||
                aiMemoryStore.clearAiMemory ||
                aiMemoryStore.clearAIProfileMemory;
              if (typeof clearAI === 'function') {
                await clearAI();
              } else if (aiMemoryStore.__keys) {
                const k = aiMemoryStore.__keys;
                await AsyncStorage.multiRemove(
                  [k.PROFILE_KEY, k.THREAD_SUMMARIES_KEY, k.SAVES_KEY].filter(Boolean)
                );
              }

              await resetSettings();
              Alert.alert('Deleted', 'All local data was cleared.');
            } catch (e) {
              console.log('Delete everything error:', e);
              Alert.alert('Error', 'Failed to delete everything.');
            }
          },
        },
      ]
    );
  }

  async function onNukeEverything() {
    Alert.alert(
      'NUKE EVERYTHING',
      'This clears ALL AsyncStorage keys for this app. If you were keeping anything in there, it is gone. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'NUKE',
          style: 'destructive',
          onPress: async () => {
            try {
              await AsyncStorage.clear();
              await resetSettings();
              Alert.alert('Nuked', 'Everything was wiped.');
            } catch (e) {
              console.log('Nuke error:', e);
              Alert.alert('Error', 'Failed to nuke storage.');
            }
          },
        },
      ]
    );
  }

  async function onRunMemoryTests() {
    try {
      const res = await runMemoryTests();
      const lines = (res || [])
        .map((r) => `${r.ok ? '✅' : '❌'} ${r.test}${r.msg ? ` — ${r.msg}` : ''}`)
        .join('\n');
      Alert.alert('Memory tests', lines || 'No results');
    } catch (e) {
      console.log('Memory tests error:', e);
      Alert.alert('Memory tests', 'Error running tests');
    }
  }

  return (
    <View style={[{ flex: 1, backgroundColor: '#eaf2ff' }]}>
      <View style={styles.settingsHeader}>
        <TouchableOpacity onPress={() => navigation?.goBack?.()}>
          <Text style={styles.settingsBackText}>{'< Back'}</Text>
        </TouchableOpacity>
        <Text style={styles.settingsTitle}>Settings</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={styles.settingsScroll}>
        <View style={styles.settingsSection}>
          <Text style={styles.settingsSectionTitle}>Appearance</Text>

          <View style={styles.settingsRow}>
            <View style={styles.settingsLabelCol}>
              <Text style={styles.settingsLabel}>Dark mode</Text>
              <Text style={styles.settingsSubLabel}>Prepare theme for later</Text>
            </View>
            <Switch
              value={!!settings.darkMode}
              onValueChange={(v) => updateSetting('darkMode', v)}
            />
          </View>

          <View style={styles.settingsRow}>
            <View style={styles.settingsLabelCol}>
              <Text style={styles.settingsLabel}>Auto-capitalise</Text>
              <Text style={styles.settingsSubLabel}>Controls input capitalisation</Text>
            </View>
            <Switch
              value={!!settings.autoCapitalize}
              onValueChange={(v) => updateSetting('autoCapitalize', v)}
            />
          </View>

          <View style={styles.settingsRow}>
            <View style={styles.settingsLabelCol}>
              <Text style={styles.settingsLabel}>Font size</Text>
              <Text style={styles.settingsSubLabel}>Scale text slightly up or down</Text>
            </View>

            <View style={styles.fontScaleRow}>
              <TouchableOpacity
                style={styles.fontScaleBtn}
                onPress={() =>
                  updateSetting('fontScale', Math.max(0.9, (settings.fontScale || 1) - 0.1))
                }
              >
                <Text style={styles.fontScaleBtnText}>A-</Text>
              </TouchableOpacity>

              <Text style={styles.fontScaleValue}>
                {(settings.fontScale || 1).toFixed(1)}x
              </Text>

              <TouchableOpacity
                style={styles.fontScaleBtn}
                onPress={() =>
                  updateSetting('fontScale', Math.min(1.4, (settings.fontScale || 1) + 0.1))
                }
              >
                <Text style={styles.fontScaleBtnText}>A+</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        <View style={styles.settingsSection}>
          <Text style={styles.settingsSectionTitle}>Debug</Text>

          <View style={styles.settingsRow}>
            <View style={styles.settingsLabelCol}>
              <Text style={styles.settingsLabel}>Debug info</Text>
              <Text style={styles.settingsSubLabel}>Show extra internal details</Text>
            </View>
            <Switch value={!!settings.debug} onValueChange={(v) => updateSetting('debug', v)} />
          </View>

          {settings.debug ? (
            <TouchableOpacity
              style={[styles.settingsResetBtn, { borderColor: '#1E2A3A', marginTop: 10 }]}
              onPress={onRunMemoryTests}
            >
              <Text style={[styles.settingsResetText, { color: '#1E2A3A' }]}>
                Run memory tests
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={styles.settingsSection}>
          <Text style={styles.settingsSectionTitle}>Danger zone</Text>

          <TouchableOpacity style={styles.settingsResetBtn} onPress={onDeleteEverything}>
            <Text style={styles.settingsResetText}>Delete everything</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.settingsResetBtn, { borderColor: '#B91C1C', marginTop: 12 }]}
            onPress={onNukeEverything}
          >
            <Text style={[styles.settingsResetText, { color: '#B91C1C' }]}>
              Nuke everything
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}
