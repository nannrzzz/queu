import { Button } from '../ui/button';
import { DialogContent, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import type { Group } from './types';

interface Props {
  editingGroup: Group | null;
  setEditingGroup: (value: Group | null | ((prev: Group | null) => Group | null)) => void;
  onSave: () => void;
  onOpenChange: (open: boolean) => void;
  colorOptions: string[];
}

export function EditGroupDialog({ editingGroup, setEditingGroup, onSave, onOpenChange, colorOptions }: Props) {
  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>Edit Group</DialogTitle>
      </DialogHeader>
      {editingGroup && (
        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium mb-2 block">Group Name</label>
            <Input
              value={editingGroup.name}
              onChange={(e) => setEditingGroup({ ...editingGroup, name: e.target.value })}
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block">Description</label>
            <Input
              value={editingGroup.description ?? ''}
              onChange={(e) => setEditingGroup({ ...editingGroup, description: e.target.value })}
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block">Color</label>
            <div className="flex flex-wrap gap-2">
              {colorOptions.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={`w-8 h-8 ${color} rounded-full border-2 ${editingGroup.color === color ? 'border-foreground' : 'border-border'}`}
                  onClick={() => setEditingGroup({ ...editingGroup, color })}
                />
              ))}
            </div>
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
