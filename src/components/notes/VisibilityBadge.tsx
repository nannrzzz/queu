import { Globe, Users } from 'lucide-react';
import type { Note } from './types';

export function VisibilityBadge({ note }: { note: Note }) {
  if (note.visibility === 'private') return null;
  if (note.visibility === 'workspace') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-blue-500/10 text-blue-500 border border-blue-500/20">
        <Globe className="w-2.5 h-2.5" />Workspace
      </span>
    );
  }
  if (note.visibility === 'shared' && note.shares && note.shares.length > 0) {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-purple-500/10 text-purple-500 border border-purple-500/20">
        <Users className="w-2.5 h-2.5" />{note.shares.length} {note.shares.length === 1 ? 'person' : 'people'}
      </span>
    );
  }
  return null;
}
