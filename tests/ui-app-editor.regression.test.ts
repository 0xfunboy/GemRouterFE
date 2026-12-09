import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runInNewContext } from 'node:vm';

import { renderAppShell } from '../src/ui.js';

const shell = renderAppShell({
  projectName: 'GemRouter test',
  modelIds: ['gemini-test'],
});

function scriptSection(startMarker: string, endMarker: string): string {
  const start = shell.indexOf(startMarker);
  assert.notEqual(start, -1, `missing script marker: ${startMarker}`);
  const end = shell.indexOf(endMarker, start + startMarker.length);
  assert.notEqual(end, -1, `missing script marker: ${endMarker}`);
  return shell.slice(start, end);
}

function assertContains(source: string, pattern: RegExp, message: string): void {
  assert.ok(pattern.test(source), message);
}

describe('admin app editor regressions', () => {
  it('lets an operator grant embeddings while keeping them out of the chat tester', () => {
    const embeddings = ['gemini-embedding-2', 'gemini-embedding-001'];
    const catalog = [
      { id: 'gemini-test', capabilities: { chat: true } },
      ...embeddings.map((id) => ({ id, capabilities: { chat: false, embeddings: true } })),
      { id: 'live-only', capabilities: { live: true } },
    ];
    const allowedModelsOptions = { innerHTML: '' };
    const promptModel = { value: '', innerHTML: '', disabled: false };
    const context = {
      state: { modelCatalog: catalog }, bootstrap: { modelIds: catalog.slice(0, 3).map((entry) => entry.id) },
      allowedModelsOptions, allowedModelsAll: { checked: false }, promptModel, promptApp: { value: 'app' },
      byModelPower: () => 0, escapeHtml: (value: string) => value,
      syncAllowedModelControls: () => {}, updateAllowedModelsSummary: () => {},
      findActiveAppById: () => ({ allowedModels: catalog.map((entry) => entry.id) }),
    };
    const script = scriptSection('function modelId(', 'function getAllowedModelSelection(')
      + scriptSection('function renderAllowedModelsPicker(', 'function findActiveAppById(')
      + scriptSection('function fillModelOptions(', 'function fillAppOptions(');
    runInNewContext(script + "renderAllowedModelsPicker(state.modelCatalog, [], 'custom'); fillModelOptions();", context);
    for (const id of embeddings) {
      const input = allowedModelsOptions.innerHTML.match(new RegExp('<input[^>]+value="' + id + '"[^>]*>'))?.[0];
      assert.ok(input, `${id} must be listed in the permission editor`);
      assert.match(input, /data-compatible="true"/);
      assert.doesNotMatch(input, /disabled/);
      assert.ok(!promptModel.innerHTML.includes(id), 'embedding models must not be sent to chat routes');
    }
    assert.match(allowedModelsOptions.innerHTML, /value="live-only" disabled/);
    context.state.modelCatalog = [];
    runInNewContext('renderAllowedModelsPicker(getModelCatalog(), [], "custom"); fillModelOptions();', context);
    for (const id of embeddings) {
      assert.match(allowedModelsOptions.innerHTML, new RegExp('data-compatible="true" value="' + id + '"'));
      assert.ok(!promptModel.innerHTML.includes(id), 'the bootstrap catalog must also distinguish embeddings');
    }
  });

  it('guards an app form against an admin-summary response captured for another app', () => {
    assertContains(
      shell,
      /\bappFormRevision\s*:\s*0\b/,
      'the form needs a monotonic revision in addition to the dirty flag',
    );

    const loadSummary = scriptSection(
      'async function loadAdminSummary()',
      'async function loadProjectQuota(',
    );
    const requestAt = loadSummary.indexOf("await request('/admin/summary')");
    assert.notEqual(requestAt, -1, 'loadAdminSummary must still fetch the admin snapshot');

    const beforeRequest = loadSummary.slice(0, requestAt);
    const afterRequest = loadSummary.slice(requestAt);
    const capturedRevision = beforeRequest.match(
      /const\s+([A-Za-z_$][\w$]*)\s*=\s*state\.appFormRevision\b/,
    );
    assert.ok(
      capturedRevision,
      'capture the form revision alongside editingAppId before awaiting the summary',
    );
    const currentAppId = afterRequest.match(
      /const\s+([A-Za-z_$][\w$]*)\s*=\s*String\(appForm\.elements\.id\.value/,
    );
    assert.ok(
      currentAppId,
      'read the live app id after the request resolves instead of trusting the captured id',
    );

    const revisionName = capturedRevision[1];
    const currentAppIdName = currentAppId[1];
    const revisionComparison =
      String.raw`(?:state\.appFormRevision\s*===\s*${revisionName}|${revisionName}\s*===\s*state\.appFormRevision)`;
    const idComparison =
      String.raw`(?:${currentAppIdName}\s*===\s*editingAppId|editingAppId\s*===\s*${currentAppIdName})`;
    const sameSnapshotGuard = new RegExp(
      String.raw`(?:${revisionComparison}\s*&&\s*${idComparison}|${idComparison}\s*&&\s*${revisionComparison})`,
    );
    assertContains(
      afterRequest,
      sameSnapshotGuard,
      'revision and current app id must be checked together before stale form state is applied',
    );

    const guardAt = afterRequest.search(sameSnapshotGuard);
    const repopulateAt = afterRequest.indexOf('populateAppForm(editingApp)');
    assert.notEqual(repopulateAt, -1, 'the regression test expects the existing form refresh path');
    assert.ok(
      guardAt >= 0 && guardAt < repopulateAt,
      'the stale-response guard must run before populateAppForm',
    );
  });

  it('submits the explicit model access policy and confirms the updated app identity', () => {
    const submit = scriptSection(
      "appForm.addEventListener('submit'",
      "appReset.addEventListener('click'",
    );

    assertContains(
      submit,
      /\bmodelAccess\s*:/,
      'the app payload must distinguish all-model access from a custom model snapshot',
    );
    assertContains(
      submit,
      /response\.app(?:\?\.|\.)id\s*!==\s*id/,
      'a successful PUT must still be rejected if the server confirms a different app id',
    );

    const identityCheckAt = submit.search(/response\.app(?:\?\.|\.)id\s*!==\s*id/);
    const successMessageAt = submit.indexOf("'App updated");
    assert.ok(identityCheckAt >= 0, 'missing response identity check');
    assert.ok(
      successMessageAt === -1 || identityCheckAt < successMessageAt,
      'the response app id must be checked before showing update success',
    );
  });

  it('offers activation and confirmed removal only for revoked apps', () => {
    const render = scriptSection('function renderApps(apps)', 'function formatAttemptTarget(');
    assertContains(render, /app\.revokedAt[\s\S]*data-action="activate"[\s\S]*data-action="remove"/u, 'revoked rows need activate and remove actions');
    assertContains(render, /data-action="edit"[\s\S]*data-action="rotate"[\s\S]*data-action="revoke"/u, 'active rows retain their normal actions');

    const handler = scriptSection("appsTable.addEventListener('click'", "interactionsTable.addEventListener('click'");
    assertContains(handler, /action === 'activate'[\s\S]*window\.confirm[\s\S]*\/activate/u, 'activation requires confirmation and its dedicated endpoint');
    assertContains(handler, /action === 'remove'[\s\S]*window\.confirm[\s\S]*method: 'DELETE'/u, 'permanent removal requires confirmation and DELETE');
    assertContains(handler, /openAppKeyModal\('New API key for reactivated/u, 'reactivation must expose the new one-time key');
  });
});
