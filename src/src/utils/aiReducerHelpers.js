// aiReducerHelpers.js
// Helpers for mapping AI instructions into reducer operations
// and applying them to the nested threads state.

// ===== Deep clone =====
function cloneThreads(threads) {
  return JSON.parse(JSON.stringify(threads));
}

// ===== Helpers: locate nodes by path =====
function getNodeAtPath(levelArr, fullPath) {
  if (!levelArr || !fullPath || !fullPath.length) return null;
  var node = levelArr[fullPath[0]];
  if (!node) return null;
  for (var i = 1; i < fullPath.length; i++) {
    if (!node.steps || !node.steps[fullPath[i]]) return null;
    node = node.steps[fullPath[i]];
  }
  return node;
}

function getParentRefLocal(levelArr, fullPath) {
  if (!fullPath || !fullPath.length) return null;
  if (fullPath.length === 1) {
    return { arr: levelArr, index: fullPath[0] };
  }
  var node = levelArr[fullPath[0]];
  if (!node) return null;
  for (var i = 1; i < fullPath.length - 1; i++) {
    if (!node.steps || !node.steps[fullPath[i]]) return null;
    node = node.steps[fullPath[i]];
  }
  if (!node.steps) return null;
  return { arr: node.steps, index: fullPath[fullPath.length - 1] };
}

// ===== Apply reducer instructions to threads =====
function applyEditInstructionToThreads(instr, threads0, inferredDatePack) {
  if (!instr || !instr.action || !instr.level || !Array.isArray(instr.path)) {
    return threads0;
  }
  var updated = cloneThreads(threads0);
  var level = instr.level;
  var path = instr.path;

  // inferredDatePack can be a number (legacy targetDate) or an object
  // { targetDate, targetAllDay, completeBy, completeByAllDay }
  var inferredTargetDate = null;
  var inferredTargetAllDay = null;
  var inferredCompleteBy = null;
  var inferredCompleteByAllDay = null;
  if (typeof inferredDatePack === 'number') {
    inferredTargetDate = inferredDatePack;
  } else if (inferredDatePack && typeof inferredDatePack === 'object') {
    if (typeof inferredDatePack.targetDate === 'number') inferredTargetDate = inferredDatePack.targetDate;
    if (typeof inferredDatePack.targetAllDay === 'boolean') inferredTargetAllDay = inferredDatePack.targetAllDay;
    if (typeof inferredDatePack.completeBy === 'number') inferredCompleteBy = inferredDatePack.completeBy;
    if (typeof inferredDatePack.completeByAllDay === 'boolean') inferredCompleteByAllDay = inferredDatePack.completeByAllDay;
  }

  // DELETE
  if (instr.action === 'delete') {
    var parentRef = getParentRefLocal(updated[level], path);
    if (parentRef && parentRef.arr && parentRef.index >= 0 && parentRef.index < parentRef.arr.length) {
      parentRef.arr.splice(parentRef.index, 1);
    }
    return updated;
  }

  // COMPLETE
  if (instr.action === 'complete') {
    var nodeComplete = getNodeAtPath(updated[level], path);
    if (nodeComplete) nodeComplete.completed = true;
    return updated;
  }

  // EDIT (rename)
  if (instr.action === 'edit') {
    var nodeEdit = getNodeAtPath(updated[level], path);
    if (nodeEdit && typeof instr.text === 'string' && instr.text.trim()) {
      nodeEdit.text = instr.text.trim();
    }
    return updated;
  }

  // SET_TARGET
  if (instr.action === 'set_target') {
    var nodeTarget = getNodeAtPath(updated[level], path);
    if (nodeTarget) {
      nodeTarget.targetDate = instr.targetDate != null ? instr.targetDate : (inferredTargetDate != null ? inferredTargetDate : null);
      if (typeof instr.allDay === 'boolean') nodeTarget.targetAllDay = instr.allDay;
      else if (typeof inferredTargetAllDay === 'boolean') nodeTarget.targetAllDay = inferredTargetAllDay;
    }
    return updated;
  }

  if (instr.action === 'set_complete_by') {
    var nodeTarget2 = getNodeAtPath(updated[level], path);
    if (nodeTarget2) {
      nodeTarget2.completeBy = instr.completeBy != null ? instr.completeBy : (inferredCompleteBy != null ? inferredCompleteBy : null);
      if (typeof instr.allDay === 'boolean') nodeTarget2.completeByAllDay = instr.allDay;
      else if (typeof inferredCompleteByAllDay === 'boolean') nodeTarget2.completeByAllDay = inferredCompleteByAllDay;
    }
    return updated;
  }

  // Utility to build a new task node
  function makeNode(text) {
    return {
      text: text || 'New Task',
      timestamp: Date.now(),
      completed: false,
      steps: [],
      targetDate: instr.targetDate != null ? instr.targetDate : (inferredTargetDate != null ? inferredTargetDate : null),
      targetAllDay: typeof instr.allDay === 'boolean' ? instr.allDay : (typeof inferredTargetAllDay === 'boolean' ? inferredTargetAllDay : undefined),
      completeBy: instr.completeBy != null ? instr.completeBy : (inferredCompleteBy != null ? inferredCompleteBy : null),
      completeByAllDay: typeof instr.allDay === 'boolean' ? instr.allDay : (typeof inferredCompleteByAllDay === 'boolean' ? inferredCompleteByAllDay : undefined),
    };
  }

  // ADD
  if (instr.action === 'add') {
    // Add top-level thread
    if (instr.mode === 'thread') {
updated[level].push(makeNode(instr.text));
      return updated;
    }

    // Add child
    if (instr.mode === 'child') {
      var parentNode = getNodeAtPath(updated[level], path);
      if (!parentNode) return updated;
      parentNode.steps = parentNode.steps || [];
parentNode.steps.push(makeNode(instr.text));
      return updated;
    }

    // Add sibling
    if (instr.mode === 'sibling') {
      var parentRef2 = getParentRefLocal(updated[level], path);
      if (!parentRef2) return updated;
      parentRef2.arr.splice(parentRef2.index + 1, 0, makeNode(instr.text));
      return updated;
    }
  }

  return updated;
}

