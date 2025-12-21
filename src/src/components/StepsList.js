// StepsList.js
// Recursively renders a list of steps and their substeps.  Each row is
// swipeable to complete or promote, can be collapsed/expanded, and shows
// move arrows when move mode is enabled.

import React from 'react';
import Animated, { StretchInX, StretchOutX, Easing } from 'react-native-reanimated';
import { View, Text, TouchableOpacity } from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { Checkbox } from 'react-native-paper';
import MoveArrows from './MoveArrows';
import styles from '../styles';
import { formatDate } from '../utils/dateUtils';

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
  // Visual separation by depth so it doesn't read like one endless shopping list.
  const DEPTH_COLORS = ['#93c5fd', '#a7f3d0', '#fbcfe8', '#fde68a'];
  if (!steps || !steps.length) return null;

  const StepRow = ({ step, currentPath, depth }) => {
    const isNested = currentPath.length > 1;
    const pathKey = currentPath.join('-');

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
              borderLeftWidth: depth > 0 ? 3 : 0,
              borderLeftColor: depth > 0 ? DEPTH_COLORS[depth % DEPTH_COLORS.length] : 'transparent',
              // Slight background lift for nested items
              backgroundColor: depth > 0 ? '#f8fafc' : undefined,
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
                    {!!step.targetDate && (
                      <View style={styles.dateChip}>
                        <Text style={styles.dateChipText}>
                          {!step.targetAllDay &&
                          (new Date(step.targetDate).getHours() !== 0 ||
                            new Date(step.targetDate).getMinutes() !== 0)
                            ? `🕒 ${new Date(step.targetDate).toLocaleTimeString(
                                [],
                                { hour: '2-digit', minute: '2-digit' }
                              )}`
                            : `📅 ${formatDate(step.targetDate)} · All-day`}
                        </Text>
                      </View>
                    )}
                    {!!step.completeBy && (
                      <View style={styles.dateChip}>
                        <Text style={styles.dateChipText}>
                          {!step.completeByAllDay &&
                          (new Date(step.completeBy).getHours() !== 0 ||
                            new Date(step.completeBy).getMinutes() !== 0)
                            ? `⏳ By ${new Date(step.completeBy).toLocaleTimeString(
                                [],
                                { hour: '2-digit', minute: '2-digit' }
                              )}`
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
