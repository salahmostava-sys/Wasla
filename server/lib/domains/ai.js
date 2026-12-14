/**
 * AI: Groq passthrough chat, tool-calling chat, and the analytics backend proxy.
 */

import { createRequire } from 'node:module';
import {
  validateAiAnalyticsRequest,
  validateAiChatRequest,
  validateGroqRequest,
} from '../requestValidation.js';
import { checkRateLimit } from '../rateLimit.js';
import { beginRequest, requireJsonObject, requireString } from './shared.js';

const require = createRequire(import.meta.url);

const {
  requireAuth, getAdminClient, getErrorMessage, logInfo, logError,
  GROQ_API_KEY, GROQ_BASE_URL, DEFAULT_GROQ_MODEL,
  AI_CHAT_SYSTEM_PROMPT, AI_CHAT_TOOLS, executeAiTool, callGroqChat,
} = require('../../../api/_lib.js');

function classifyAiUpstreamError(error) {
  if (error?.name === 'AbortError' || error?.code === 'GROQ_TIMEOUT') {
    return { status: 504, safeMessage: 'AI service request timed out' };
  }
  if (error?.code === 'GROQ_CIRCUIT_OPEN') {
    return { status: 503, safeMessage: 'AI service temporarily unavailable' };
  }
  if (
    error?.code === 'GROQ_UPSTREAM_ERROR'
    || error?.code === 'GROQ_INVALID_RESPONSE'
    || error?.code === 'INVALID_UPSTREAM_RESPONSE'
  ) {
    return { status: 502, safeMessage: 'AI service temporarily unavailable' };
  }
  return { status: 500, safeMessage: 'Internal server error' };
}

// ─── Groq Chat ────────────────────────────────────────────────────────────────

async function authorizeAiRequest(req, res, requestId, action) {
  const auth = await requireAuth(req, res);
  if (!auth) return { ok: false, response: undefined };
  const { user: callerUser, callerClient } = auth;

  if (!GROQ_API_KEY) {
    logError('GROQ_API_KEY not configured', { request_id: requestId });
    return { ok: false, response: res.status(500).json({ error: 'AI service is not configured on the server' }) };
  }

  if (!await canUseAiAnalytics(callerClient)) {
    return { ok: false, response: res.status(403).json({ error: 'AI analytics permission required' }) };
  }

  const adminClient = getAdminClient();
  const rl = await checkRateLimit(adminClient, {
    subject: callerUser.id, action, limit: 15, windowSeconds: 60,
  });
  if (!rl.allowed) {
    return { ok: false, response: res.status(429).json({ error: 'Too many requests. Please wait before trying again.' }) };
  }
  return { ok: true, callerUser, callerClient };
}

async function completeGroqChat(messages, model, temperature, max_tokens, requestId) {
  const responseMessage = await callGroqChat(
    GROQ_API_KEY,
    GROQ_BASE_URL,
    messages,
    null,
    typeof model === 'string' ? model : DEFAULT_GROQ_MODEL,
    {
      temperature: typeof temperature === 'number' ? temperature : 0.7,
      maxTokens: typeof max_tokens === 'number' ? max_tokens : 1024,
      requestId,
    },
  );
  return responseMessage;
}

export async function groqChatHandler(req, res) {
  const requestId = beginRequest(res);
  try {
    const access = await authorizeAiRequest(req, res, requestId, 'groq_chat');
    if (!access.ok) return access.response;
    const { callerUser } = access;

    const validation = validateGroqRequest(req.body);
    if (!validation.ok) return res.status(400).json({ error: validation.error });
    const { messages, model, temperature, max_tokens } = validation.value;

    logInfo('groq-chat request accepted', { request_id: requestId, user_id: callerUser.id, message_count: messages.length });

    const responseMessage = await completeGroqChat(messages, model, temperature, max_tokens, requestId);
    return res.json({
      message: requireString(responseMessage.content, 'Groq chat completion'),
    });
  } catch (err) {
    const message = getErrorMessage(err);
    logError('groq-chat unhandled error', { request_id: requestId, error: message });
    const { status, safeMessage } = classifyAiUpstreamError(err);
    return res.status(status).json({ error: safeMessage });
  }
}

// ─── AI Chat ──────────────────────────────────────────────────────────────────

const MAX_AI_TOOL_CALLS_PER_TURN = 5;

async function handleAiToolCalls(
  responseMessage,
  conversation,
  callerClient,
  userRole,
  requestId,
) {
  if (!responseMessage.tool_calls?.length) {
    return requireString(responseMessage.content, 'Groq chat completion');
  }

  const boundedToolCalls = responseMessage.tool_calls.slice(0, MAX_AI_TOOL_CALLS_PER_TURN);
  conversation.push({ ...responseMessage, tool_calls: boundedToolCalls });

  for (const toolCall of boundedToolCalls) {
    let fnArgs = {};
    try { fnArgs = JSON.parse(toolCall.function.arguments || '{}'); } catch { fnArgs = {}; }

    let result = {};
    try {
      result = await executeAiTool(callerClient, userRole, toolCall.function.name, fnArgs);
    } catch (e) {
      logError('[ai-chat] tool execution failed', {
        request_id: requestId,
        tool: toolCall.function.name,
        error: getErrorMessage(e),
      });
      result = { error: 'tool execution failed' };
    }

    conversation.push({ role: 'tool', tool_call_id: toolCall.id, content: JSON.stringify(result) });
  }

  const finalResponse = await callGroqChat(
    GROQ_API_KEY,
    GROQ_BASE_URL,
    conversation,
    null,
    DEFAULT_GROQ_MODEL,
    { requestId },
  );
  return requireString(finalResponse.content, 'Groq final tool completion');
}

