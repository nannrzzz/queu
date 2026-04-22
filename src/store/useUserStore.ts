import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { User } from './types';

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
    { name: 'queu-user', version: 1 }
  )
);
