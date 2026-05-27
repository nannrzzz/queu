import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { HelpCircle, FileText, CheckSquare } from 'lucide-react';
import { Button } from '../ui/button';
import { Textarea } from '../ui/textarea';
import { track } from '../../lib/posthog';

type PrepQuickAddType = 'question' | 'note' | 'action';

export type PrepQuickAddHandle = {
  focusWithType: (type: PrepQuickAddType) => void;
};

type PrepQuickAddProps = {
  onSubmit: (type: PrepQuickAddType, text: string) => Promise<void> | void;
};

const PLACEHOLDERS: Record<PrepQuickAddType, string> = {
  question: 'Ask something the meeting should answer…',
  note: 'Capture a thought or context…',
  action: 'What needs to happen?',
};

const TYPE_OPTIONS: Array<{
  type: PrepQuickAddType;
  label: string;
  icon: typeof HelpCircle;
}> = [
  { type: 'question', label: 'Question', icon: HelpCircle },
  { type: 'note', label: 'Note', icon: FileText },
  { type: 'action', label: 'Action Item', icon: CheckSquare },
];

export const PrepQuickAdd = forwardRef<PrepQuickAddHandle, PrepQuickAddProps>(function PrepQuickAdd({ onSubmit }, ref) {
  const [type, setType] = useState<PrepQuickAddType>('question');
  const [text, setText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useImperativeHandle(ref, () => ({
    focusWithType: (nextType: PrepQuickAddType) => {
      setType(nextType);
      requestAnimationFrame(() => textareaRef.current?.focus());
    },
  }), []);

  const handleSubmit = async () => {
    const value = text.trim();
    if (!value || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await onSubmit(type, value);
      setText('');
      track('prep_item_added', { type, surface: 'quick_add' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full rounded-xl border border-border bg-card p-4 space-y-3">
      <div className="flex flex-wrap gap-2">
        {TYPE_OPTIONS.map((option) => {
          const Icon = option.icon;
          const active = type === option.type;
          return (
            <button
              key={option.type}
              type="button"
              onClick={() => setType(option.type)}
              className={`inline-flex items-center gap-2 rounded-md border px-3 h-9 text-sm font-medium transition-colors ${
                active
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-background border-border text-muted-foreground hover:bg-muted'
              }`}
            >
              <Icon className="w-4 h-4" />
              {option.label}
            </button>
          );
        })}
      </div>

      <Textarea
        ref={textareaRef}
        value={text}
        rows={3}
        placeholder={PLACEHOLDERS[type]}
        className="resize-none text-sm"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void handleSubmit();
          }
        }}
      />

      <div className="flex justify-end">
        <Button size="sm" onClick={() => void handleSubmit()} disabled={!text.trim() || isSubmitting}>
          {isSubmitting ? 'Adding…' : 'Submit'}
        </Button>
      </div>
    </div>
  );
});
