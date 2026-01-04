import React, { useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import DateTimePicker from '@react-native-community/datetimepicker';

import ThreadList from './ThreadList';

function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function formatDayLabel(d, i) {
  if (i === 0) return 'Today';
  if (i === 1) return 'Tomorrow';
  return d.toLocaleDateString(undefined, { weekday: 'long', day: '2-digit', month: 'short' });
}

function tsInRange(ts, dayStart, nextDayStart) {
  if (ts == null) return false;
  const t = Number(ts);
  if (!Number.isFinite(t)) return false;
  return t >= dayStart.getTime() && t < nextDayStart.getTime();
}

function tsOverdue(ts, dayStart) {
  if (ts == null) return false;
  const t = Number(ts);
  if (!Number.isFinite(t)) return false;
  // Overdue means "before the start of this day". This matches the app's
  // existing "today/overdue" concept (date-only compare).
  return t < dayStart.getTime();
}

function pruneNodeForWindow(node, dayStart, nextDayStart, includeOverdue) {
  if (!node || typeof node !== 'object') return null;

  const targetTs = node.targetDate;
  const byTs = node.completeBy;

  const dueInWindow =
    tsInRange(targetTs, dayStart, nextDayStart) || tsInRange(byTs, dayStart, nextDayStart);

  const overdue =
    includeOverdue &&
    !node.completed &&
    (tsOverdue(targetTs, dayStart) || tsOverdue(byTs, dayStart));

  const kids = Array.isArray(node.steps) ? node.steps : [];
  const keptKids = [];
  for (let i = 0; i < kids.length; i++) {
    const pruned = pruneNodeForWindow(kids[i], dayStart, nextDayStart, includeOverdue);
    if (pruned) keptKids.push(pruned);
  }

  const keep = dueInWindow || overdue || keptKids.length > 0;
  if (!keep) return null;

  return {
    ...node,
    steps: keptKids,
  };
}

function buildWindowThreads(threads, dayStart, nextDayStart, includeOverdue) {
  const levels = ['baseline', 'execution', 'creative'];
  const out = {};
  for (const lvl of levels) {
    const arr = Array.isArray(threads?.[lvl]) ? threads[lvl] : [];
    const kept = [];
    for (let i = 0; i < arr.length; i++) {
      const pruned = pruneNodeForWindow(arr[i], dayStart, nextDayStart, includeOverdue);
      if (pruned) kept.push(pruned);
    }
    out[lvl] = kept;
  }
  return out;
}

export default function SevenDayTodayView({
  threads,
  expandedThreads,
  collapsedSteps,
  toggleExpand,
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
  const [windowStart, setWindowStart] = useState(() => startOfDay(new Date()));
  const [calendarOpen, setCalendarOpen] = useState(false);

  const days = useMemo(() => {
    const base = startOfDay(windowStart);
    return Array.from({ length: 7 }, (_, i) => startOfDay(addDays(base, i)));
  }, [windowStart]);

  const rangeLabel = useMemo(() => {
    const a = days[0];
    const b = addDays(days[0], 6);
    const fmt = (d) => d.toLocaleDateString(undefined, { day: '2-digit', month: 'short' });
    return `${fmt(a)} → ${fmt(b)}`;
  }, [days]);

  const onPickDate = (event, selected) => {
    if (Platform.OS === 'android') {
      setCalendarOpen(false);
      if (event?.type === 'dismissed') return;
    }
    if (selected) setWindowStart(startOfDay(selected));
  };

  return (
    <View>
      {/* Mini header row inside Today page */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 4,
          paddingBottom: 8,
        }}
      >
        <Text style={{ fontSize: 12, color: '#7a86a6' }}>{rangeLabel} · 7 days</Text>
        <TouchableOpacity
          onPress={() => setCalendarOpen(true)}
          style={{
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: '#d6ddff',
            backgroundColor: '#eef2ff',
          }}
        >
          <Text style={{ fontWeight: '800', color: '#27345b' }}>📅 Calendar</Text>
        </TouchableOpacity>
      </View>

      {/* Calendar picker */}
      {Platform.OS === 'android' && calendarOpen && (
        <DateTimePicker value={windowStart} mode="date" display="calendar" onChange={onPickDate} />
      )}

      {Platform.OS === 'ios' && (
        <Modal
          visible={calendarOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setCalendarOpen(false)}
        >
          <Pressable
            style={{
              flex: 1,
              backgroundColor: 'rgba(0,0,0,0.35)',
              justifyContent: 'flex-end',
            }}
            onPress={() => setCalendarOpen(false)}
          >
            <Pressable
              style={{
                backgroundColor: '#fff',
                borderTopLeftRadius: 18,
                borderTopRightRadius: 18,
                padding: 16,
                borderTopWidth: 1,
                borderColor: '#e2e8f6',
              }}
              onPress={() => {}}
            >
              <Text style={{ fontSize: 16, fontWeight: '800', marginBottom: 10 }}>
                Pick start day
              </Text>
              <DateTimePicker value={windowStart} mode="date" display="inline" onChange={onPickDate} />
              <TouchableOpacity
                onPress={() => setCalendarOpen(false)}
                style={{
                  marginTop: 12,
                  alignSelf: 'flex-end',
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  borderRadius: 12,
                  backgroundColor: '#eef2ff',
                  borderWidth: 1,
                  borderColor: '#d6ddff',
                }}
              >
                <Text style={{ fontWeight: '800', color: '#27345b' }}>Done</Text>
              </TouchableOpacity>
            </Pressable>
          </Pressable>
        </Modal>
      )}

      {/* Overdue section (separate from Today) */}
      {(() => {
        const todayStart = days[0];
        const overdueThreads = buildWindowThreads(threads, todayStart, todayStart, true);

        const emptyOverdue =
          !overdueThreads.baseline?.length &&
          !overdueThreads.execution?.length &&
          !overdueThreads.creative?.length;

        if (emptyOverdue) return null;

        return (
          <View style={{ paddingTop: 6 }}>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'baseline',
              }}
            >
              <Text style={{ fontSize: 16, fontWeight: '900', color: '#991b1b' }}>Overdue</Text>
              <Text style={{ fontSize: 12, color: '#7a86a6' }}>
                before {todayStart.toLocaleDateString(undefined, { day: '2-digit', month: 'short' })}
              </Text>
            </View>

            <ThreadList
              pageIndex={1} // IMPORTANT: don't apply the built-in "today/overdue" filter
              threads={overdueThreads}
              expandedThreads={expandedThreads}
              collapsedSteps={collapsedSteps}
              toggleExpand={toggleExpand}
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
              moveToTop={moveToTop}
              moveToBottom={moveToBottom}
            />
          </View>
        );
      })()}

      {/* 7-day stacked sections */}
      {days.map((dayStart, i) => {
        const nextDayStart = addDays(dayStart, 1);
        // Overdue gets its own section above, so don't mix overdue into Today.
        const sectionThreads = buildWindowThreads(threads, dayStart, nextDayStart, false);

        const empty =
          !sectionThreads.baseline?.length &&
          !sectionThreads.execution?.length &&
          !sectionThreads.creative?.length;

        return (
          <View key={dayStart.toISOString()} style={{ paddingTop: i === 0 ? 6 : 18 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <Text style={{ fontSize: 16, fontWeight: '900', color: '#111827' }}>
                {formatDayLabel(dayStart, i)}
              </Text>
              <Text style={{ fontSize: 12, color: '#7a86a6' }}>
                {dayStart.toLocaleDateString(undefined, { weekday: 'short', day: '2-digit', month: 'short' })}
              </Text>
            </View>

            {empty ? (
              <Text style={{ paddingTop: 6, color: '#7a86a6' }}>Nothing scheduled.</Text>
            ) : (
              <ThreadList
                pageIndex={1} // IMPORTANT: don't apply the built-in "today/overdue" filter
                threads={sectionThreads}
                expandedThreads={expandedThreads}
                collapsedSteps={collapsedSteps}
                toggleExpand={toggleExpand}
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
                moveToTop={moveToTop}
                moveToBottom={moveToBottom}
              />
            )}
          </View>
        );
      })}
    </View>
  );
}