// ===== Helpers: string matching =====
function __norm(s) {
  return s ? String(s).trim().toLowerCase() : '';
}

function __findThreadIndexByTitle(arr, title) {
  if (!arr || !arr.length) return -1;
  var t = __norm(title);
  for (var i = 0; i < arr.length; i++) {
    if (__norm(arr[i] && arr[i].text) === t) return i;
  }
  return -1;
}

function __findAnyNodePathByTitle(state, title) {
  var t = __norm(title);
  var levels = ['baseline', 'execution', 'creative'];

  for (var li = 0; li < levels.length; li++) {
    var lvl = levels[li];
    var arr = state[lvl];
    if (!arr || !arr.length) continue;

    var stack = [];
    for (var i = 0; i < arr.length; i++) {
      stack.push({ level: lvl, path: [i], node: arr[i] });
    }

    while (stack.length) {
      var item = stack.pop();
      var level = item.level;
      var path = item.path;
      var node = item.node;

      if (__norm(node && node.text) === t) {
        return { level: level, path: path };
      }

      var kids = node && node.steps ? node.steps : [];
      for (var k = 0; k < kids.length; k++) {
        stack.push({
          level: level,
          path: path.concat([k]),
          node: kids[k],
        });
      }
    }
  }
  return null;
}

// ===== Core adapter from AI "instructions" to reducer operations =====
function adaptAIMagicToReducer(state, ins) {
  var out = [];
  var DEFAULT_LEVEL = 'execution';
  var safeState = state || { baseline: [], execution: [], creative: [] };

  if (!ins || !ins.action) return out;

  // --- EDIT / DELETE / COMPLETE / SET_TARGET ---
  if (
    ins.action === 'edit' ||
    ins.action === 'delete' ||
    ins.action === 'complete' ||
    ins.action === 'set_target' ||
     ins.action === 'set_complete_by'
  ) {
    var targetTitle = (ins.old_title || ins.title || '').trim();
    if (!targetTitle) return out;

    var baseAction = ins.action;
    var desiredText = baseAction === 'edit' && ins.title
      ? String(ins.title).trim()
      : null;

    var hit = __findAnyNodePathByTitle(safeState, targetTitle);
    if (hit) {
      var instr = {
        action: baseAction,
        level: hit.level,
        path: hit.path,
        mode: hit.path.length === 1 ? 'thread' : 'child',
      };
      if (desiredText) instr.text = desiredText;
      if (ins.targetDate != null) instr.targetDate = ins.targetDate;
    if (ins.completeBy != null) instr.completeBy = ins.completeBy;
      out.push(instr);
      return out;
    }

    // Fallback: try top-level threads in DEFAULT_LEVEL
    var ti = __findThreadIndexByTitle(safeState[DEFAULT_LEVEL], targetTitle);
    if (ti !== -1) {
      var instr2 = {
        action: baseAction,
        level: DEFAULT_LEVEL,
        path: [ti],
        mode: 'thread',
      };
      if (desiredText) instr2.text = desiredText;
      if (ins.targetDate != null) instr2.targetDate = ins.targetDate;
      if (ins.completeBy != null) instr2.completeBy = ins.completeBy;
      out.push(instr2);
    }

    return out;
  }

  // --- ADD ---
  if (ins.action === 'add') {
    // If model says "thread" but we have a parent → treat as step
    if (ins.type === 'thread' && ins.parent_title) {
      ins = {
        action: ins.action,
        type: 'step',
        title: ins.title,
        parent_title: ins.parent_title,
        targetDate: ins.targetDate,
         completeBy: ins.completeBy,
      };
    }

    // Add top-level thread.
    if (ins.type === 'thread') {
      out.push({
        action: 'add',
        level: DEFAULT_LEVEL,
        path: [],
        mode: 'thread',
        text: ins.title,
        targetDate: ins.targetDate != null ? ins.targetDate : null,
      completeBy: ins.completeBy != null ? ins.completeBy : null,
        completeBy: ins.completeBy != null ? ins.completeBy : null,
      });
      return out;
    }

    // Add a direct child (step) under existing node or create parent thread.
    if (ins.type === 'step') {
      var parentHit = __findAnyNodePathByTitle(safeState, ins.parent_title);
      if (parentHit) {
        out.push({
          action: 'add',
          level: parentHit.level,
          path: parentHit.path,
          mode: 'child',
          text: ins.title,
          targetDate: ins.targetDate != null ? ins.targetDate : null,
      completeBy: ins.completeBy != null ? ins.completeBy : null,
        completeBy: ins.completeBy != null ? ins.completeBy : null,
        });
        return out;
      }

      // Parent thread doesn't exist → create it, then attach the step.
      var ti2 = __findThreadIndexByTitle(safeState[DEFAULT_LEVEL], ins.parent_title);
      if (ti2 === -1) {
        out.push({
          action: 'add',
          level: DEFAULT_LEVEL,
          path: [],
          mode: 'thread',
          text: ins.parent_title || 'New',
        });
        out.push({
          action: 'add',
          level: DEFAULT_LEVEL,
          path: [safeState[DEFAULT_LEVEL].length],
          mode: 'child',
          text: ins.title,
          targetDate: ins.targetDate != null ? ins.targetDate : null,
      completeBy: ins.completeBy != null ? ins.completeBy : null,
        completeBy: ins.completeBy != null ? ins.completeBy : null,
        });
      } else {
        out.push({
          action: 'add',
          level: DEFAULT_LEVEL,
          path: [ti2],
          mode: 'child',
          text: ins.title,
          targetDate: ins.targetDate != null ? ins.targetDate : null,
      completeBy: ins.completeBy != null ? ins.completeBy : null,
        completeBy: ins.completeBy != null ? ins.completeBy : null,
        });
      }
      return out;
    }

    // Add substep under existing node.
    // Add substep under existing node.
if (ins.type === 'substep') {
  var parentHit2 = __findAnyNodePathByTitle(safeState, ins.parent_title);

  // Normal case: parent exists anywhere in tree
  if (parentHit2) {
    out.push({
      action: 'add',
      level: parentHit2.level,
      path: parentHit2.path,
      mode: 'child',
      text: ins.title,
      targetDate: ins.targetDate != null ? ins.targetDate : null,
      completeBy: ins.completeBy != null ? ins.completeBy : null,
        completeBy: ins.completeBy != null ? ins.completeBy : null,
    });
    return out;
  }

  // Fallback: try parent as a top-level thread in DEFAULT_LEVEL
  var ti3 = __findThreadIndexByTitle(safeState[DEFAULT_LEVEL], ins.parent_title);

  // If missing, create the parent thread first, then attach substep under it
  if (ti3 === -1) {
    out.push({
      action: 'add',
      level: DEFAULT_LEVEL,
      path: [],
      mode: 'thread',
      text: ins.parent_title || 'New',
      targetDate: ins.targetDate != null ? ins.targetDate : null,
        completeBy: ins.completeBy != null ? ins.completeBy : null,
    });

    // New thread will be appended at index = current length before add
    out.push({
      action: 'add',
      level: DEFAULT_LEVEL,
      path: [safeState[DEFAULT_LEVEL].length],
      mode: 'child',
      text: ins.title,
      targetDate: ins.targetDate != null ? ins.targetDate : null,
      completeBy: ins.completeBy != null ? ins.completeBy : null,
        completeBy: ins.completeBy != null ? ins.completeBy : null,
    });

    return out;
  }

  // Parent thread exists, attach under it
  out.push({
    action: 'add',
    level: DEFAULT_LEVEL,
    path: [ti3],
    mode: 'child',
    text: ins.title,
    targetDate: ins.targetDate != null ? ins.targetDate : null,
      completeBy: ins.completeBy != null ? ins.completeBy : null,
        completeBy: ins.completeBy != null ? ins.completeBy : null,
  });

  return out;
}

  }

  // Anything else → nothing.
  return out;
}

export { adaptAIMagicToReducer, applyEditInstructionToThreads };