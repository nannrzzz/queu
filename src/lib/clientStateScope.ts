let persistedClientUserId = '';

type StorageLike = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};

export function setPersistedClientUserId(userId: string) {
  persistedClientUserId = userId;
}

export function getPersistedClientUserId() {
  return persistedClientUserId;
}

export function scopedClientKey(baseKey: string, userId = persistedClientUserId) {
  return userId ? `${baseKey}::${userId}` : baseKey;
}

export function createScopedStorage(baseKey: string): StorageLike {
  return {
    getItem: () => localStorage.getItem(scopedClientKey(baseKey)),
    setItem: (_, value) => localStorage.setItem(scopedClientKey(baseKey), value),
    removeItem: () => localStorage.removeItem(scopedClientKey(baseKey)),
  };
}