async function readAiRole(callerClient, requestId) {
  // Fail-closed: default to most restrictive role so sensitive tools stay gated.
  let userRole = 'viewer';
  try {
    const { data: role, error: roleError } = await callerClient.rpc('get_my_role');
    if (roleError) {
      logError('[ai-chat] get_my_role returned error; defaulting to viewer', { request_id: requestId, error: roleError.message });
    } else if (typeof role === 'string' && role.length > 0) {
      userRole = role;
    }
  } catch (e) {
    logError('[ai-chat] get_my_role failed; defaulting to viewer', { request_id: requestId, error: getErrorMessage(e) });
  }
  return userRole;
}

export async function aiChatHandler(req, res) {
  const requestId = beginRequest(res);
  try {
    const access = await authorizeAiRequest(req, res, requestId, 'ai_chat');
    if (!access.ok) return access.response;
    const { callerClient } = access;

    const userRole = await readAiRole(callerClient, requestId);

    const validation = validateAiChatRequest(req.body);
    if (!validation.ok) return res.status(400).json({ error: validation.error });
    const { messages: clientMessages } = validation.value;

    // Second layer behind the schema: pin the role explicitly so the server's
    // system prompt can never be displaced, and a fabricated tool result can
    // never enter the conversation, even if the schema is later loosened.
    const conversation = [
      { role: 'system', content: AI_CHAT_SYSTEM_PROMPT },
      ...clientMessages.map(m => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content,
      })),
    ];

    const responseMessage = await callGroqChat(
      GROQ_API_KEY,
      GROQ_BASE_URL,
      conversation,
      AI_CHAT_TOOLS,
      DEFAULT_GROQ_MODEL,
      { requestId },
    );
    const finalContent = await handleAiToolCalls(
      responseMessage,
      conversation,
      callerClient,
      userRole,
      requestId,
    );
    
    return res.json({ message: finalContent });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    logError('[ai-chat] error', { request_id: requestId, error: message });
    const { status, safeMessage } = classifyAiUpstreamError(e);
    return res.status(status).json({ error: safeMessage });
  }
}

async function callAiAnalyticsBackend(path, payload, requestId) {
  const backendUrl = process.env.AI_BACKEND_URL;
  const internalKey = process.env.AI_INTERNAL_KEY;
  if (!backendUrl || !internalKey) throw new Error('AI analytics backend is not configured');

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30_000);
  try {
    return await fetch(`${backendUrl.replace(/\/$/, '')}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Key': internalKey,
        'X-Request-ID': requestId,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

async function canUseAiAnalytics(callerClient) {
  const { data: allowed, error } = await callerClient.rpc('has_permission', {
    p_resource: 'ai_analytics',
    p_action: 'view',
  });
  if (error) throw new Error(error.message);
  return Boolean(allowed);
}

async function sendAiAnalyticsResponse(res, requestId, path, payload) {
  const upstreamResponse = await callAiAnalyticsBackend(path, payload, requestId);
  if (upstreamResponse.ok) {
    const data = requireJsonObject(await upstreamResponse.json(), 'AI analytics service');
    return res.json(data);
  }

  logError('AI analytics upstream failed', { request_id: requestId, status: upstreamResponse.status });
  const status = upstreamResponse.status < 500 ? upstreamResponse.status : 502;
  return res.status(status).json({ error: 'AI analytics service temporarily unavailable' });
}

export async function aiAnalyticsHandler(req, res) {
  const requestId = beginRequest(res);
  try {
    const auth = await requireAuth(req, res);
    if (!auth) return undefined;
    const { user, callerClient } = auth;
    if (!await canUseAiAnalytics(callerClient)) {
      return res.status(403).json({ error: 'AI analytics permission required' });
    }

    const adminClient = getAdminClient();
    const rateLimitResult = await checkRateLimit(adminClient, {
      subject: user.id, action: 'ai_analytics', limit: 30, windowSeconds: 60,
    });
    if (!rateLimitResult.allowed) {
      return res.status(429).json({ error: 'Too many requests. Please wait before trying again.' });
    }

    const validation = validateAiAnalyticsRequest(req.body);
    if (!validation.ok) return res.status(400).json({ error: validation.error });
    const analyticsRequest = validation.value;

    return await sendAiAnalyticsResponse(
      res,
      requestId,
      analyticsRequest.path,
      analyticsRequest.payload,
    );
  } catch (error) {
    const message = getErrorMessage(error);
    logError('AI analytics request failed', { request_id: requestId, error: message });
    const status = error?.name === 'AbortError' ? 504 : 500;
    return res.status(status).json({ error: status === 504 ? 'AI analytics request timed out' : 'Internal server error' });
  }
}
