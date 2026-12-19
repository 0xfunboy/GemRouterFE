import { z } from 'zod';
import { GEMINI_LIVE_MODELS } from '../../../lib/models.js';
import { GeminiApiProviderError } from './errors.js';

// A vision grant is independent of permission to use the same model for chat.
// Each chain is confined to compatible capabilities, and never escalates Lite to premium.
const lite = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
const planner = ['gemini-4-helium', 'gemini-4-hydrogen', 'gemini-3.8-flash', ...lite];
const robotics = 'gemini-robotics-er-2-preview';
const gemma = ['gemma-4-31b-it', 'gemma-4-26b-a4b-it'];
export const VISION_MODELS = [...planner, robotics, ...gemma];
export const ALL_VISION_MODELS = [...VISION_MODELS, ...GEMINI_LIVE_MODELS];

export function visionPlan(model: string, grants: string[], input?: unknown): string[] {
  const tools = (input as { tools?: unknown } | null)?.tools;
  const computerUse = Array.isArray(tools) && tools.some((tool) => tool?.computerUse);
  // Flash Lite 3.1 accepts images, but Google explicitly rejects the Computer Use tool.
  // Never send a desktop action to a model which cannot preserve its tool semantics.
  const chain = computerUse
    ? model === robotics ? [robotics, lite[0]] : [...planner.slice(0, -1), robotics]
    : model === robotics ? [robotics, ...lite] : gemma.includes(model) ? gemma : planner;
  return chain.includes(model) && grants.includes(model)
    ? chain.slice(chain.indexOf(model)).filter((id) => grants.includes(id)) : [];
}

const mime = z.string().regex(/^(?:image\/(?:png|jpeg|webp)|audio\/(?:wav|x-wav|mpeg|mp3|ogg|flac|aac|webm))$/);
const data = z.string().min(4).regex(/^[A-Za-z0-9+/]+={0,2}$/);
const text = z.strictObject({ text: z.string() });
const content = z.strictObject({
  role: z.enum(['user', 'model']).optional(),
  parts: z.array(z.union([
    text, z.strictObject({ inlineData: z.strictObject({ mimeType: mime, data }) }),
    z.strictObject({ inline_data: z.strictObject({ mime_type: mime, data }) }),
  ])).min(1).max(128),
});
const envelope = z.strictObject({
  contents: z.array(content).min(1).max(512),
  systemInstruction: z.strictObject({ parts: z.array(text), role: z.enum(['system', 'user']).optional() }).optional(),
  generationConfig: z.strictObject({
    temperature: z.number().min(0).max(2).optional(), topP: z.number().min(0).max(1).optional(),
    topK: z.int().positive().optional(), maxOutputTokens: z.int().positive().max(65536).optional(),
    thinkingConfig: z.strictObject({
      thinkingLevel: z.string().regex(/^(minimal|low|medium|high)$/i).optional(),
      thinkingBudget: z.int().min(-1).optional(), includeThoughts: z.literal(false).optional(),
    }).optional(),
    stopSequences: z.array(z.string()).optional(),
    responseMimeType: z.enum(['application/json', 'text/plain']).optional(),
    responseJsonSchema: z.record(z.string(), z.unknown()).optional(),
    responseSchema: z.record(z.string(), z.unknown()).optional(),
  }).optional(),
  tools: z.array(z.union([
    z.strictObject({ computerUse: z.strictObject({
      environment: z.enum(['ENVIRONMENT_DESKTOP', 'ENVIRONMENT_BROWSER']),
      excludedPredefinedFunctions: z.array(z.string()).optional(),
      enablePromptInjectionDetection: z.boolean().optional(),
    }) }),
    z.strictObject({ functionDeclarations: z.array(z.strictObject({
      name: z.string(), description: z.string().optional(), parameters: z.record(z.string(), z.unknown()).optional(),
    })) }),
  ])).max(2).optional(),
});

function invalid(): never {
  throw new GeminiApiProviderError('gemini_api_invalid_request',
    'Use Gemini contents with text or inline images/audio. External URLs, provider files and hosted tools are disabled.',
    { statusCode: 400 });
}

