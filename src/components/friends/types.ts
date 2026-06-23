export interface Member {
  id: string;
  user_id?: string | null;
  name: string;
  email: string;
  avatar: string | null;
  status: 'active' | 'inactive' | 'pending';
  role: 'owner' | 'admin' | 'member';
  joined_at: string;
  groups: string[];
  projects: string[];
  private_notes: string | null;
}

export interface Group {
  id: string;
  name: string;
  color: string;
  description: string | null;
}

export interface ProjectOption {
  id: string;
  name: string;
  color: string;
}

export interface DbMember {
  id: string;
  user_id?: string | null;
  name: string;
  email: string;
  avatar: string | null;
  status: 'active' | 'inactive' | 'pending';
  role: 'owner' | 'admin' | 'member';
  joined_at: string;
  private_notes: string | null;
}

export interface DbGroup {
  id: string;
  name: string;
  color: string;
  description: string | null;
}

export interface DbMemberGroup {
  member_id: string;
  group_id: string;
}
