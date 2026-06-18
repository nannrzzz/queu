import { ClerkNative, type ClerkUser } from '@trainon-inc/capacitor-clerk-native';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { setSupabaseToken } from './supabase';

interface NativeAuthContextValue {
  isLoaded: boolean;
  isSignedIn: boolean;
  user: ClerkUser | null;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  getToken: () => Promise<string | null>;
}

const NativeAuthContext = createContext<NativeAuthContextValue>({
  isLoaded: false,
  isSignedIn: false,
  user: null,
  signInWithPassword: async () => {},
  signOut: async () => {},
  getToken: async () => null,
});

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;

export function NativeAuthProvider({ children }: { children: ReactNode }) {
  const [isLoaded, setIsLoaded] = useState(false);
  const [user, setUser] = useState<ClerkUser | null>(null);

  const getToken = useCallback(async (): Promise<string | null> => {
    const { token } = await ClerkNative.getToken();
    return token;
  }, []);

  const signInWithPassword = useCallback(async (email: string, password: string) => {
    const { user: nextUser } = await ClerkNative.signInWithPassword({ email, password });
    setUser(nextUser);

    const token = await getToken();
    setSupabaseToken(token);
  }, [getToken]);

  const signOut = useCallback(async () => {
    await ClerkNative.signOut();
    setUser(null);
    setSupabaseToken(null);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      try {
        if (!PUBLISHABLE_KEY) {
          throw new Error('Missing VITE_CLERK_PUBLISHABLE_KEY');
        }

        await ClerkNative.configure({ publishableKey: PUBLISHABLE_KEY });
        const { user: loadedUser } = await ClerkNative.load();

        if (cancelled) return;

        setUser(loadedUser);
        if (loadedUser) {
          const token = await getToken();
          if (!cancelled) setSupabaseToken(token);
        } else {
          setSupabaseToken(null);
        }
      } catch (err) {
        console.error('[NativeAuth] Failed to initialize native auth:', err);
        if (!cancelled) {
          setUser(null);
          setSupabaseToken(null);
        }
      } finally {
        if (!cancelled) setIsLoaded(true);
      }
    };

    void init();

    return () => {
      cancelled = true;
    };
  }, [getToken]);

  useEffect(() => {
    if (!user) {
      setSupabaseToken(null);
      return;
    }

    const interval = window.setInterval(() => {
      void ClerkNative.refreshSession()
        .then(({ token }) => {
          if (token) setSupabaseToken(token);
        })
        .catch((err: unknown) => {
          console.error('[NativeAuth] Failed to refresh session token:', err);
        });
    }, 50_000);

    return () => {
      window.clearInterval(interval);
    };
  }, [user]);

  const value = useMemo<NativeAuthContextValue>(
    () => ({
      isLoaded,
      isSignedIn: !!user,
      user,
      signInWithPassword,
      signOut,
      getToken,
    }),
    [getToken, isLoaded, signInWithPassword, signOut, user]
  );

  return <NativeAuthContext.Provider value={value}>{children}</NativeAuthContext.Provider>;
}

export function useNativeAuth(): NativeAuthContextValue {
  return useContext(NativeAuthContext);
}
