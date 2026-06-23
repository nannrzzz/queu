import { useEffect, useRef } from 'react';

export interface ShortcutHandlers {
  onOpenShortcutHelp: () => void;
  onNewTask: () => void;
  onNewMeeting: () => void;
  onFocusSearch: () => void;
  onNavigate: (screen: string) => void;
}

const NAVIGATION_KEYS: Record<string, string> = {
  h: 'home',
  c: 'calendar',
  p: 'projects',
  t: 'tasks',
  n: 'notes',
  f: 'members',
  s: 'settings',
};

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  if (target.getAttribute('role') === 'combobox') return true;
  return false;
}

export function useGlobalShortcuts(handlers: ShortcutHandlers): void {
  const handlersRef = useRef(handlers);
  const pendingPrefixRef = useRef<'g' | null>(null);
  const prefixTimerRef = useRef<number | null>(null);

  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);

  useEffect(() => {
    const clearPrefix = () => {
      pendingPrefixRef.current = null;
      if (prefixTimerRef.current !== null) {
        window.clearTimeout(prefixTimerRef.current);
        prefixTimerRef.current = null;
      }
    };

    const startPrefixTimer = () => {
      if (prefixTimerRef.current !== null) {
        window.clearTimeout(prefixTimerRef.current);
      }
      prefixTimerRef.current = window.setTimeout(() => {
        pendingPrefixRef.current = null;
        prefixTimerRef.current = null;
      }, 1500);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.toLowerCase();

      if (pendingPrefixRef.current === 'g') {
        e.preventDefault();
        const targetScreen = NAVIGATION_KEYS[key];
        clearPrefix();
        if (targetScreen) {
          handlersRef.current.onNavigate(targetScreen);
        }
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        handlersRef.current.onOpenShortcutHelp();
        return;
      }

      if (key === 'n') {
        e.preventDefault();
        handlersRef.current.onNewTask();
        return;
      }

      if (key === 'm') {
        e.preventDefault();
        handlersRef.current.onNewMeeting();
        return;
      }

      if (key === '/') {
        e.preventDefault();
        handlersRef.current.onFocusSearch();
        return;
      }

      if (key === 'g') {
        e.preventDefault();
        pendingPrefixRef.current = 'g';
        startPrefixTimer();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (prefixTimerRef.current !== null) {
        window.clearTimeout(prefixTimerRef.current);
        prefixTimerRef.current = null;
      }
      pendingPrefixRef.current = null;
    };
  }, []);
}
