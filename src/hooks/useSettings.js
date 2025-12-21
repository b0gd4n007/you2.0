// useSettings.js
// Simple settings hook: manages UI-related toggles like dark mode,
// auto-capitalisation, font scale and debug flags.  Persists to
// AsyncStorage under `you2_settings`.

import { useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const DEFAULT_SETTINGS = {
  darkMode: false,
  autoCapitalize: true,
  fontScale: 1,
  debug: false,
};

export default function useSettings() {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);

  // Load once on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem('you2_settings');
        if (!cancelled && raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            setSettings({ ...DEFAULT_SETTINGS, ...parsed });
          }
        }
      } catch {
        // ignore
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist when settings change (after initial load)
  useEffect(() => {
    if (!loaded) return;
    (async () => {
      try {
        await AsyncStorage.setItem('you2_settings', JSON.stringify(settings));
      } catch {
        // ignore
      }
    })();
  }, [loaded, settings]);

  function updateSetting(key, value) {
    setSettings((prev) => ({ ...prev, [key]: value }));
  }

  async function resetSettings() {
    setSettings(DEFAULT_SETTINGS);
    try {
      await AsyncStorage.removeItem('you2_settings');
    } catch {
      // ignore
    }
  }

  return { settings, updateSetting, resetSettings, loaded };
}
