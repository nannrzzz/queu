/**
 * NoteDrawer — bottom-sheet style note editor with basic markdown toolbar.
 * Works on mobile (slides up from bottom) and desktop (centered modal fallback).
 *
 * Toolbar actions: Bold, Italic, Bullet list, Numbered list
 * Notes are saved as plain text with markdown markers (**bold**, _italic_, - bullet)
 * Use renderNoteContent() to display saved notes with formatting.
 */

import { useRef, useEffect, type RefObject } from "react";
import { X, Bold, Italic, List, ListOrdered } from "lucide-react";
import { Button } from "./button";

// ─── Toolbar helper — wraps selection or inserts at cursor ───────────────────

function applyFormat(
  ref: RefObject<HTMLTextAreaElement | null>,
  onChange: (val: string) => void,
  type: "bold" | "italic" | "bullet" | "numbered"
) {
  const el = ref.current;
  if (!el) return;
  const start = el.selectionStart;
  const end = el.selectionEnd;
  const val = el.value;
  const selected = val.slice(start, end);
  let newVal = val;
  let newStart = start;
  let newEnd = end;

  if (type === "bold") {
    newVal = val.slice(0, start) + `**${selected}**` + val.slice(end);
    newStart = start + 2;
    newEnd = end + 2;
  } else if (type === "italic") {
    newVal = val.slice(0, start) + `_${selected}_` + val.slice(end);
    newStart = start + 1;
    newEnd = end + 1;
  } else if (type === "bullet") {
    // Insert `- ` at the start of the current line
    const lineStart = val.lastIndexOf("\n", start - 1) + 1;
    const lineAlreadyBulleted = val.slice(lineStart).startsWith("- ");
    if (lineAlreadyBulleted) {
      newVal = val.slice(0, lineStart) + val.slice(lineStart + 2);
      newStart = Math.max(lineStart, start - 2);
      newEnd = Math.max(lineStart, end - 2);
    } else {
      newVal = val.slice(0, lineStart) + "- " + val.slice(lineStart);
      newStart = start + 2;
      newEnd = end + 2;
    }
  } else if (type === "numbered") {
    const lineStart = val.lastIndexOf("\n", start - 1) + 1;
    const lineAlreadyNumbered = /^\d+\. /.test(val.slice(lineStart));
    if (lineAlreadyNumbered) {
      const match = val.slice(lineStart).match(/^\d+\. /);
      const len = match ? match[0].length : 3;
      newVal = val.slice(0, lineStart) + val.slice(lineStart + len);
      newStart = Math.max(lineStart, start - len);
      newEnd = Math.max(lineStart, end - len);
    } else {
      newVal = val.slice(0, lineStart) + "1. " + val.slice(lineStart);
      newStart = start + 3;
      newEnd = end + 3;
    }
  }

  onChange(newVal);
  // Restore selection after React re-render
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(newStart, newEnd);
  });
}

// ─── Inline markdown renderer ────────────────────────────────────────────────

export function renderNoteContent(text: string) {
  if (!text) return null;
  return (
    <div className="text-sm text-foreground/80 leading-relaxed space-y-1">
      {text.split("\n").map((line, i) => {
        // Bullet list line
        if (line.startsWith("- ") || line.startsWith("• ")) {
          const content = line.replace(/^[-•] /, "");
          return (
            <div key={i} className="flex gap-2">
              <span className="mt-0.5 text-muted-foreground/60 flex-shrink-0">•</span>
              <span>{renderInline(content)}</span>
            </div>
          );
        }
        // Numbered list line
        if (/^\d+\. /.test(line)) {
          const match = line.match(/^(\d+)\. (.*)$/);
          if (match) {
            return (
              <div key={i} className="flex gap-2">
                <span className="mt-0.5 text-muted-foreground/60 flex-shrink-0 w-5 text-right flex-none">{match[1]}.</span>
                <span>{renderInline(match[2])}</span>
              </div>
            );
          }
        }
        // Empty line → spacer
        if (!line.trim()) return <div key={i} className="h-1" />;
        // Normal line
        return <p key={i}>{renderInline(line)}</p>;
      })}
    </div>
  );
}

