import { useState, useRef, useEffect, useCallback } from 'react';
import { ArrowLeft, Send, Bot, FileText, Plus, Menu } from 'lucide-react';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Input } from './ui/input';
import { Badge } from './ui/badge';
import { ai, type ChatMessage, type ChatContext } from '@/lib/api';
import { renderChatMarkdown } from '@/lib/chatMarkdown';
import { aiEnabledForWorkspace } from '@/lib/plan';
import { UpgradePrompt } from '@/components/billing/UpgradePrompt';
import { useUserStore } from '@/store/useUserStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

interface ProjectAIChatbotProps {
  onBack: () => void;
  context?: ChatContext;
}

const BASE_QUICK_ACTIONS = [
  { label: 'Next Action Items', prompt: 'What are my most important action items right now?' },
  { label: 'Summarize Tasks', prompt: 'Give me a quick summary of current task status across the team.' },
  { label: 'What am I missing?', prompt: 'Based on current tasks and meetings, what important things might I be missing or forgetting?' },
];

function getQuickActions(projectName?: string) {
  if (!projectName) return BASE_QUICK_ACTIONS;
  return [
    ...BASE_QUICK_ACTIONS,
    { label: `Blockers on ${projectName}`, prompt: `What tasks or issues are blocking progress on ${projectName}?` },
    { label: `Who's overdue on ${projectName}?`, prompt: `Which team members have overdue tasks on ${projectName}? What should happen next?` },
    { label: `${projectName} status`, prompt: `Give me a concise status update on ${projectName} — what's done, what's in progress, and what's at risk?` },
  ];
}

type ChatContextWithWorkspace = ChatContext & { workspaceId?: string };
type ConversationHistoryItem = { id: string; title: string | null; updated_at: string };

