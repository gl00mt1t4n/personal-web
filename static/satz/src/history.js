function defaultClone(value) {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value));
}

export function createHistory(limit = 30, cloneFn = defaultClone) {
  const maxEntries = Math.max(1, Math.floor(limit) || 30);
  const undoStack = [];
  const redoStack = [];

  return {
    push(snapshot) {
      undoStack.push(cloneFn(snapshot));
      if (undoStack.length > maxEntries) {
        undoStack.shift();
      }
      redoStack.length = 0;
    },

    undo(currentState) {
      if (!undoStack.length) return null;
      redoStack.push(cloneFn(currentState));
      if (redoStack.length > maxEntries) {
        redoStack.shift();
      }
      return cloneFn(undoStack.pop());
    },

    redo(currentState) {
      if (!redoStack.length) return null;
      undoStack.push(cloneFn(currentState));
      if (undoStack.length > maxEntries) {
        undoStack.shift();
      }
      return cloneFn(redoStack.pop());
    },

    canUndo() {
      return undoStack.length > 0;
    },

    canRedo() {
      return redoStack.length > 0;
    },

    clear() {
      undoStack.length = 0;
      redoStack.length = 0;
    },
  };
}
