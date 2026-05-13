import { Button } from '../ui/button';
import { DialogContent, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Textarea } from '../ui/textarea';
import type { Member } from './types';

interface Props {
  editingMember: Member | null;
  setEditingMember: (value: Member | null | ((prev: Member | null) => Member | null)) => void;
  onSave: () => void;
  onOpenChange: (open: boolean) => void;
}

export function EditMemberDialog({ editingMember, setEditingMember, onSave, onOpenChange }: Props) {
  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>Edit Member</DialogTitle>
      </DialogHeader>
      {editingMember && (
        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium mb-2 block">Name</label>
            <Input
              value={editingMember.name}
              onChange={(e) => setEditingMember({ ...editingMember, name: e.target.value })}
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block">Email</label>
            <Input
              value={editingMember.email}
              onChange={(e) => setEditingMember({ ...editingMember, email: e.target.value })}
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block">Status</label>
            <Select
              value={editingMember.status}
              onValueChange={(v) => setEditingMember({ ...editingMember, status: v as Member['status'] })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block">Private notes (only you can see)</label>
            <Textarea
              rows={3}
              placeholder="Notes about this person..."
              value={editingMember.private_notes ?? ''}
              onChange={(e) => setEditingMember({ ...editingMember, private_notes: e.target.value })}
            />
          </div>
          <div className="flex gap-2 pt-4">
            <Button onClick={onSave} className="flex-1">Save Changes</Button>
            <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          </div>
        </div>
      )}
    </DialogContent>
  );
}
