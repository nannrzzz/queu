import type { Editor } from '@tiptap/react';
import { Bold, Code, Heading1, Heading2, Heading3, Link as LinkIcon, List, ListOrdered, Minus, Quote, SquareCode, Strikethrough, CheckSquare, Italic } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface BlockDef {
  id: string;
  label: string;
  aliases?: string[];
  icon: LucideIcon;
  run: (editor: Editor) => void;
  isActive: (editor: Editor) => boolean;
}

const promptForLink = (editor: Editor) => {
  const prev = editor.getAttributes('link').href as string | undefined;
  const url = window.prompt('Link URL', prev ?? 'https://');
  if (url === null) return;
  if (url === '') {
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
    return;
  }
  editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
};

export const BLOCK_DEFS: BlockDef[] = [
  {
    id: 'heading1',
    label: 'Heading 1',
    aliases: ['h1', 'header', 'title'],
    icon: Heading1,
    run: (editor) => editor.chain().focus().toggleHeading({ level: 1 }).run(),
    isActive: (editor) => editor.isActive('heading', { level: 1 }),
  },
  {
    id: 'heading2',
    label: 'Heading 2',
    aliases: ['h2', 'subheader'],
    icon: Heading2,
    run: (editor) => editor.chain().focus().toggleHeading({ level: 2 }).run(),
    isActive: (editor) => editor.isActive('heading', { level: 2 }),
  },
  {
    id: 'heading3',
    label: 'Heading 3',
    aliases: ['h3'],
    icon: Heading3,
    run: (editor) => editor.chain().focus().toggleHeading({ level: 3 }).run(),
    isActive: (editor) => editor.isActive('heading', { level: 3 }),
  },
  {
    id: 'bulletList',
    label: 'Bullet List',
    aliases: ['ul', 'bullets', 'list'],
    icon: List,
    run: (editor) => editor.chain().focus().toggleBulletList().run(),
    isActive: (editor) => editor.isActive('bulletList'),
  },
  {
    id: 'orderedList',
    label: 'Numbered List',
    aliases: ['ol', 'numbered'],
    icon: ListOrdered,
    run: (editor) => editor.chain().focus().toggleOrderedList().run(),
    isActive: (editor) => editor.isActive('orderedList'),
  },
  {
    id: 'taskList',
    label: 'Task List',
    aliases: ['todo', 'checklist', 'check'],
    icon: CheckSquare,
    run: (editor) => editor.chain().focus().toggleTaskList().run(),
    isActive: (editor) => editor.isActive('taskList'),
  },
  {
    id: 'blockquote',
    label: 'Blockquote',
    aliases: ['quote', 'blockquote'],
    icon: Quote,
    run: (editor) => editor.chain().focus().toggleBlockquote().run(),
    isActive: (editor) => editor.isActive('blockquote'),
  },
  {
    id: 'codeBlock',
    label: 'Code Block',
    aliases: ['code', 'codeblock'],
    icon: SquareCode,
    run: (editor) => editor.chain().focus().toggleCodeBlock().run(),
    isActive: (editor) => editor.isActive('codeBlock'),
  },
  {
    id: 'horizontalRule',
    label: 'Divider',
    aliases: ['hr', 'divider', 'line', 'rule'],
    icon: Minus,
    run: (editor) => editor.chain().focus().setHorizontalRule().run(),
    isActive: (editor) => editor.isActive('horizontalRule'),
  },
  {
    id: 'bold',
    label: 'Bold',
    aliases: ['b', 'strong'],
    icon: Bold,
    run: (editor) => editor.chain().focus().toggleBold().run(),
    isActive: (editor) => editor.isActive('bold'),
  },
  {
    id: 'italic',
    label: 'Italic',
    aliases: ['i', 'em'],
    icon: Italic,
    run: (editor) => editor.chain().focus().toggleItalic().run(),
    isActive: (editor) => editor.isActive('italic'),
  },
  {
    id: 'strike',
    label: 'Strikethrough',
    aliases: ['strike', 's', 'del'],
    icon: Strikethrough,
    run: (editor) => editor.chain().focus().toggleStrike().run(),
    isActive: (editor) => editor.isActive('strike'),
  },
  {
    id: 'code',
    label: 'Inline Code',
    aliases: ['code', 'inline code'],
    icon: Code,
    run: (editor) => editor.chain().focus().toggleCode().run(),
    isActive: (editor) => editor.isActive('code'),
  },
  {
    id: 'link',
    label: 'Link',
    aliases: ['url', 'hyperlink'],
    icon: LinkIcon,
    run: promptForLink,
    isActive: (editor) => editor.isActive('link'),
  },
];

export const TOOLBAR_BLOCK_IDS = [
  'bold',
  'italic',
  'strike',
  'code',
  'heading1',
  'heading2',
  'heading3',
  'horizontalRule',
  'bulletList',
  'orderedList',
  'taskList',
  'blockquote',
  'link',
] as const;
