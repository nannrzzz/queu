import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { User } from './types';
import { createScopedStorage } from '@/lib/clientStateScope';

const DEFAULT_USER: User = {
  id: '',
  name: '',
  email: '',
  avatar: '',
};

interface UserStore {
  user: User;
  setUser: (user: Partial<User>) => void;
}

export const useUserStore = create<UserStore>()(
  persist(
    (set) => ({
      user: DEFAULT_USER,
      setUser: (updates) =>
        set((state) => ({ user: { ...state.user, ...updates } })),
    }),
    {
      name: 'queu-user',
      version: 1,
      storage: createJSONStorage(() => createScopedStorage('queu-user')),
      skipHydration: true,
    }
  )
);
