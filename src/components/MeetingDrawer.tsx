import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { MeetingView } from './MeetingView';
import { useUIStore } from '@/store/useUIStore';

export function MeetingDrawer() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const meetingDrawerId = useUIStore((s) => s.meetingDrawerId);
  const closeMeeting = useUIStore((s) => s.closeMeeting);
  const open = meetingDrawerId != null;
  const previousPathnameRef = useRef(pathname);
  const [entered, setEntered] = useState(false);

  // Slide-in on open (plugin-free: built-in Tailwind transforms + a mount flag).
  useEffect(() => {
    if (!open) {
      setEntered(false);
      return;
    }
    const raf = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    if (!open) {
      previousPathnameRef.current = pathname;
      return;
    }

    if (previousPathnameRef.current !== pathname) {
      closeMeeting();
    }

    previousPathnameRef.current = pathname;
  }, [open, pathname, closeMeeting]);

  useEffect(() => {
    if (!open) return;

    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMeeting();
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, closeMeeting]);

  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  const handleViewTasks = useCallback(() => {
    if (!meetingDrawerId) return;
    navigate(`/todo-list/${encodeURIComponent(meetingDrawerId)}`);
  }, [navigate, meetingDrawerId]);

  if (!meetingDrawerId) return null;

  return createPortal(
    <div className="fixed inset-0 z-[90] flex">
      <div
        className={`absolute inset-0 bg-black/40 backdrop-blur-sm transition-opacity duration-300 ${entered ? 'opacity-100' : 'opacity-0'}`}
        onClick={closeMeeting}
      />
      <div
        className={`relative ml-auto h-full w-full sm:max-w-2xl border-l border-border bg-background shadow-2xl overflow-y-auto transform transition-transform duration-300 ease-out ${entered ? 'translate-x-0' : 'translate-x-full'}`}
        role="dialog"
        aria-modal="true"
        aria-label="Meeting details"
        onClick={(event) => event.stopPropagation()}
      >
        <MeetingView
          meetingId={meetingDrawerId}
          onBack={closeMeeting}
          onViewTasks={handleViewTasks}
        />
      </div>
    </div>,
    document.body
  );
}
