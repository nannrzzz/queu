import { Button } from '../ui/button';
import { DialogContent, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  newGroupName: string;
  setNewGroupName: (value: string) => void;
  newGroupDescription: string;
  setNewGroupDescription: (value: string) => void;
  newGroupColor: string;
  setNewGroupColor: (value: string) => void;
  colorOptions: string[];
  onCreateGroup: () => void;
}

export function CreateGroupDialog({
  onOpenChange,
  newGroupName,
  setNewGroupName,
  newGroupDescription,
  setNewGroupDescription,
  newGroupColor,
  setNewGroupColor,
  colorOptions,
  onCreateGroup,
}: Props) {
  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>Create New Group</DialogTitle>
      </DialogHeader>
      <div className="space-y-4">
        <div>
          <label className="text-sm font-medium mb-2 block">Group Name</label>
          <Input
            placeholder="e.g., Marketing Team, Developers, etc."
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
          />
        </div>
        <div>
          <label className="text-sm font-medium mb-2 block">Description (Optional)</label>
          <Input
            placeholder="Brief description of the group's purpose"
            value={newGroupDescription}
            onChange={(e) => setNewGroupDescription(e.target.value)}
          />
        </div>
        <div>
          <label className="text-sm font-medium mb-2 block">Color</label>
          <div className="flex flex-wrap gap-2">
            {colorOptions.map((color) => (
              <button
                key={color}
                type="button"
                className={`w-8 h-8 ${color} rounded-full border-2 ${newGroupColor === color ? 'border-foreground' : 'border-border'}`}
                onClick={() => setNewGroupColor(color)}
              />
            ))}
          </div>
        </div>
        <div className="flex gap-2 pt-4">
          <Button onClick={onCreateGroup} className="flex-1">Create Group</Button>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
        </div>
      </div>
    </DialogContent>
  );
}
