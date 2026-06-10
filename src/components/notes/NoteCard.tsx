import { useMemo, useState } from 'react';
import { CheckSquare, ChevronDown, ChevronRight, Edit, FileText, FolderOpen, Pin, PinOff, Square, Trash2 } from 'lucide-react';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { VisibilityBadge } from './VisibilityBadge';
import type { Note } from './types';
import { relativeShort } from '@/lib/relativeTime';
import { renderLightMarkdown } from '@/lib/lightMarkdown';
import { sanitizeNoteHtml } from '@/lib/sanitizeHtml';

function isHtmlContent(s: string): boolean {
  return /<\w+[^>]*>/.test(s);
}

interface NoteCardProps {
  note: Note;
  onEdit: (note: Note) => void;
  onDelete: (id: string) => void;
  onTogglePin?: (id: string, pinned: boolean) => void;
  sharedByName?: string | null;
  projectName?: string | null;
  bulkMode?: boolean;
  selected?: boolean;
  onToggleSelect?: (id: string) => void;
}

export function NoteCard({ note, onEdit, onDelete, onTogglePin, sharedByName, projectName, bulkMode = false, selected = false, onToggleSelect }: NoteCardProps) {
  const [expanded, setExpanded] = useState(false);
  const PREVIEW_LENGTH = 160;
  // Quinn Q-20260610-003 fix: memoize sanitized HTML so we don't re-run
  // DOMPurify on every render. Memo key is note.content; if the source HTML
  // changes we re-sanitize.
  const sanitizedHtml = useMemo(
    () => (isHtmlContent(note.content) ? sanitizeNoteHtml(note.content) : ''),
    [note.content]
  );
  const plainTextLength = isHtmlContent(note.content)
    ? note.content.replace(/<[^>]+>/g, '').length
    : note.content.length;
  const isLong = plainTextLength > PREVIEW_LENGTH;
  const handleCardClick = bulkMode && onToggleSelect ? () => onToggleSelect(note.id) : undefined;

  return (
    <Card
      className={`p-4 bg-card group ${note.is_pinned ? 'ring-1 ring-primary/30' : ''} ${bulkMode ? 'cursor-pointer' : ''} ${selected ? 'ring-2 ring-primary' : ''}`}
      onClick={handleCardClick}
    >
      <div className="flex items-start justify-between gap-3 mb-2">
        {bulkMode && onToggleSelect ? (
          <div className="flex items-start gap-2 flex-1 min-w-0">
            {selected ? <CheckSquare className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" /> : <Square className="w-4 h-4 text-muted-foreground/50 flex-shrink-0 mt-0.5" />}
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <FileText className="w-4 h-4 text-blue-400 flex-shrink-0" />
              <h3 className="font-medium text-foreground truncate">{note.title}</h3>
              {projectName && <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-blue-500/10 text-blue-500 border border-blue-500/20"><FolderOpen className="w-2.5 h-2.5" />{projectName}</span>}
              {note.category && <Badge variant="outline" className="text-[10px] px-1.5 py-0">{note.category}</Badge>}
              {note.is_pinned && <Pin className="w-3 h-3 text-primary flex-shrink-0" />}
              <VisibilityBadge note={note} />
              {sharedByName && <span className="text-[10px] text-muted-foreground/70 whitespace-nowrap">from {sharedByName}</span>}
            </div>
          </div>
        ) : (
          <button
            className="flex items-center gap-2 flex-1 min-w-0 text-left"
            onClick={() => setExpanded((e) => !e)}
          >
            <FileText className="w-4 h-4 text-blue-400 flex-shrink-0" />
            <h3 className="font-medium text-foreground truncate">{note.title}</h3>
            {projectName && <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-blue-500/10 text-blue-500 border border-blue-500/20"><FolderOpen className="w-2.5 h-2.5" />{projectName}</span>}
            {note.category && <Badge variant="outline" className="text-[10px] px-1.5 py-0">{note.category}</Badge>}
            <VisibilityBadge note={note} />
            {note.is_pinned && <Pin className="w-3 h-3 text-primary flex-shrink-0" />}
            {sharedByName && <span className="text-[10px] text-muted-foreground/70 whitespace-nowrap">from {sharedByName}</span>}
            {isLong && (
              expanded
                ? <ChevronDown className="w-4 h-4 text-muted-foreground/60 flex-shrink-0" />
                : <ChevronRight className="w-4 h-4 text-muted-foreground/60 flex-shrink-0" />
            )}
          </button>
        )}
        {!bulkMode && (
          <div className="flex items-center gap-1 flex-shrink-0 opacity-60 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
            <button
              onClick={() => onEdit(note)}
              className="p-1.5 rounded text-muted-foreground/40 hover:text-muted-foreground hover:bg-muted transition-colors"
              title="Edit"
            >
              <Edit className="w-3.5 h-3.5" />
            </button>
            {onTogglePin && (
              <button
                onClick={() => onTogglePin(note.id, !note.is_pinned)}
                className={`p-1.5 rounded transition-colors ${
                  note.is_pinned ? 'text-primary hover:bg-primary/10' : 'text-muted-foreground/40 hover:text-primary hover:bg-primary/10'
                }`}
                title={note.is_pinned ? 'Unpin' : 'Pin to top'}
              >
                {note.is_pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
              </button>
            )}
            <button
              onClick={() => onDelete(note.id)}
              className="p-1.5 rounded text-muted-foreground/40 hover:text-red-500 hover:bg-red-50 transition-colors"
              title="Delete"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {note.content && (
        isHtmlContent(note.content) ? (
          <div
            className={`prose prose-sm dark:prose-invert max-w-none text-muted-foreground leading-relaxed [&_p]:my-1 [&_h1]:text-base [&_h1]:my-2 [&_h2]:text-sm [&_h2]:my-2 [&_ul]:my-1 [&_ol]:my-1 [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-2 [&_blockquote]:italic ${!expanded && isLong ? 'line-clamp-4' : ''}`}
            // Quinn Q-20260610-003 / Q-20260609-002 / Q-20260528-003: sanitize
            // before dangerouslySetInnerHTML. note_shares distributes notes
            // cross-user; without this an attacker stores XSS in their own
            // note, shares it, and the victim's session/JWT is at risk.
            dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
          />
        ) : (
          <div className="text-sm text-muted-foreground leading-relaxed space-y-1">
            {bulkMode || expanded || !isLong
              ? renderLightMarkdown(note.content)
              : renderLightMarkdown(note.content.slice(0, PREVIEW_LENGTH) + '…')}
          </div>
        )
      )}

      {!bulkMode && isLong && (
        <button
          onClick={() => setExpanded((e) => !e)}
          className="text-xs text-primary hover:underline mt-1"
        >
          {expanded ? 'Show less' : 'Show more'}
        </button>
      )}

      <div className="mt-3 text-[10px] text-muted-foreground/60">
        Updated {relativeShort(note.updated_at)}
      </div>
    </Card>
  );
}
