'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { MessageSquare, Send, Plus, Loader2, Bot, User, Wrench } from 'lucide-react';
import { cn, formatRelativeTime } from '@/lib/utils';

interface Message {
  id: string;
  role: 'user' | 'assistant' | 'tool';
  content: string;
  toolName?: string;
  createdAt: string;
}

interface Conversation {
  id: string;
  title: string;
  updatedAt: string;
}

interface StreamEvent {
  type: 'text' | 'tool_call' | 'tool_result' | 'done' | 'error';
  content?: string;
  name?: string;
  message?: string;
}

export function ChatInterface() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, streamingText, scrollToBottom]);

  // Load conversations
  useEffect(() => {
    loadConversations();
  }, []);

  async function loadConversations() {
    try {
      const res = await fetch('/api/proxy/chat/conversations');
      const data = await res.json() as { conversations?: Conversation[] };
      setConversations(data.conversations ?? []);
    } catch {
      console.error('Failed to load conversations');
    } finally {
      setLoadingConversations(false);
    }
  }

  async function loadMessages(conversationId: string) {
    try {
      const res = await fetch(`/api/proxy/chat/conversations/${conversationId}/messages`);
      const data = await res.json() as { messages?: Message[] };
      setMessages(data.messages ?? []);
    } catch {
      console.error('Failed to load messages');
    }
  }

  async function selectConversation(id: string) {
    setActiveConversationId(id);
    await loadMessages(id);
  }

  async function createNewConversation() {
    try {
      const res = await fetch('/api/proxy/chat/conversations', { method: 'POST' });
      const data = await res.json() as { conversation?: Conversation };
      if (data.conversation) {
        setConversations(prev => [data.conversation!, ...prev]);
        setActiveConversationId(data.conversation.id);
        setMessages([]);
        inputRef.current?.focus();
      }
    } catch {
      console.error('Failed to create conversation');
    }
  }

  async function sendMessage() {
    if (!input.trim() || streaming) return;

    let conversationId = activeConversationId;

    // Auto-create conversation if none selected
    if (!conversationId) {
      try {
        const res = await fetch('/api/proxy/chat/conversations', { method: 'POST' });
        const data = await res.json() as { conversation?: Conversation };
        if (!data.conversation) return;
        conversationId = data.conversation.id;
        setConversations(prev => [data.conversation!, ...prev]);
        setActiveConversationId(conversationId);
      } catch {
        return;
      }
    }

    const userMessage: Message = {
      id: `temp-${Date.now()}`,
      role: 'user',
      content: input.trim(),
      createdAt: new Date().toISOString(),
    };

    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setStreaming(true);
    setStreamingText('');
    setActiveTool(null);

    try {
      const res = await fetch(`/api/proxy/chat/conversations/${conversationId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: userMessage.content }),
      });

      if (!res.ok || !res.body) {
        throw new Error('Failed to send message');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let accumulated = '';
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const jsonStr = line.slice(6).trim();
          if (!jsonStr) continue;

          try {
            const event = JSON.parse(jsonStr) as StreamEvent;

            switch (event.type) {
              case 'text':
                accumulated += event.content ?? '';
                setStreamingText(accumulated);
                break;
              case 'tool_call':
                setActiveTool(event.name ?? null);
                break;
              case 'tool_result':
                setActiveTool(null);
                break;
              case 'done':
                break;
              case 'error':
                accumulated += event.message ?? 'An error occurred.';
                setStreamingText(accumulated);
                break;
            }
          } catch {
            // skip malformed SSE data
          }
        }
      }

      // Finalize the assistant message
      if (accumulated) {
        const assistantMessage: Message = {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          content: accumulated,
          createdAt: new Date().toISOString(),
        };
        setMessages(prev => [...prev, assistantMessage]);
      }

      // Update conversation title in sidebar
      setConversations(prev =>
        prev.map(c =>
          c.id === conversationId
            ? { ...c, title: userMessage.content.slice(0, 80), updatedAt: new Date().toISOString() }
            : c
        ),
      );
    } catch (err) {
      console.error('Stream error:', err);
      setMessages(prev => [
        ...prev,
        {
          id: `error-${Date.now()}`,
          role: 'assistant',
          content: 'Sorry, I encountered an error. Please try again.',
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setStreaming(false);
      setStreamingText('');
      setActiveTool(null);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  }

  const TOOL_LABELS: Record<string, string> = {
    queryHealthGraph: 'Looking up health records',
    listAlerts: 'Checking alerts',
    listConflicts: 'Checking data conflicts',
    getConnectionStatus: 'Checking portal connections',
    getPreVisitBriefs: 'Loading pre-visit briefs',
    triggerSync: 'Syncing health portals',
    checkGoogleCalendar: 'Checking Google Calendar',
    searchGmail: 'Searching Gmail',
  };

  return (
    <div className="flex h-[calc(100vh-4rem)] -m-8 -mt-8">
      {/* Sidebar */}
      <div className="w-72 bg-slate-50 border-r border-slate-200 flex flex-col">
        <div className="p-4 border-b border-slate-200">
          <button
            onClick={createNewConversation}
            className="w-full flex items-center justify-center gap-2 bg-green-600 hover:bg-green-700 text-white font-medium py-2.5 px-4 rounded-lg transition-colors text-sm"
          >
            <Plus className="w-4 h-4" />
            New Chat
          </button>
        </div>
        <div className="flex-1 overflow-y-auto">
          {loadingConversations ? (
            <div className="p-4 text-center text-slate-400 text-sm">Loading...</div>
          ) : conversations.length === 0 ? (
            <div className="p-4 text-center text-slate-400 text-sm">No conversations yet</div>
          ) : (
            conversations.map(conv => (
              <button
                key={conv.id}
                onClick={() => selectConversation(conv.id)}
                className={cn(
                  'w-full text-left px-4 py-3 border-b border-slate-100 transition-colors',
                  activeConversationId === conv.id
                    ? 'bg-white border-l-2 border-l-green-600'
                    : 'hover:bg-white',
                )}
              >
                <p className="text-sm font-medium text-slate-700 truncate">{conv.title}</p>
                <p className="text-xs text-slate-400 mt-0.5">{formatRelativeTime(conv.updatedAt)}</p>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Main chat area */}
      <div className="flex-1 flex flex-col">
        {!activeConversationId && messages.length === 0 ? (
          /* Empty state */
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center max-w-md">
              <div className="w-16 h-16 bg-green-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <MessageSquare className="w-8 h-8 text-green-600" />
              </div>
              <h2 className="text-xl font-bold text-slate-800 mb-2">HealthGuard AI Assistant</h2>
              <p className="text-slate-500 text-sm mb-6">
                Ask me about your medications, lab results, upcoming appointments, or any health-related questions. I can also check your Google Calendar and search your Gmail for health-related emails.
              </p>
              <div className="grid grid-cols-2 gap-2">
                {[
                  'What medications am I taking?',
                  'Do I have any active alerts?',
                  'Check my calendar for doctor appointments',
                  'Search my email for lab results',
                ].map(prompt => (
                  <button
                    key={prompt}
                    onClick={() => {
                      setInput(prompt);
                      inputRef.current?.focus();
                    }}
                    className="text-left text-xs p-3 rounded-lg border border-slate-200 hover:border-green-300 hover:bg-green-50 text-slate-600 transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* Messages */
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
            {messages.map(msg => (
              <div
                key={msg.id}
                className={cn(
                  'flex gap-3 max-w-3xl',
                  msg.role === 'user' ? 'ml-auto flex-row-reverse' : '',
                )}
              >
                <div className={cn(
                  'w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0',
                  msg.role === 'user' ? 'bg-slate-700' : 'bg-green-600',
                )}>
                  {msg.role === 'user' ? (
                    <User className="w-4 h-4 text-white" />
                  ) : (
                    <Bot className="w-4 h-4 text-white" />
                  )}
                </div>
                <div className={cn(
                  'rounded-xl px-4 py-3 max-w-[80%]',
                  msg.role === 'user'
                    ? 'bg-slate-700 text-white'
                    : 'bg-slate-100 text-slate-800',
                )}>
                  <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
                </div>
              </div>
            ))}

            {/* Streaming response */}
            {streaming && (
              <div className="flex gap-3 max-w-3xl">
                <div className="w-8 h-8 rounded-full bg-green-600 flex items-center justify-center flex-shrink-0">
                  <Bot className="w-4 h-4 text-white" />
                </div>
                <div className="space-y-2">
                  {activeTool && (
                    <div className="flex items-center gap-2 text-xs text-slate-500 bg-slate-50 rounded-lg px-3 py-2 border border-slate-200">
                      <Wrench className="w-3 h-3 animate-spin" />
                      {TOOL_LABELS[activeTool] ?? `Using ${activeTool}`}...
                    </div>
                  )}
                  {streamingText && (
                    <div className="bg-slate-100 rounded-xl px-4 py-3">
                      <p className="text-sm whitespace-pre-wrap text-slate-800">{streamingText}</p>
                    </div>
                  )}
                  {!streamingText && !activeTool && (
                    <div className="bg-slate-100 rounded-xl px-4 py-3 flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
                      <span className="text-sm text-slate-400">Thinking...</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        )}

        {/* Input area */}
        <div className="border-t border-slate-200 p-4">
          <div className="max-w-3xl mx-auto flex gap-3">
            <textarea
              ref={inputRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask about your health data..."
              rows={1}
              className="flex-1 resize-none rounded-xl border border-slate-200 px-4 py-3 text-sm focus:outline-none focus:border-green-500 focus:ring-1 focus:ring-green-500 placeholder:text-slate-400"
            />
            <button
              onClick={sendMessage}
              disabled={!input.trim() || streaming}
              className="bg-green-600 hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl px-4 py-3 transition-colors flex items-center justify-center"
            >
              {streaming ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
