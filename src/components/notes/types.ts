export type NoteType = 'note' | 'quick-copy';
export type NoteVisibility = 'private' | 'workspace' | 'shared';

export interface NoteShare {
  id: string;
  shared_type: 'member' | 'group';
  shared_with_id: string;
  name: string;
  color?: string;
}

export interface Note {
  id: string;
  type: NoteType;
  user_id?: string;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
  is_pinned?: boolean;
  visibility: NoteVisibility;
  project_id?: string | null;
  category?: string | null;
  meeting_id?: string | null;
  shares?: NoteShare[];
}

export interface WorkspaceMember {
  id: string;
  name: string;
  avatar: string | null;
  user_id?: string;
}

export interface WorkspaceGroup {
  id: string;
  name: string;
  color: string;
}
