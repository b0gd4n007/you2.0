// StepsList.js
// Recursively renders a list of steps and their substeps.  Each row is
// swipeable to complete or promote, can be collapsed/expanded, and shows
// move arrows when move mode is enabled.

import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { Checkbox } from 'react-native-paper';
import Animated, { Easing, StretchInX, StretchOutX } from 'react-native-reanimated';
import styles from '../styles';
import { formatDate } from '../utils/dateUtils';
import MoveArrows from './MoveArrows';

export default function StepsList({
  steps,
  path,
  level,
  depth = 0,
  collapsedSteps,
  setCollapsedSteps,
  moveMode,
  setTargetPath,
  setTargetLevel,
  openMenu,
  toggleCheckbox,
  promoteToThread,
  moveByTree,
  moveToTopTree,
}) {
  // Subtle branch accent (not a rainbow). Keyed off the first child under the thread.
  const BRANCH = [
    { line: 'rgba(37,99,235,0.35)', wash: 'rgba(37,99,235,0.06)' }, // blue
    { line: 'rgba(15,118,110,0.35)', wash: 'rgba(15,118,110,0.06)' }, // teal
    { line: 'rgba(124,58,237,0.35)', wash: 'rgba(124,58,237,0.06)' }, // violet
    { line: 'rgba(194,65,12,0.35)', wash: 'rgba(194,65,12,0.06)' }, // orange
  ];
  if (!steps || !steps.length) return null;

  const StepRow = ({ step, currentPath, depth }) => {
    const isNested = currentPath.length > 1;
    const pathKey = currentPath.join('-');

    // Branch index is the first step under the thread root.
    // Thread path looks like: [threadIndex, branchIndex, ...]
    const branchIndex = currentPath.length >= 2 ? currentPath[1] : 0;
    const accent = BRANCH[Math.abs(branchIndex) % BRANCH.length];

    const renderLeft = () => (
      <View style={styles.swipeLeft}>
        <Text style={styles.swipeLeftText}>{isNested ? 'Promote' : ''}</Text>
      </View>
    );
    const renderRight = () => (
      <View style={styles.swipeRight}>
        <Text style={styles.swipeRightText}>
          {step.completed ? 'Uncomplete' : 'Complete'}
        </Text>
      </View>
    );
    const onSwipeLeft = () => {
      if (isNested) promoteToThread(level, currentPath);
    };
    const onSwipeRight = () => toggleCheckbox(level, currentPath);

    return (
      <Swipeable
        renderLeftActions={isNested ? renderLeft : undefined}
        renderRightActions={renderRight}
        onSwipeableLeftOpen={onSwipeLeft}
        onSwipeableRightOpen={onSwipeRight}
      >
        <View
          style={[
            styles.stepBlock,
            step.completed
              ? styles.stepCompleted
              : step.targetDate &&
                !step.completed &&
                new Date(step.targetDate) < new Date()
              ? styles.stepOverdue
              : null,
            {
              marginLeft: depth * 10,
              // Keep the hierarchy readable but subtle.
              borderLeftWidth: 3,
              borderLeftColor: accent.line,
              backgroundColor: depth > 0 ? accent.wash : undefined,
            },
          ]}
        >
          <View style={styles.stepRow}>
            {/* Disclosure chevron to collapse/expand */}
            <TouchableOpacity
              onPress={() =>
                Array.isArray(step.steps) && step.steps.length > 0 &&
                setCollapsedSteps(prev => ({
                  ...prev,
                  [pathKey]: !prev[pathKey],
                }))
              }
              style={styles.disclosureBtn}
            >
              {Array.isArray(step.steps) && step.steps.length > 0 ? (
                <Text style={styles.disclosureText}>
                  {collapsedSteps[pathKey] ? '+' : '–'}
                </Text>
              ) : null}
            </TouchableOpacity>

            {/* Main touch area */}
            <TouchableOpacity
              onPress={() => {
                setTargetPath(currentPath);
                setTargetLevel(level);
              }}
              onLongPress={e => openMenu(e, level, currentPath)}
              delayLongPress={250}
              style={{ flex: 1 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Checkbox
                  status={step.completed ? 'checked' : 'unchecked'}
                  onPress={() => toggleCheckbox(level, currentPath)}
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.stepText}>{(step.text || '').replace(/^\u2022\s*/, '')}</Text>
                  <View
                    style={{
                      flexDirection: 'row',
                      gap: 8,
                      alignItems: 'center',
                    }}
                  >
                    <Text style={styles.timestamp}>
                      created {formatDate(step.timestamp)}
                    </Text>
                    {typeof step.targetDate === 'number' && (
                      <View style={styles.dateChip}>
                        <Text style={styles.dateChipText}>
                          {!step.targetAllDay &&
                          (new Date(step.targetDate).getHours() !== 0 ||
                            new Date(step.targetDate).getMinutes() !== 0)
                            ? `🕒 ${new Date(step.targetDate).toLocaleDateString(undefined, {
                                weekday: 'short',
                              })} · ${new Date(step.targetDate).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}`
                            : `🕒 ${formatDate(step.targetDate)}`}
                        </Text>
                      </View>
                    )}

                    {typeof step.completeBy === 'number' && (
                      <View style={styles.dateChip}>
                        <Text style={styles.dateChipText}>
                          {!step.completeByAllDay &&
                          (new Date(step.completeBy).getHours() !== 0 ||
                            new Date(step.completeBy).getMinutes() !== 0)
                            ? `⏳ By ${new Date(step.completeBy).toLocaleDateString(undefined, {
                                weekday: 'short',
                              })} · ${new Date(step.completeBy).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}`
                            : `⏳ By ${formatDate(step.completeBy)}`}
                        </Text>
                      </View>
                    )}
                  </View>
                </View>
              </View>
            </TouchableOpacity>

            {/* Move arrows */}
            <MoveArrows
              visible={moveMode}
              level={level}
              path={currentPath}
              moveByTree={moveByTree}
              moveToTopTree={moveToTopTree}
            />

            {/* Context menu handle */}
            <TouchableOpacity
              onPress={e => openMenu(e, level, currentPath)}
              delayLongPress={250}
              style={{ padding: 6, marginLeft: 4 }}
            >
              <Text style={{ fontSize: 16 }}>⋮</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Swipeable>
    );
  };

  const renderSteps = (stepsArr, basePath = [], depthLevel = depth) => {
    return stepsArr.map((s, idx) => {
      const currentPath = [...basePath, idx];
      const id = currentPath.join('-');
      const isCollapsed = !!collapsedSteps[id];

      return (
        <Animated.View
          key={id}
          entering={StretchInX.duration(320).easing(Easing.out(Easing.cubic))}
exiting={StretchOutX.duration(300).easing(Easing.in(Easing.cubic))}
        >
          <StepRow step={s} currentPath={currentPath} depth={depthLevel} />
          {!isCollapsed && s.steps?.length > 0 && (
            <Animated.View
              entering={StretchInX.duration(320).easing(Easing.out(Easing.cubic))}
exiting={StretchOutX.duration(300).easing(Easing.in(Easing.cubic))}
            >
              {renderSteps(s.steps, currentPath, depthLevel + 1)}
            </Animated.View>
          )}
        </Animated.View>
      );
    });
  };

  return <>{renderSteps(steps, path, depth)}</>;
}
