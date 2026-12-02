import {
  createContext,
  useContext,
  useMemo,
  useSyncExternalStore,
} from 'react';

// Session-owned memory. The controller belongs to the intent, not to its textarea.
export const CommentDrafts = createContext(null);
export function createDraftStore() {
  const entries = new Map();
  const detachedListeners = new Set();
  return {
    onDetachedConfirmation(callback) {
      detachedListeners.add(callback);
      return () => detachedListeners.delete(callback);
    },
    entry(key, comment) {
      if (!entries.has(key)) {
        let value = {
          text: comment?.content || '',
          modified: false,
          version: comment?.version,
          status: 'idle',
          snapshot: null,
          error: null,
          intent: null,
        };
        const listeners = new Set();
        const completions = new Set();
        const entry = {
          controller: null,
          get: () => value,
          set(patch) {
            value = { ...value, ...patch };
            for (const notify of listeners) notify();
          },
          onConfirmed(callback) {
            completions.add(callback);
            return () => completions.delete(callback);
          },
          confirm(recipeId) {
            if (!completions.size)
              for (const notify of detachedListeners) notify(recipeId);
            for (const callback of completions) callback();
          },
          subscribe(notify) {
            listeners.add(notify);
            return () => {
              listeners.delete(notify);
              queueMicrotask(() => entry.release());
            };
          },
          release() {
            if (
              entries.get(key) === this &&
              !listeners.size &&
              !this.controller &&
              value.status === 'idle' &&
              !value.modified
            )
              entries.delete(key);
          },
        };
        entries.set(key, entry);
      }
      return entries.get(key);
    },
    forgetRecipe(recipeId) {
      for (const [key, entry] of entries) {
        if (!key.startsWith(recipeId + '/')) continue;
        entry.controller?.abort();
        entries.delete(key);
      }
    },
    clear() {
      for (const entry of entries.values()) entry.controller?.abort();
      entries.clear();
    },
  };
}

export function useCommentDraft(recipeId, parentId, comment) {
  const shared = useContext(CommentDrafts);
  const store = useMemo(() => shared || createDraftStore(), [shared]);
  const key = [
    recipeId,
    comment ? 'edit' : parentId ? 'reply' : 'root',
    comment?.commentId || parentId || '',
  ].join('/');
  const entry = useMemo(() => store.entry(key, comment), [store, key]);
  const value = useSyncExternalStore(entry.subscribe, entry.get);
  return [entry, value];
}
