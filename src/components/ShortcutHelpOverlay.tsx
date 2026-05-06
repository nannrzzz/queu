import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';

interface ShortcutHelpOverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function ShortcutKey({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex items-center justify-center rounded border border-border bg-muted px-1.5 py-0.5 text-xs font-mono text-foreground min-w-[1.5rem]">
      {children}
    </kbd>
  );
}

function ShortcutRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 text-sm">
      <span className="text-foreground">{label}</span>
      <div className="flex items-center gap-1.5">{children}</div>
    </div>
  );
}

function ShortcutSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <h3 className="text-sm font-medium text-muted-foreground mb-2">{title}</h3>
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}

export function ShortcutHelpOverlay({ open, onOpenChange }: ShortcutHelpOverlayProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <ShortcutSection title="Global">
            <ShortcutRow label="Open command palette">
              <ShortcutKey>⌘K</ShortcutKey>
              <span className="text-xs text-muted-foreground">/</span>
              <ShortcutKey>Ctrl K</ShortcutKey>
            </ShortcutRow>
            <ShortcutRow label="Show this help">
              <ShortcutKey>?</ShortcutKey>
            </ShortcutRow>
            <ShortcutRow label="Focus search">
              <ShortcutKey>/</ShortcutKey>
            </ShortcutRow>
          </ShortcutSection>

          <ShortcutSection title="Quick actions">
            <ShortcutRow label="New task">
              <ShortcutKey>n</ShortcutKey>
            </ShortcutRow>
            <ShortcutRow label="New meeting">
              <ShortcutKey>m</ShortcutKey>
            </ShortcutRow>
          </ShortcutSection>

          <ShortcutSection title="Press g, then…">
            <ShortcutRow label="Home">
              <ShortcutKey>g</ShortcutKey>
              <ShortcutKey>h</ShortcutKey>
            </ShortcutRow>
            <ShortcutRow label="Calendar">
              <ShortcutKey>g</ShortcutKey>
              <ShortcutKey>c</ShortcutKey>
            </ShortcutRow>
            <ShortcutRow label="Projects">
              <ShortcutKey>g</ShortcutKey>
              <ShortcutKey>p</ShortcutKey>
            </ShortcutRow>
            <ShortcutRow label="All Tasks">
              <ShortcutKey>g</ShortcutKey>
              <ShortcutKey>t</ShortcutKey>
            </ShortcutRow>
            <ShortcutRow label="Notes">
              <ShortcutKey>g</ShortcutKey>
              <ShortcutKey>n</ShortcutKey>
            </ShortcutRow>
            <ShortcutRow label="Friends">
              <ShortcutKey>g</ShortcutKey>
              <ShortcutKey>f</ShortcutKey>
            </ShortcutRow>
            <ShortcutRow label="Settings">
              <ShortcutKey>g</ShortcutKey>
              <ShortcutKey>s</ShortcutKey>
            </ShortcutRow>
          </ShortcutSection>
        </div>
      </DialogContent>
    </Dialog>
  );
}
