import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { User } from './types';

const DEFAULT_USER: User = {
  id: '1',
  name: 'John Doe',
  email: 'john@example.com',
  avatar: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=40&h=40&fit=crop&crop=face',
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
