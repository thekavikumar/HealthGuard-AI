import { Router } from 'express';
import { requireAuth } from '../auth/middleware.js';
import { syncUser } from '../auth/user-sync.js';
import {
  createConversation, getConversations, getConversation,
  createMessage, getMessages, updateConversationTitle,
} from '../db/queries.js';
import { createChatAgent } from '../agents/chat-agent.js';
import { HumanMessage } from '@langchain/core/messages';

const router = Router();

// POST /api/chat/conversations — create a new conversation
router.post('/conversations', requireAuth, syncUser, async (req, res, next) => {
  try {
    const userId = req.dbUser!.id;
    const conversation = await createConversation({ userId });
    res.json({ conversation });
  } catch (err) {
    next(err);
  }
});

// GET /api/chat/conversations — list conversations
router.get('/conversations', requireAuth, syncUser, async (req, res, next) => {
  try {
    const userId = req.dbUser!.id;
    const convos = await getConversations(userId);
    res.json({ conversations: convos });
  } catch (err) {
    next(err);
  }
});

// GET /api/chat/conversations/:id/messages — get message history
router.get('/conversations/:id/messages', requireAuth, syncUser, async (req, res, next) => {
  try {
    const userId = req.dbUser!.id;
    const conversation = await getConversation(req.params.id!, userId);
    if (!conversation) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }
    const msgs = await getMessages(conversation.id);
    res.json({ messages: msgs });
  } catch (err) {
    next(err);
  }
});

// POST /api/chat/conversations/:id/messages — send message, stream response via SSE
router.post('/conversations/:id/messages', requireAuth, syncUser, async (req, res, next) => {
  try {
    const userId = req.dbUser!.id;
    const { content } = req.body as { content: string };

    if (!content?.trim()) {
      res.status(400).json({ error: 'Message content is required' });
      return;
    }

    const conversation = await getConversation(req.params.id!, userId);
    if (!conversation) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }

    // Save the user message
    await createMessage({
      conversationId: conversation.id,
      role: 'user',
      content: content.trim(),
    });

    // Auto-title on first message
    if (conversation.title === 'New conversation') {
      const shortTitle = content.trim().slice(0, 80);
      await updateConversationTitle(conversation.id, shortTitle);
    }

    // Set up SSE
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    // Load conversation history for context
    const history = await getMessages(conversation.id);
    const langchainMessages = history.map(m => {
      if (m.role === 'user') return new HumanMessage(m.content);
      // For assistant/tool messages, use HumanMessage with prefix to maintain context
      // (The ReAct agent manages its own internal message flow)
      return new HumanMessage(`[Previous ${m.role} response]: ${m.content}`);
    });

    const agent = createChatAgent(userId);
    let fullResponse = '';

    try {
      const stream = await agent.stream(
        { messages: langchainMessages },
        { streamMode: 'values' },
      );

      let lastMessageContent = '';

      for await (const event of stream) {
        const msgs = event.messages;
        if (!msgs || msgs.length === 0) continue;

        const lastMsg = msgs[msgs.length - 1];

        // Tool call events
        if (lastMsg.additional_kwargs?.tool_calls) {
          for (const tc of lastMsg.additional_kwargs.tool_calls) {
            res.write(`data: ${JSON.stringify({ type: 'tool_call', name: tc.function?.name })}\n\n`);
          }
        }

        // Tool result events
        if (lastMsg._getType?.() === 'tool' || lastMsg.constructor?.name === 'ToolMessage') {
          res.write(`data: ${JSON.stringify({ type: 'tool_result', name: lastMsg.name })}\n\n`);
        }

        // AI text response
        const content = typeof lastMsg.content === 'string' ? lastMsg.content : '';
        if (content && content !== lastMessageContent && (lastMsg._getType?.() === 'ai' || lastMsg.constructor?.name === 'AIMessage')) {
          // Send the new portion of text
          const newText = content.slice(lastMessageContent.length);
          if (newText) {
            res.write(`data: ${JSON.stringify({ type: 'text', content: newText })}\n\n`);
            lastMessageContent = content;
            fullResponse = content;
          }
        }
      }
    } catch (agentError) {
      console.error('[chat] Agent error:', agentError);
      const errorMsg = 'I encountered an error processing your request. Please try again.';
      res.write(`data: ${JSON.stringify({ type: 'text', content: errorMsg })}\n\n`);
      fullResponse = errorMsg;
    }

    // Save assistant response
    if (fullResponse) {
      await createMessage({
        conversationId: conversation.id,
        role: 'assistant',
        content: fullResponse,
      });
    }

    res.write(`data: ${JSON.stringify({ type: 'done' })}\n\n`);
    res.end();
  } catch (err) {
    // If headers already sent, just end the stream
    if (res.headersSent) {
      res.write(`data: ${JSON.stringify({ type: 'error', message: 'Internal error' })}\n\n`);
      res.end();
    } else {
      next(err);
    }
  }
});

export { router as chatRouter };
