import assert from 'node:assert/strict';
import { it } from 'node:test';
import { runInNewContext } from 'node:vm';
import { renderAppShell } from '../src/ui.js';

const shell = renderAppShell({ projectName: 'Desktop test', modelIds: [] });

function section(start: string, end: string): string {
  const first = shell.indexOf(start);
  const last = shell.indexOf(end, first + start.length);
  assert.ok(first > 0 && last > first, `missing section ${start}`);
  return shell.slice(first, last);
}

it('shows separate Vision and Decision quotas, counting each shared quota group once', () => {
  assert.match(shell, /SYS\.07<\/span>\s*<h3[^>]*>.* Vision models<\/h3>/);
  assert.match(shell, /SYS\.08<\/span>\s*<h3[^>]*>.* Decision models<\/h3>/);
  const model = 'gemini-3.5-flash-lite';
  const group = (accountIds: string[], used: number) => ({
    models: [{
      model, accountIds,
      rpm: { remaining: 4 }, tpm: { remaining: 500 },
      rpd: { used, limit: 500, remaining: 500 - used },
    }],
  });
  const elements: Record<string, { innerHTML?: string; hidden?: boolean }> = {};
  const document = { getElementById: (id: string) => elements[id] ??= {} };
  const summary = {
    vision: { models: [model, 'gemini-4-live'] },
    decision: { models: ['gemini-decision-2'] },
    provider: { quota: { quotaGroups: [group(['a', 'b'], 10), group(['c'], 20), group([], 100)] } },
  };
  runInNewContext(section('function renderModelQuota(', 'function renderPublicSpeech(')
    + 'renderDesktopQuotas(summary);', {
    document, summary, desktopFamilies: ['vision', 'decision'], fmtNumber: String, escapeHtml: String,
  });
  const vision = elements['vision-overview-quota'].innerHTML!;
  const decision = elements['decision-overview-quota'].innerHTML!;
  assert.match(vision, /data-label="Accounts">3</);
  assert.match(vision, /data-label="RPM left">8</);
  assert.match(vision, /data-label="TPM left">1000</);
  assert.match(vision, /data-label="RPD used">30 \/ 1000</);
  assert.match(vision, /data-label="RPD left"><strong>970</);
  assert.match(vision, /gemini-4-live.*data-label="Accounts">0<.*data-label="TPM left">—</);
  assert.doesNotMatch(vision, /gemini-decision/);
  assert.match(decision, /gemini-decision-2/);
  assert.doesNotMatch(decision, /flash-lite|gemini-4-live/);
});

it('keeps Decision and Live out of standard permissions and an empty custom policy out of the chat tester', () => {
  const catalog = [
    { id: 'gemini-4-helium', capabilities: { chat: true } },
    { id: 'gemini-decision-2', capabilities: { decisions: true } },
    { id: 'gemini-decision-1', capabilities: { chat: true } },
    { id: 'gemini-4-live', capabilities: { live: true } },
    { id: 'gemini-2.5-flash-native-audio-latest', capabilities: { nativeAudio: true } },
  ];
  const promptModel = { value: '', innerHTML: '', disabled: false };
  const app = { modelAccess: 'custom', allowedModels: [], visionModels: ['gemini-4-helium'] };
  const allowedModelsOptions = { innerHTML: '' };
  const context = {
    state: { modelCatalog: catalog }, allowedModelsOptions, allowedModelsAll: {}, promptModel,
    promptApp: { value: 'desktop' }, byModelPower: () => 0, escapeHtml: String,
    syncAllowedModelControls: () => {}, updateAllowedModelsSummary: () => {},
    findActiveAppById: () => app,
  };
  const script = section('function modelId(', 'function getAllowedModelSelection(')
    + section('function renderAllowedModelsPicker(', 'function findActiveAppById(')
    + section('function fillModelOptions(', 'function fillAppOptions(');
  runInNewContext(script + 'renderAllowedModelsPicker(state.modelCatalog, [], "custom"); fillModelOptions();', context);
  assert.doesNotMatch(allowedModelsOptions.innerHTML, /decision|live|native-audio/);
  assert.match(allowedModelsOptions.innerHTML, /gemini-4-helium/);
  assert.equal(promptModel.disabled, true);
  app.modelAccess = 'all';
  runInNewContext(script + 'fillModelOptions();', context);
  assert.match(promptModel.innerHTML, /gemini-4-helium/);
  assert.doesNotMatch(promptModel.innerHTML, /decision|live|native-audio/);
});

it('defaults to no desktop grants and preserves previously granted models when editing offline', () => {
  const elements: Record<string, { innerHTML?: string; disabled?: boolean }> = {};
  const document = { getElementById: (id: string) => elements[id] ??= {} };
  const state = {
    adminSummary: {
      vision: { models: ['gemini-4-helium', 'gemini-4-live'] },
      decision: { models: ['gemini-decision-2'] },
    },
  };
  const render = runInNewContext(section('function renderDesktopPickers(', 'function resetAppForm(')
    + 'renderDesktopPickers;', {
    document, state, desktopFamilies: ['vision', 'decision'], updateDesktopSummary: () => {}, escapeHtml: String,
  });
  render(null);
  const vision = elements['vision-models-options'];
  const decision = elements['decision-models-options'];
  assert.doesNotMatch(vision.innerHTML!, / checked|decisionModels/);
  assert.doesNotMatch(decision.innerHTML!, / checked|visionModels/);
  render({ modelAccess: 'all', visionModels: ['gemini-4-live'], decisionModels: ['gemini-decision-1'] });
  assert.match(vision.innerHTML!, /name="visionModels" value="gemini-4-live" checked/);
  assert.doesNotMatch(vision.innerHTML!, /helium" checked/);
  assert.match(decision.innerHTML!, /name="decisionModels" value="gemini-decision-1" checked/);
  assert.doesNotMatch(decision.innerHTML!, /decision-2" checked/);
  assert.match(decision.innerHTML!, /unavailable/);
  const submit = section("appForm.addEventListener('submit'", "appReset.addEventListener('click'");
  assert.match(submit, /visionModels: form.getAll\('visionModels'\)/);
  assert.match(submit, /decisionModels: form.getAll\('decisionModels'\)/);
});

it('requests route and app together before limiting logs and ignores late responses', async () => {
  const requests = new Map<string, (value: string) => void>();
  const rendered: string[] = [];
  const state = {
    interactionRequest: 0, interactionAppFilter: 'app & id', interactionFamilyFilter: 'vision', adminStats: 'all',
  };
  const refresh = runInNewContext(section('async function refreshInteractions(', 'function renderInteractions(')
    + 'refreshInteractions;', {
    state, URLSearchParams, interactionsTable: {},
    request: (url: string) => new Promise<string>(resolve => requests.set(url, resolve)),
    renderInteractions: (value: string) => rendered.push(value),
  });
  const early = refresh();
  state.interactionFamilyFilter = 'decision';
  const later = refresh();
  requests.get('/admin/interactions?family=decision&appId=app+%26+id')!('decision');
  await later;
  requests.get('/admin/interactions?family=vision&appId=app+%26+id')!('vision');
  await early;
  state.interactionAppFilter = '';
  state.interactionFamilyFilter = 'standard';
  const standard = refresh();
  requests.get('/admin/interactions?family=standard')!('standard');
  await standard;
  state.interactionFamilyFilter = 'all';
  await refresh();
  assert.deepEqual(rendered, ['decision', 'standard', 'all']);
});