export function ProjectAIChatbot({ onBack, context }: ProjectAIChatbotProps) {
  const { user } = useUserStore();
  const { tasks } = useTaskStore();
  const { currentWorkspace } = useWorkspaceStore();
  const activeWorkspace = currentWorkspace();
  const GREETING: ChatMessage = {
    role: 'assistant',
    content: `Hey${user.name ? ' ' + user.name.split(' ')[0] : ''} 👋 I'm your Queu AI assistant. Ask me anything about your meetings, tasks, or what to prep for next.`,
  };

  const [messages, setMessages] = useState<ChatMessage[]>([GREETING]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [scope, setScope] = useState<'workspace' | 'account'>('workspace');
  const [history, setHistory] = useState<ConversationHistoryItem[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const buildContext = (): ChatContextWithWorkspace => ({
    ...context,
    workspaceId: activeWorkspace?.id,
    // Pass workspace name + description as project context so AI knows the user's goals
    project: context?.project ?? activeWorkspace?.name,
    meetingTitle: context?.meetingTitle,
    workspaceDescription: activeWorkspace?.description,
    tasks: tasks
      // Scope to active workspace
      .filter((t) => t.status !== 'completed' && (!t.workspaceId || t.workspaceId === activeWorkspace?.id))
      .slice(0, 15)
      .map((t) => `[${t.priority}] ${t.title} — due ${t.dueDate}`),
    userContext: {
      name: user.name,
      role: user.role,
      company: user.company,
      workStyle: user.workStyle,
    },
    currentDate: (() => {
      const now = new Date();
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    })(),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });

  const refreshHistory = useCallback(async () => {
    if (!activeWorkspace?.id) {
      setHistory([]);
      return;
    }

    try {
      const response = await ai.listConversations(activeWorkspace.id);
      setHistory(response.conversations);
    } catch (error) {
      console.error('[AI Chat] history refresh failed', error);
    }
  }, [activeWorkspace?.id]);

  useEffect(() => {
    void refreshHistory();
  }, [refreshHistory]);

  const resetToNewChat = () => {
    setMessages([GREETING]);
    setConversationId(null);
    setScope('workspace');
    setSidebarOpen(false);
    void refreshHistory();
  };

  const sendMessage = async (content: string) => {
    if (!content.trim() || isLoading) return;

    const userMsg: ChatMessage = { role: 'user', content };
    const updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages);
    setInput('');
    setIsLoading(true);

    try {
      const { reply, conversationId: savedConversationId } = await ai.chat(
        updatedMessages.filter((m) => m.role !== 'system'),
        buildContext(),
        conversationId ?? undefined,
        scope,
      );
      if (savedConversationId && !conversationId) {
        setConversationId(savedConversationId);
      }
      setMessages((prev) => [...prev, { role: 'assistant', content: reply }]);
      void refreshHistory();
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: '⚠️ AI is currently unavailable. Please try again in a moment. If it keeps failing, mention error code AI-CHAT when reporting the issue.',
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const openConversation = async (id: string) => {
    if (!activeWorkspace?.id) return;
    try {
      const conversation = await ai.getConversation(id, activeWorkspace.id);
      const restoredMessages: ChatMessage[] = conversation.messages.map((message) => ({
        role: message.role,
        content: message.content,
      }));
      setMessages(restoredMessages.length > 0 ? restoredMessages : [GREETING]);
      setConversationId(id);
      setScope(conversation.scope === 'account' ? 'account' : 'workspace');
      setSidebarOpen(false);
    } catch (error) {
      console.error('[AI Chat] load conversation failed', error);
    }
  };

  const handleRenameConversation = async (item: ConversationHistoryItem) => {
    if (!activeWorkspace?.id) return;
    const nextTitle = window.prompt('Rename chat', item.title ?? '');
    if (!nextTitle) return;
    const trimmedTitle = nextTitle.trim();
    if (!trimmedTitle) return;
    try {
      await ai.renameConversation(item.id, trimmedTitle, activeWorkspace.id);
      void refreshHistory();
    } catch (error) {
      console.error('[AI Chat] rename failed', error);
    }
  };

  const handleDeleteConversation = async (item: ConversationHistoryItem) => {
    if (!activeWorkspace?.id) return;
    if (!window.confirm('Delete this chat history?')) return;
    try {
      await ai.deleteConversation(item.id, activeWorkspace.id);
      if (conversationId === item.id) {
        setMessages([GREETING]);
        setConversationId(null);
        setSidebarOpen(false);
      }
      void refreshHistory();
    } catch (error) {
      console.error('[AI Chat] delete failed', error);
    }
  };

  const formatHistoryDate = (value: string) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  const projectInfo = {
    name: context?.meetingTitle ?? 'Your Workspace',
    category: context?.project ?? 'General',
    taskCount: tasks.filter((t) => t.status !== 'completed').length,
  };

  const sidebarPanel = (
    <>
      <div className="p-3 border-b">
        <Button onClick={resetToNewChat} className="w-full gap-1" size="sm">
          <Plus className="w-4 h-4" aria-hidden="true" /> New Chat
        </Button>
      </div>
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {history.length === 0 ? (
          <p className="px-2 py-4 text-xs text-muted-foreground text-center">No saved chats yet.</p>
        ) : history.map((item) => (
          <div
            key={item.id}
            role="button"
            tabIndex={0}
            onClick={() => void openConversation(item.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                void openConversation(item.id);
              }
            }}
            aria-current={item.id === conversationId ? 'true' : undefined}
            className={`group w-full text-left rounded-lg px-3 py-2 transition-colors cursor-pointer ${item.id === conversationId ? 'bg-muted' : 'hover:bg-muted/50'}`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">{item.title || 'Untitled chat'}</p>
                <p className="text-xs text-muted-foreground">{formatHistoryDate(item.updated_at)}</p>
              </div>
              <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex-shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 px-1.5 text-xs"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    void handleRenameConversation(item);
                  }}
                >
                  Rename
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 px-1.5 text-xs text-destructive hover:text-destructive"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    void handleDeleteConversation(item);
                  }}
                >
                  Delete
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );

  if (!aiEnabledForWorkspace(activeWorkspace)) {
    return (
      <div className="min-h-screen bg-muted/30 flex flex-col">
        <div className="bg-card shadow-sm">
          <div className="px-4 py-4 flex items-center gap-3">
            <Button variant="ghost" size="sm" onClick={onBack} aria-label="Back" className="rounded-full w-10 h-10 p-0">
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
            </Button>
            <div>
              <h2 className="font-bold text-foreground">Queu AI Assistant</h2>
              <p className="text-sm text-muted-foreground">AI is currently locked for this workspace.</p>
            </div>
          </div>
        </div>

        <div className="flex-1 px-4 py-6">
          <div className="max-w-2xl mx-auto">
            <UpgradePrompt
              workspaceId={activeWorkspace?.id}
              title="Enable AI for This Workspace"
              note="Pro includes AI on 1 workspace. Enable it from Settings → Billing after checkout."
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen bg-muted/30 flex overflow-hidden">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex md:flex-col w-72 shrink-0 border-r bg-card">
        <div className="p-3 border-b flex items-center gap-2">
          <Bot className="w-4 h-4" aria-hidden="true" />
          <span className="font-semibold text-sm">Chats</span>
        </div>
        {sidebarPanel}
      </aside>
      {/* Mobile drawer */}
      {sidebarOpen && (
        <div className="md:hidden">
          <button type="button" aria-label="Close chats" className="fixed inset-0 z-30 bg-black/30" onClick={() => setSidebarOpen(false)} />
          <aside className="fixed inset-y-0 left-0 z-40 flex w-72 flex-col bg-card border-r shadow-xl">
            <div className="p-3 border-b flex items-center justify-between">
              <span className="font-semibold text-sm">Chats</span>
              <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => setSidebarOpen(false)} aria-label="Close">✕</Button>
            </div>
            {sidebarPanel}
          </aside>
        </div>
      )}
      {/* Main column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <div className="bg-card shadow-sm">
          <div className="px-4 py-4">
            <div className="flex items-center gap-3 mb-4">
              <Button variant="ghost" size="sm" className="md:hidden rounded-full w-10 h-10 p-0" onClick={() => setSidebarOpen(true)} aria-label="Open chats">
                <Menu className="w-5 h-5" aria-hidden="true" />
              </Button>
              <Button variant="ghost" size="sm" onClick={onBack} aria-label="Back" className="rounded-full w-10 h-10 p-0">
                <ArrowLeft className="w-5 h-5" aria-hidden="true" />
              </Button>
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 bg-gradient-to-r from-blue-500 to-purple-500 rounded-full flex items-center justify-center">
                    <Bot className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <h2 className="font-bold text-foreground">Queu AI Assistant</h2>
                    <p className="text-sm text-muted-foreground">Powered by AI</p>
                  </div>
                </div>
              </div>
              <div className="inline-flex shrink-0 rounded-lg border border-border bg-muted/30 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setScope('workspace')}
                  className={`rounded-md px-2 py-1 font-medium transition-colors ${scope === 'workspace' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                >
                  This workspace
                </button>
                <button
                  type="button"
                  onClick={() => setScope('account')}
                  className={`rounded-md px-2 py-1 font-medium transition-colors ${scope === 'account' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                >
                  All workspaces
                </button>
              </div>
            </div>

            <Card className="bg-gradient-to-r from-blue-600 to-purple-600 border-0 p-4 text-white">
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-semibold text-white">{projectInfo.name}</h3>
                <Badge variant="secondary" className="bg-white/20 text-white border-0">{projectInfo.category}</Badge>
              </div>
              <div className="flex items-center gap-4 text-sm text-white/80">
                <div className="flex items-center gap-1">
                  <FileText className="w-4 h-4" />
                  <span>{projectInfo.taskCount} open tasks</span>
                </div>
              </div>
            </Card>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 px-4 py-6 overflow-y-auto">
          <div className="space-y-4 max-w-3xl mx-auto" role="log" aria-live="polite" aria-atomic="false" aria-label="Chat messages">
            {messages.map((msg, i) => (
              <div key={i} className={`flex gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}>
                <Avatar className="w-8 h-8 flex-shrink-0">
                  {msg.role === 'assistant' ? (
                    <div className="w-full h-full bg-gradient-to-r from-blue-500 to-purple-500 rounded-full flex items-center justify-center">
                      <Bot className="w-4 h-4 text-white" />
                    </div>
                  ) : (
                    <>
                      <AvatarImage src={user.avatar} />
                      <AvatarFallback>{user.name?.[0] ?? '?'}</AvatarFallback>
                    </>
                  )}
                </Avatar>

                <div className={`flex-1 max-w-lg ${msg.role === 'user' ? 'flex flex-col items-end' : ''}`}>
                  <Card className={`p-4 ${msg.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-card shadow-sm'}`}>
                    {msg.role === 'user' ? (
                      <p className="whitespace-pre-wrap text-sm leading-relaxed">{msg.content}</p>
                    ) : (
                      <div
                        className="prose prose-sm dark:prose-invert max-w-none text-sm leading-relaxed text-foreground [&_p]:my-1 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_ul]:my-1 [&_ul]:pl-4 [&_ol]:my-1 [&_ol]:pl-4 [&_li]:my-0.5 [&_h1]:text-base [&_h1]:font-semibold [&_h1]:my-1 [&_h2]:text-sm [&_h2]:font-semibold [&_h2]:my-1 [&_h3]:text-sm [&_h3]:font-semibold [&_h3]:my-1 [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-xs [&_pre]:my-2 [&_pre]:rounded-lg [&_pre]:bg-muted [&_pre]:p-3 [&_pre]:overflow-x-auto [&_a]:text-primary [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-2 [&_blockquote]:italic"
                        dangerouslySetInnerHTML={{ __html: renderChatMarkdown(msg.content) }}
                      />
                    )}
                  </Card>
                </div>
              </div>
            ))}

            {isLoading && (
              <div className="flex gap-3">
                <Avatar className="w-8 h-8">
                  <div className="w-full h-full bg-gradient-to-r from-blue-500 to-purple-500 rounded-full flex items-center justify-center">
                    <Bot className="w-4 h-4 text-white" />
                  </div>
                </Avatar>
                <Card className="bg-card shadow-sm p-4">
                  <div className="flex items-center gap-1" role="status" aria-label="AI is responding">
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                  </div>
                </Card>
              </div>
            )}

            <div ref={bottomRef} />
          </div>
        </div>

        {/* Quick actions */}
        <div className="px-4 py-2">
          <div className="flex gap-2 overflow-x-auto pb-2 max-w-3xl mx-auto">
            {getQuickActions(context?.project ?? activeWorkspace?.name).map((action) => (
              <Button
                key={action.label}
                variant="outline"
                size="sm"
                className="rounded-full whitespace-nowrap flex-shrink-0"
                onClick={() => sendMessage(action.prompt)}
                disabled={isLoading}
              >
                {action.label}
              </Button>
            ))}
          </div>
        </div>

        {/* Input */}
        <div className="bg-card border-t p-4">
          <div className="flex items-center gap-3 max-w-3xl mx-auto">
            <div className="flex-1 relative">
              <Input
                placeholder="Ask about your meetings, tasks, next steps..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={isLoading}
                className="pr-12 rounded-full bg-muted border-0"
              />
              <Button
                size="sm"
                onClick={() => sendMessage(input)}
                aria-label="Send message"
                disabled={!input.trim() || isLoading}
                className="absolute right-1 top-1/2 -translate-y-1/2 rounded-full w-8 h-8 p-0"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
