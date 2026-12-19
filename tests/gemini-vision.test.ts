import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeVisionRequest, openAiVision, readVisionResponse, visionPlan, VISION_MODELS } from '../src/llm/providers/gemini-api/vision.js';
import { validateDecisionRequest } from '../src/llm/providers/gemini-api/decisions.js';

const lite = 'gemini-3.5-flash-lite', old = 'gemini-3.1-flash-lite', robot = 'gemini-robotics-er-2-preview';
const input = { contents: [{ parts: [{ text: 'synthetic' }] }] };
const tool = { ...input, tools: [{ computerUse: { environment: 'ENVIRONMENT_DESKTOP' } }] };

test('grounding skips unsupported Computer Use models while normal images stay on Lite', () => {
  assert.deepEqual(visionPlan(lite, VISION_MODELS, input), [lite, old]);
  assert.deepEqual(visionPlan(lite, VISION_MODELS, tool), [lite, robot]);
  assert.deepEqual(visionPlan(robot, VISION_MODELS, tool), [robot, lite]);
  assert.deepEqual(visionPlan(lite, [lite, old], tool), [lite]);
  assert.deepEqual(visionPlan(old, VISION_MODELS, tool), []);
  assert.deepEqual(visionPlan(lite, [old, robot], tool), []);
  assert.deepEqual(visionPlan('gemini-4-helium', VISION_MODELS, tool),
    ['gemini-4-helium', 'gemini-4-hydrogen', 'gemini-3.8-flash', lite, robot]);
  assert.deepEqual(JSON.parse(encodeVisionRequest(tool).body), tool);
});

test('rejects shared provider file references, external image URLs and hosted tools', () => {
  assert.throws(() => encodeVisionRequest({ contents: [{ parts: [{ fileData: { fileUri: 'files/shared' } }] }] }));
  assert.throws(() => encodeVisionRequest({ ...input, tools: [{ googleSearch: {} }] }));
  assert.throws(() => openAiVision({ messages: [{ role: 'user', content: [
    { type: 'image_url', image_url: { url: 'https://example.org/a.png' } }] }] }));
  assert.throws(() => validateDecisionRequest({ model: 'gemini-decision-2', input: { file_uri: 'files/shared' },
    questions: { red: { type: 'noul' } } }));
});

test('stream errors before actual output allow retry, and safety blocks are final', async () => {
  const frames: unknown[] = [];
  const emit = (frame: unknown) => frames.push(frame);
  await assert.rejects(readVisionResponse(new Response('data: {"usageMetadata":{}}\n\ndata: {"error":{}}\n\n'), emit));
  assert.equal(frames.length, 0);
  await readVisionResponse(new Response('data: {"promptFeedback":{"blockReason":"SAFETY"}}\n\n'), emit);
  assert.equal(frames.length, 1);
});