export function encodeVisionRequest(value: unknown, limit?: number | null) {
  const parsed = envelope.safeParse(value);
  if (!parsed.success) invalid();
  let bytes = 0;
  let mediaTokens = 0;
  for (const { parts } of parsed.data.contents) {
    for (const part of parts) {
      if ('text' in part) continue;
      const media = 'inlineData' in part ? part.inlineData : part.inline_data;
      bytes += media.data.length;
      const type = 'mimeType' in media ? media.mimeType : media.mime_type;
      // Reserve conservatively then settle with the provider's actual prompt usage.
      mediaTokens += type.startsWith('image/') ? 2048 : Math.ceil(media.data.length / 128);
    }
  }
  const body = JSON.stringify(parsed.data);
  const textTokens = Math.ceil((Buffer.byteLength(body) - bytes) * 1.15 / 4);
  return { body, estimatedTokens: Math.max(textTokens, Math.min(textTokens + mediaTokens, limit ?? Infinity)) };
}

export function openAiVision(value: unknown): unknown {
  const parsed = z.object({
    messages: z.array(z.object({
      role: z.enum(['user', 'assistant', 'system']),
      content: z.union([z.string(), z.array(z.union([
        z.object({ type: z.literal('text'), text: z.string() }),
        z.object({ type: z.literal('image_url'), image_url: z.object({ url: z.string() }) }),
      ]))]),
    })),
    max_tokens: z.number().optional(), temperature: z.number().optional(), stream: z.literal(false).optional(),
  }).safeParse(value);
  if (!parsed.success) invalid();
  const system: { text: string }[] = [];
  const contents = [];
  for (const { role, content } of parsed.data.messages) {
    if (role === 'system') {
      if (typeof content !== 'string') invalid();
      system.push({ text: content });
      continue;
    }
    const parts = typeof content === 'string' ? [{ text: content }] : content.map((part) => {
      if (part.type === 'text') return { text: part.text };
      const match = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(part.image_url.url);
      if (!match) invalid();
      return { inlineData: { mimeType: match[1], data: match[2] } };
    });
    contents.push({ role: role === 'assistant' ? 'model' : 'user', parts });
  }
  return { contents, ...(system.length && { systemInstruction: { parts: system } }),
    generationConfig: { maxOutputTokens: parsed.data.max_tokens, temperature: parsed.data.temperature } };
}

export interface VisionResponse {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number };
}

export type VisionResult = { body: VisionResponse; keyId: string; quotaGroup: string };

// Keep native function calls, thought signatures and safety metadata intact.
// Never start a second completion once any output has reached a client.
export async function readVisionResponse(response: Response, emit?: (frame: VisionResponse) => void): Promise<VisionResponse> {
  if (!emit) {
    const body = await response.json() as VisionResponse;
    if (!Array.isArray(body?.candidates) && !body?.promptFeedback?.blockReason) throw Error('Invalid Gemini vision response.');
    return body;
  }
  if (!response.body) throw Error('Missing vision stream.');
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  let last: VisionResponse | undefined;
  let delivered = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      pending += done ? '\n' : value;
      const lines = pending.split('\n');
      pending = lines.pop()!;
      if (pending.length > 4_194_304) throw Error('Oversized vision stream frame.');
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const json = line.slice(5).trim();
        if (json === '[DONE]') continue;
        let frame: VisionResponse;
        try { frame = JSON.parse(json); } catch { throw Error('Invalid Gemini vision event.'); }
        if (!frame || typeof frame !== 'object' || 'error' in frame) throw Error('Gemini vision stream failed.');
        if (frame.usageMetadata || frame.candidates || frame.promptFeedback) last = frame;
        // A metadata-only preamble is not a usable answer. A safety block is final.
        if (!delivered && !frame.candidates?.length && !frame.promptFeedback?.blockReason) continue;
        delivered = true;
        emit(frame);
      }
      if (done) break;
    }
  } finally { await reader.cancel().catch(() => undefined); }
  if (!last || !delivered) throw Error('Empty Gemini vision response.');
  return last;
}