function renderInline(text: string) {
  // Split on **bold** and _italic_ markers
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*(.+?)\*\*|_(.+?)_)/g;
  let last = 0;
  let match;
  let key = 0;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    if (match[0].startsWith("**")) {
      parts.push(<strong key={key++} className="font-semibold text-foreground">{match[2]}</strong>);
    } else {
      parts.push(<em key={key++} className="italic">{match[3]}</em>);
    }
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts.length > 0 ? parts : text;
}

// ─── NoteDrawer component ────────────────────────────────────────────────────

interface NoteDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  placeholder?: string;
  value: string;
  onChange: (val: string) => void;
  onSave: () => void | Promise<void>;
  saving?: boolean;
}

export function NoteDrawer({
  open,
  onOpenChange,
  title = "Add Note",
  placeholder = "Write your notes here…",
  value,
  onChange,
  onSave,
  saving = false,
}: NoteDrawerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Focus textarea when drawer opens
  useEffect(() => {
    if (open) {
      setTimeout(() => textareaRef.current?.focus(), 100);
    }
  }, [open]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onOpenChange]);

  if (!open) return null;

  const handleSave = async () => {
    await onSave();
  };

  const fmt = (type: "bold" | "italic" | "bullet" | "numbered") =>
    applyFormat(textareaRef as RefObject<HTMLTextAreaElement>, onChange, type);

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm"
        onClick={() => onOpenChange(false)}
      />

      {/* Drawer — slides up from bottom on mobile, centered on desktop */}
      <div className="fixed z-50 inset-x-0 bottom-0 md:inset-0 md:flex md:items-center md:justify-center md:p-4">
        <div
          className="
            bg-card border border-border rounded-t-2xl md:rounded-2xl shadow-2xl
            flex flex-col
            w-full md:max-w-2xl
            h-[85dvh] md:h-auto md:max-h-[80vh]
          "
          onClick={(e) => e.stopPropagation()}
        >
          {/* Drag handle (mobile only) */}
          <div className="flex justify-center pt-3 pb-1 md:hidden">
            <div className="w-10 h-1 rounded-full bg-border" />
          </div>

          {/* Header */}
          <div className="flex items-center justify-between px-5 py-3 border-b border-border flex-shrink-0">
            <h2 className="font-semibold text-foreground">{title}</h2>
            <button
              onClick={() => onOpenChange(false)}
              className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Formatting toolbar */}
          <div className="flex items-center gap-1 px-4 py-2 border-b border-border/50 bg-muted/20 flex-shrink-0">
            <button
              type="button"
              onMouseDown={(e) => { e.preventDefault(); fmt("bold"); }}
              className="inline-flex items-center justify-center w-8 h-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors font-bold text-sm"
              title="Bold (wrap selection in **)"
            >
              B
            </button>
            <button
              type="button"
              onMouseDown={(e) => { e.preventDefault(); fmt("italic"); }}
              className="inline-flex items-center justify-center w-8 h-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors italic text-sm"
              title="Italic (wrap selection in _)"
            >
              I
            </button>
            <div className="w-px h-5 bg-border mx-1" />
            <button
              type="button"
              onMouseDown={(e) => { e.preventDefault(); fmt("bullet"); }}
              className="inline-flex items-center justify-center w-8 h-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              title="Bullet list"
            >
              <List className="w-4 h-4" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => { e.preventDefault(); fmt("numbered"); }}
              className="inline-flex items-center justify-center w-8 h-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              title="Numbered list"
            >
              <ListOrdered className="w-4 h-4" />
            </button>
            <div className="ml-auto text-xs text-muted-foreground/40 hidden sm:block">
              **bold** · _italic_ · - bullet
            </div>
          </div>

          {/* Textarea — fills remaining height */}
          <div className="flex-1 overflow-hidden px-5 py-4">
            <textarea
              ref={textareaRef}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              placeholder={placeholder}
              className="
                w-full h-full
                bg-transparent text-sm text-foreground
                placeholder:text-muted-foreground/40
                resize-none outline-none
                leading-relaxed
              "
            />
          </div>

          {/* Footer actions */}
          <div className="flex gap-3 px-5 py-4 border-t border-border/50 flex-shrink-0">
            <Button
              className="flex-1"
              onClick={() => void handleSave()}
              disabled={!value.trim() || saving}
            >
              {saving ? (
                <span className="flex items-center gap-2">
                  <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Saving…
                </span>
              ) : "Save"}
            </Button>
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancel
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
