// SettingsScreen.js
// Basic settings page with a few UI toggles.  For now these are mostly
// prepared and persisted; other screens can start reading them as
// needed (e.g. dark mode, auto-capitalisation, font scale, debug).

import React from 'react';
import {
  View,
  Text,
  ScrollView,
  Switch,
  TouchableOpacity,
  Alert,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import useSettings from '../hooks/useSettings';
import styles from '../styles';

export default function SettingsScreen({ navigation }) {
  const { settings, updateSetting, resetSettings } = useSettings();

  async function onResetAll() {
    Alert.alert(
      'Reset all data',
      'This will clear tasks, UI layout, logs and settings. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: async () => {
            try {
              await AsyncStorage.multiRemove([
                'you2_threads',
                'you2_ui',
                'you2_settings',
                'you2_logs',
                'you2_notes',
              ]);
            } catch {
              // ignore
            }
            await resetSettings();
            if (navigation && navigation.goBack) {
              navigation.goBack();
            }
          },
        },
      ],
    );
  }

  return (
    <View style={[{ flex: 1, backgroundColor: '#eaf2ff' }]}>
      <View style={styles.settingsHeader}>
        <TouchableOpacity onPress={() => navigation.goBack && navigation.goBack()}>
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
            <Switch
              value={!!settings.debug}
              onValueChange={(v) => updateSetting('debug', v)}
            />
          </View>
        </View>

        <View style={styles.settingsSection}>
          <Text style={styles.settingsSectionTitle}>Danger zone</Text>
          <TouchableOpacity style={styles.settingsResetBtn} onPress={onResetAll}>
            <Text style={styles.settingsResetText}>Reset all data</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}
