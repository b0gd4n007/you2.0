// HeaderTabs.js
// Top navigation bar with browser-like tabs. Today / All / Logs stay fixed
// in order. The active tab visually connects to the screen background while
// inactive tabs sit on a subtle strip.

import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import styles from '../styles';

export default function HeaderTabs({
  page,
  setPage,
  scrollRef,
  screenWidth,
  moveMode,
  setMoveMode,
  onOpenSettings,
  pageBg,
}) {
  const labels = ['Today', 'All', 'Logs'];

  return (
    <View style={[styles.headerRow, { backgroundColor: pageBg || '#f8fafc' }]}>
      <View style={styles.headerTabsContainer}>
        {/* Tabs on the left */}
        <View style={styles.tabsRow}>
          {labels.map((label, index) => {
            const isActive = page === index;
            return (
              <TouchableOpacity
                key={label}
                onPress={() => setPage(index)}
                style={[
                  styles.tabItem,
                  isActive && styles.tabItemActive,
                  isActive && { backgroundColor: pageBg || '#f8fafc' },
                ]}
              >
                <Text
                  style={[
                    styles.tabItemText,
                    isActive && styles.tabItemTextActive,
                  ]}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Move toggle + settings on the right */}
        <View style={styles.headerRightControls}>
          <TouchableOpacity
            onPress={() => setMoveMode(!moveMode)}
            style={[styles.moveToggle, moveMode && styles.moveToggleOn]}
          >
            <Text
              style={[
                styles.moveToggleText,
                moveMode && styles.moveToggleTextOn,
              ]}
            >
              {moveMode ? 'Move: ON' : 'Move: OFF'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={onOpenSettings}
            style={styles.settingsIconBtn}
          >
            <Text style={styles.settingsIconText}>⚙︎</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}
