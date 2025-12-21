// ThreadCard.js
// Presentational component for rendering a top‑level thread.  Shows a
// collapsible card with its title, timestamps, target date chip, move
// controls, and nested steps rendered via StepsList.

import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import StepsList from './StepsList';
import MoveArrows from './MoveArrows';
import styles from '../styles';
import { formatDate } from '../utils/dateUtils';

export default function ThreadCard({
  thread,
  level,
  index,
  isOpen,
  toggleExpand,
  collapsedSteps,
  setCollapsedSteps,
  toggleCheckbox,
  openMenu,
  setTargetPath,
  setTargetLevel,
  promoteToThread,
  moveMode,
  canMoveUp,
  canMoveDown,
  moveBy,
  moveToTop,
  moveToBottom,
}) {
  const currentPath = [index];

  // Compute completion / overdue state for the thread
  const now = new Date();
  const steps = Array.isArray(thread.steps) ? thread.steps : [];
  const hasChildren = steps.length > 0;
  const allStepsCompleted = steps.length > 0 && steps.every(s => s.completed);
  const isThreadCompleted = allStepsCompleted;
  const anyStepOverdue = steps.some(s => s.targetDate && !s.completed && new Date(s.targetDate) < now);
  const isThreadOverdue =
    !isThreadCompleted &&
    ((thread.targetDate && new Date(thread.targetDate) < now) || anyStepOverdue);

  const threadStatusStyle = isThreadCompleted
    ? styles.threadCompleted
    : isThreadOverdue
    ? styles.threadOverdue
    : null;

  return (
    <View key={`${level}-${index}`} style={[styles.threadBlock, threadStatusStyle]}>

      <View style={[styles.threadHeader, { alignItems: 'center' }]}> 
        {/* Expand/collapse button */}
        {hasChildren ? (
          <TouchableOpacity onPress={() => toggleExpand(level, index)}>
            <Text style={styles.plusButton}>{isOpen ? '-' : '+'}</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.plusButtonPlaceholder} />
        )}
        {/* Thread title and metadata */}
        <TouchableOpacity
          onPress={() => { setTargetPath(currentPath); setTargetLevel(level); }}
          onLongPress={(e) => openMenu(e, level, currentPath)}
          delayLongPress={250}
          style={{ flex: 1 }}
        >
          <Text style={styles.threadTitle}>{(thread.text || '').replace(/^\u2022\s*/, '')}</Text>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Text style={styles.timestamp}>created {formatDate(thread.timestamp)}</Text>
            {!!thread.targetDate && (
              <View style={styles.dateChip}>
                <Text style={styles.dateChipText}>
                  {(!thread.targetAllDay && (new Date(thread.targetDate).getHours() !== 0 || new Date(thread.targetDate).getMinutes() !== 0))
                    ? `🕒 ${new Date(thread.targetDate).toLocaleDateString(undefined,{ weekday:'short' })} · ${new Date(thread.targetDate).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' })}`
                    : `📅 ${formatDate(thread.targetDate)} · All-day`}
                </Text>
              </View>
            )}
            {!!thread.completeBy && (
              <View style={styles.dateChip}>
                <Text style={styles.dateChipText}>
                  {( !thread.completeByAllDay && (new Date(thread.completeBy).getHours() !== 0 || new Date(thread.completeBy).getMinutes() !== 0))
                    ? `⏳ By ${new Date(thread.completeBy).toLocaleDateString(undefined,{ weekday:'short' })} · ${new Date(thread.completeBy).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' })}`
                    : `⏳ By ${formatDate(thread.completeBy)}`}
                </Text>
              </View>
            )}
          </View>
        </TouchableOpacity>
        {/* Move buttons when moveMode is active */}
        {moveMode && (
          <View style={{ flexDirection: 'row' }}>
            <TouchableOpacity onPress={() => moveBy(level, currentPath, 'up')} style={styles.moveBtn}><Text style={styles.moveBtnText}>▲</Text></TouchableOpacity>
            <TouchableOpacity onPress={() => moveBy(level, currentPath, 'down')} style={styles.moveBtn}><Text style={styles.moveBtnText}>▼</Text></TouchableOpacity>
            <TouchableOpacity onPress={() => moveToTop(level, currentPath)} style={styles.moveBtn}><Text style={styles.moveBtnText}>⤒</Text></TouchableOpacity>
            <TouchableOpacity onPress={() => moveToBottom(level, currentPath)} style={styles.moveBtn}><Text style={styles.moveBtnText}>⤓</Text></TouchableOpacity>
          </View>
        )}
      </View>
      {/* Nested steps */}
      {isOpen && (
        <StepsList
          steps={thread.steps || []}
          level={level}
          path={currentPath}
          depth={1}
          collapsedSteps={collapsedSteps}
          setCollapsedSteps={setCollapsedSteps}
          toggleCheckbox={toggleCheckbox}
          openMenu={openMenu}
          setTargetPath={setTargetPath}
          setTargetLevel={setTargetLevel}
          promoteToThread={promoteToThread}
          moveMode={moveMode}
          canMoveUp={canMoveUp}
          canMoveDown={canMoveDown}
          moveBy={moveBy}
        />
      )}
    </View>
  );
}