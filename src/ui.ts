import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { codexAccountHtml, codexAccountScript, codexQuotaHtml } from './codex/dashboard.js';

const UI_DIR = path.dirname(fileURLToPath(import.meta.url));

export function loadUiAsset(fileName: string): Buffer | null {
  if (!/^[A-Za-z0-9_.-]+$/.test(fileName)) return null;
  try {
    const assetPath = path.resolve(UI_DIR, '../docs/assets', fileName);
    return readFileSync(assetPath);
  } catch {
    return null;
  }
}

function loadPngDataUri(fileName: string): string {
  const buffer = loadUiAsset(fileName);
  return buffer ? `data:image/png;base64,${buffer.toString('base64')}` : '';
}

const UI_ICON_DATA_URI = loadPngDataUri('GemRouter_Icon_logo256.png');

function gemRouterFaviconSvgUri(): string {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#06080e"/><polygon points="32,5 57,19.5 57,44.5 32,59 7,44.5 7,19.5" fill="#0b1019" stroke="#1e293b" stroke-width="2"/><polygon points="32,12 49,24 42,48 22,48 15,24" fill="rgba(0,242,254,0.12)" stroke="#00f2fe" stroke-width="2.6"/><polyline points="15,24 32,31 49,24" fill="none" stroke="#e2e8f0" stroke-width="2"/><line x1="32" y1="12" x2="32" y2="31" stroke="#00f2fe" stroke-width="2"/><line x1="32" y1="31" x2="22" y2="48" stroke="#c084fc" stroke-width="2"/><line x1="32" y1="31" x2="42" y2="48" stroke="#00ff88" stroke-width="2"/><rect x="28" y="27" width="8" height="8" fill="#00ff88"/></svg>';
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function gemRouterBrandSvg(): string {
  return `<svg class="brand-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true">
    <polygon points="32,4 58,19 58,45 32,60 6,45 6,19" stroke="var(--border-highlight)" stroke-width="2" fill="var(--bg-panel)"/>
    <polygon points="32,7 55,20.5 55,43.5 32,57 9,43.5 9,20.5" stroke="var(--neon-cyan)" stroke-opacity="0.35" stroke-width="1.2" fill="none"/>
    <polygon points="32,12 49,24 42,48 22,48 15,24" stroke="var(--neon-cyan)" stroke-width="2.5" fill="rgba(0, 242, 254, 0.08)" stroke-linejoin="miter"/>
    <polyline points="15,24 32,31 49,24" stroke="var(--text-main)" stroke-width="2" stroke-linejoin="miter"/>
    <line x1="32" y1="12" x2="32" y2="31" stroke="var(--neon-cyan)" stroke-width="2"/>
    <line x1="32" y1="31" x2="22" y2="48" stroke="var(--neon-purple)" stroke-width="2"/>
    <line x1="32" y1="31" x2="42" y2="48" stroke="var(--neon-green)" stroke-width="2"/>
    <rect x="28.5" y="27.5" width="7" height="7" fill="var(--neon-green)" stroke="var(--bg-panel)" stroke-width="1.5"/>
    <rect x="29.5" y="9.5" width="5" height="5" fill="var(--neon-cyan)"/>
    <rect x="19.5" y="45.5" width="5" height="5" fill="var(--neon-purple)"/>
    <rect x="39.5" y="45.5" width="5" height="5" fill="var(--neon-green)"/>
  </svg>`;
}

function svgIcon(name: 'activity' | 'admin' | 'api' | 'bolt' | 'browser' | 'chart' | 'health' | 'menu' | 'moon' | 'plug' | 'route' | 'sun'): string {
  const paths: Record<typeof name, string> = {
    activity: '<path d="M3 12h4l2-7 4 14 2-7h6"/>',
    admin: '<path d="M12 3l7 4v5c0 4.4-2.8 7.2-7 9-4.2-1.8-7-4.6-7-9V7l7-4z"/><path d="M9.5 12.5l1.7 1.7 3.8-4.4"/>',
    api: '<path d="M8 6H6a3 3 0 0 0 0 6h2"/><path d="M16 12h2a3 3 0 0 0 0-6h-2"/><path d="M8 18h8"/><path d="M12 6v12"/><path d="M9 9h6"/>',
    bolt: '<path d="M13 2L4 14h7l-1 8 10-13h-7l0-7z"/>',
    browser: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18"/><path d="M7 7h.01M10 7h.01"/>',
    chart: '<path d="M4 19V5"/><path d="M4 19h16"/><path d="M8 16v-5"/><path d="M12 16V8"/><path d="M16 16v-9"/>',
    health: '<path d="M20.8 8.6a5.5 5.5 0 0 0-9.1-3.9L12 5l.3-.3a5.5 5.5 0 1 1 7.8 7.8L12 20.6 3.9 12.5a5.5 5.5 0 0 1 7.8-7.8"/><path d="M7 12h3l1.5-3 2 6 1.5-3h2"/>',
    menu: '<path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/>',
    moon: '<path d="M21 14.8A8.5 8.5 0 0 1 9.2 3a7 7 0 1 0 11.8 11.8z"/>',
    plug: '<path d="M9 7V3"/><path d="M15 7V3"/><path d="M7 7h10v4a5 5 0 0 1-10 0V7z"/><path d="M12 16v5"/>',
    route: '<circle cx="6" cy="6" r="3"/><circle cx="18" cy="18" r="3"/><path d="M9 6h3a4 4 0 0 1 4 4v5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="M4.9 4.9l1.4 1.4"/><path d="M17.7 17.7l1.4 1.4"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="M4.9 19.1l1.4-1.4"/><path d="M17.7 6.3l1.4-1.4"/>',
  };
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${paths[name]}</svg>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

type DesktopFamily = 'vision' | 'decision';

function desktopQuotaPanel(family: DesktopFamily): string {
  const vision = family === 'vision';
  return `<section class="panel section" id="${family}-overview-section" hidden>
        <div class="section-head">
          <div>
            <div class="section-title-row">
              <span class="sec-num" aria-hidden="true">${vision ? 'SYS.07' : 'SYS.08'}</span>
              <h3 class="section-title">${svgIcon(vision ? 'browser' : 'route')} ${vision ? 'Vision' : 'Decision'} models</h3>
            </div>
            <p class="section-copy">${vision
              ? 'Screen analysis, grounding and Live sessions. Models used for chat share their quota with Vision.'
              : 'Gemini Decisions API for evaluating proposed actions.'}</p>
          </div>
          <div class="chip" id="${family}-overview-count"></div>
        </div>
        <div class="table-wrap">
          <table class="table responsive-table quota-table speech-quota-table">
            <thead>
              <tr><th>Model</th><th>Accounts</th><th>RPM left</th><th>TPM left</th><th>RPD used</th><th>RPD left</th></tr>
            </thead>
            <tbody id="${family}-overview-quota"></tbody>
          </table>
        </div>
        <p id="${family}-overview-reset" class="footer-note"></p>
      </section>`;
}

function desktopAccessPicker(family: DesktopFamily): string {
  const name = family === 'vision' ? 'Vision' : 'Decision';
  return `<fieldset>
                  <legend>${name} models for this app</legend>
                  <p class="footer-note">${family === 'vision'
                    ? 'Enable /vision, /v1/vision, native generateContent and Live by selecting models below.'
                    : 'Select the models that can evaluate actions via /v1beta/decisions.'} Leave empty to disable.</p>
                  <details id="${family}-models-picker" class="model-picker">
                    <summary>Select ${name} models</summary>
                    <div class="model-picker-actions">
                      <button type="button" class="secondary" id="${family}-models-select-all">Select all current</button>
                      <button type="button" class="secondary" id="${family}-models-clear">Clear</button>
                    </div>
                    <div id="${family}-models-options" class="model-picker-panel"></div>
                  </details>
                  <div id="${family}-models-summary" class="footer-note" aria-live="polite">Disabled</div>
                </fieldset>`;
}

export function renderAppShell(input: {
  projectName: string;
  modelIds: string[];
  publicBaseUrl?: string;
  socialPreviewUrl?: string;
}): string {
  const bootstrap = JSON.stringify(input).replace(/</g, '\\u003c');
  const pageTitle = `${input.projectName} — Multi-Provider AI Inference & Quota Router`;
  const pageDescription = 'GemRouter unifies Gemini API, OpenAI Codex, NVIDIA NIM, and local Ollama models behind OpenAI, DeepSeek, and Ollama compatible APIs with autonomous failover and live telemetry.';
  const canonicalTag = input.publicBaseUrl?.trim()
    ? `<link rel="canonical" href="${escapeHtml(input.publicBaseUrl.trim())}" />`
    : '';
  const socialMeta = input.socialPreviewUrl?.trim()
    ? `
    <meta name="description" content="${escapeHtml(pageDescription)}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="${escapeHtml(input.projectName)}" />
    <meta property="og:title" content="${escapeHtml(pageTitle)}" />
    <meta property="og:description" content="${escapeHtml(pageDescription)}" />
    <meta property="og:url" content="${escapeHtml(input.publicBaseUrl?.trim() ?? '')}" />
    <meta property="og:image" content="${escapeHtml(input.socialPreviewUrl.trim())}" />
    <meta property="og:image:secure_url" content="${escapeHtml(input.socialPreviewUrl.trim())}" />
    <meta property="og:image:type" content="image/png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${escapeHtml(pageTitle)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(pageTitle)}" />
    <meta name="twitter:description" content="${escapeHtml(pageDescription)}" />
    <meta name="twitter:image" content="${escapeHtml(input.socialPreviewUrl.trim())}" />
    <meta name="twitter:image:src" content="${escapeHtml(input.socialPreviewUrl.trim())}" />
    <meta name="telegram:description" content="${escapeHtml(pageDescription)}" />
    <meta name="discord:description" content="${escapeHtml(pageDescription)}" />`
    : `<meta name="description" content="${escapeHtml(pageDescription)}" />`;
  const faviconTag = `<link rel="icon" type="image/svg+xml" href="${gemRouterFaviconSvgUri()}" />${
    UI_ICON_DATA_URI ? `\n    <link rel="alternate icon" type="image/png" href="${UI_ICON_DATA_URI}" />` : ''
  }`;
  const brandMark = gemRouterBrandSvg();
  const brandTitle = `<span class="hud-brand-title">Gem<span>Router</span></span><span class="hud-brand-sub">AI // ROUTER</span>`;
  const hiddenSocialPreview = input.socialPreviewUrl?.trim()
    ? `
    <img
      src="${escapeHtml(input.socialPreviewUrl.trim())}"
      alt="${escapeHtml(pageTitle)}"
      width="1200"
      height="630"
      aria-hidden="true"
      style="position:absolute; left:-9999px; top:-9999px; width:1px; height:1px; opacity:0;"
    />`
    : '';
  return `<!doctype html>
<html lang="en" data-theme="dark">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(pageTitle)}</title>
    ${canonicalTag}
    ${socialMeta}
    ${faviconTag}
    <script>
      (function () {
        try {
          var saved = localStorage.getItem('gemrouter-theme');
          var theme = saved === 'light' || saved === 'dark' ? saved : 'dark';
          document.documentElement.setAttribute('data-theme', theme);
        } catch (_) {}
      })();
    </script>
    <style>
      @font-face {
        font-family: "JetBrains Mono";
        font-style: normal;
        font-weight: 100 800;
        font-display: swap;
        src: url("/assets/jetbrains-mono-latin.woff2") format("woff2");
      }
      :root, [data-theme="dark"] {
        color-scheme: dark;
        --bg-deep: #06080e;
        --bg-panel: #0b1019;
        --bg-panel-header: #101724;
        --bg-subpod: #0e1420;
        --bg-hover: #162032;

        --border-line: #1e293b;
        --border-highlight: #334155;
        --border-active: #00f2fe;

        --text-main: #e2e8f0;
        --text-muted: #91a1b8;
        --text-dim: #7b8ba3;

        --neon-cyan: #00f2fe;
        --neon-purple: #c084fc;
        --neon-green: #00ff88;
        --neon-amber: #ffb000;
        --neon-red: #ff3366;
        --sec-num-fg: #06080e;

        --panel-bevel-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.05), 0 4px 16px rgba(0, 0, 0, 0.6);
        --font-mono: "JetBrains Mono", "IBM Plex Mono", "SFMono-Regular", ui-monospace, Menlo, Consolas, monospace;

        --bg: var(--bg-deep);
        --bg-soft: var(--bg-panel);
        --surface: var(--bg-panel);
        --surface-strong: var(--bg-panel-header);
        --surface-muted: var(--bg-subpod);
        --line: var(--border-line);
        --line-strong: var(--border-highlight);
        --border: var(--border-line);
        --text: var(--text-main);
        --muted: var(--text-muted);
        --accent: var(--neon-cyan);
        --accent-soft: var(--neon-purple);
        --good: var(--neon-green);
        --warn: var(--neon-amber);
        --bad: var(--neon-red);
        --shadow: var(--panel-bevel-shadow);
        --radius: 0px;
        --radius-sm: 0px;
        --frame-gap: 14px;
        --frame-pad: 16px;
      }
      [data-theme="light"] {
        color-scheme: light;
        --bg-deep: #e2e8f0;
        --bg-panel: #f8fafc;
        --bg-panel-header: #eef2f6;
        --bg-subpod: #f1f5f9;
        --bg-hover: #e2e8f0;

        --border-line: #cbd5e1;
        --border-highlight: #94a3b8;
        --border-active: #0284c7;

        --text-main: #0f172a;
        --text-muted: #475569;
        --text-dim: #64748b;

        --neon-cyan: #0284c7;
        --neon-purple: #9333ea;
        --neon-green: #059669;
        --neon-amber: #d97706;
        --neon-red: #e11d48;
        --sec-num-fg: #ffffff;

        --panel-bevel-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.8), 0 2px 8px rgba(0, 0, 0, 0.08);
      }
      * { box-sizing: border-box; border-radius: 0 !important; }
      html, body { min-height: 100%; }
      body {
        margin: 0;
        background-color: var(--bg-deep);
        color: var(--text-main);
        font-family: var(--font-mono);
        font-size: 13px;
        line-height: 1.45;
        font-variant-numeric: tabular-nums;
        overflow-x: hidden;
        position: relative;
      }
      a { color: inherit; text-decoration: none; }
      button, input, textarea, select { font: inherit; }
      h1, h2, h3, h4, p { margin: 0; }
      .hidden { display: none !important; }

      /* Ambient Cyber-Instrumentation Grid & CRT Overlays */
      .cyber-grid-canvas {
        position: fixed;
        inset: 0;
        pointer-events: none;
        z-index: 0;
        background-image:
          linear-gradient(to right, rgba(0, 242, 254, 0.032) 1px, transparent 1px),
          linear-gradient(to bottom, rgba(0, 242, 254, 0.032) 1px, transparent 1px);
        background-size: 24px 24px;
      }
      [data-theme="light"] .cyber-grid-canvas {
        background-image:
          linear-gradient(to right, rgba(2, 132, 199, 0.06) 1px, transparent 1px),
          linear-gradient(to bottom, rgba(2, 132, 199, 0.06) 1px, transparent 1px);
      }
      .crt-overlay {
        position: fixed;
        inset: 0;
        pointer-events: none;
        z-index: 1200;
        opacity: 0.14;
        background: repeating-linear-gradient(
          0deg,
          rgba(0, 0, 0, 0.45),
          rgba(0, 0, 0, 0.45) 1px,
          transparent 1px,
          transparent 2px
        );
      }
      .vignette-overlay {
        position: fixed;
        inset: 0;
        pointer-events: none;
        z-index: 1199;
        background: radial-gradient(circle at center, transparent 68%, rgba(0, 0, 0, 0.48) 100%);
      }
      [data-theme="light"] .crt-overlay { opacity: 0; display: none; }
      [data-theme="light"] .vignette-overlay { opacity: 0.08; }

      ::-webkit-scrollbar { width: 8px; height: 8px; }
      ::-webkit-scrollbar-track { background: var(--bg-deep); }
      ::-webkit-scrollbar-thumb { background: var(--border-highlight); border: 1px solid var(--bg-deep); }
      ::-webkit-scrollbar-thumb:hover { background: var(--neon-cyan); }

      .app-shell {
        position: relative;
        z-index: 10;
        max-width: 1600px;
        width: calc(100vw - 32px);
        margin: 16px auto 36px;
        display: grid;
        gap: 16px;
      }
      .panel {
        background: var(--bg-panel);
        border: 1px solid var(--border-line);
        box-shadow: var(--panel-bevel-shadow);
        position: relative;
        overflow: visible;
        min-width: 0;
        max-width: 100%;
      }
      .panel > * { position: relative; z-index: 1; }

      /* Cockpit Sticky Top Bar */
      .site-header {
        position: sticky;
        top: 0;
        z-index: 100;
        width: 100%;
        background: var(--bg-panel-header);
        border: 0;
        border-bottom: 2px solid var(--border-line);
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.28);
        padding: 8px 18px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }
      [data-theme="light"] .site-header {
        box-shadow: 0 2px 10px rgba(15, 23, 42, 0.08);
      }
      .hud-header-left {
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
      }
      .brand {
        display: flex;
        align-items: center;
        gap: 10px;
      }
      .hud-brand-box {
        display: inline-flex;
        align-items: center;
        gap: 10px;
        background: var(--bg-panel);
        border: 1px solid var(--border-highlight);
        padding: 4px 10px 4px 6px;
        flex: none;
      }
      .brand-mark {
        width: 30px;
        height: 30px;
        display: grid;
        place-items: center;
        background: none;
        border: 0;
        flex: 0 0 auto;
      }
      .brand-svg, .brand-mark img {
        display: block;
        width: 100%;
        height: 100%;
        object-fit: contain;
      }
      .brand-copy {
        display: flex;
        align-items: baseline;
        gap: 8px;
        white-space: nowrap;
      }
      .hud-brand-title {
        font-size: 15px;
        font-weight: 800;
        letter-spacing: 0.04em;
        color: var(--text-main);
      }
      .hud-brand-title span { color: var(--neon-cyan); }
      .hud-brand-sub {
        font-size: 10px;
        font-weight: 700;
        color: var(--text-muted);
        letter-spacing: 0.08em;
      }
      .hud-chassis-tag {
        font-size: 11px;
        color: var(--text-muted);
        display: flex;
        align-items: center;
        gap: 6px;
        white-space: nowrap;
      }
      .tag-bracket { color: var(--neon-cyan); font-weight: 800; }
      .tag-sep { color: var(--text-dim); }
      .hud-header-center {
        display: flex;
        align-items: center;
        justify-content: center;
        min-width: 0;
      }
      .hud-telemetry-pill {
        background: var(--bg-panel);
        border: 1px solid var(--border-highlight);
        padding: 5px 11px;
        display: inline-flex;
        align-items: center;
        gap: 8px;
        font-size: 11px;
        min-width: 0;
        max-width: 100%;
      }
      .pill-dot {
        width: 7px;
        height: 7px;
        flex: none;
        background: var(--neon-green);
        box-shadow: 0 0 8px var(--neon-green);
      }
      .pill-label {
        color: var(--text-muted);
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.06em;
        white-space: nowrap;
      }
      .pill-value {
        color: var(--text-main);
        font-weight: 700;
        letter-spacing: 0.04em;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .nav-actions, .button-row, .meta-row, .chip-row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
      }
      .site-header .nav-actions { flex: none; flex-wrap: nowrap; }
      .icon-btn {
        position: relative;
        width: 36px;
        height: 36px;
        padding: 0;
        display: inline-grid;
        place-items: center;
        border: 1px solid var(--border-highlight);
        background: var(--bg-panel);
        color: var(--text-main);
        cursor: pointer;
        text-decoration: none;
        transition: all 0.14s ease;
      }
      .icon-btn:hover, button.icon-btn:hover:not(:disabled) {
        background: var(--bg-hover);
        border-color: var(--neon-cyan);
        color: var(--neon-cyan);
      }
      .icon-btn:focus-visible {
        outline: 2px solid var(--neon-cyan);
        outline-offset: 2px;
      }
      .icon-btn .icon { width: 17px; height: 17px; }
      .icon-btn.is-loading { pointer-events: none; }
      .icon-btn.is-loading .icon { visibility: hidden; }
      .icon-btn.is-loading::after {
        content: "";
        position: absolute;
        inset: 0;
        margin: auto;
        width: 16px;
        height: 16px;
        border: 2px solid var(--border-highlight);
        border-top-color: var(--neon-cyan);
        border-radius: 50% !important;
        animation: icon-spin 0.5s linear infinite;
      }
      @keyframes icon-spin { to { transform: rotate(360deg); } }
      .icon {
        width: 16px;
        height: 16px;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.85;
        stroke-linecap: square;
        stroke-linejoin: miter;
        flex: 0 0 auto;
      }

      /* Chips & Badges */
      .chip, .ghost-link {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 4px 9px;
        border: 1px solid var(--border-highlight);
        background: var(--bg-subpod);
        color: var(--text-muted);
        font-size: 11px;
        font-weight: 600;
        letter-spacing: 0.03em;
      }
      .chip.good { color: var(--neon-green); border-color: var(--neon-green); background: rgba(0, 255, 136, 0.07); }
      .chip.warn { color: var(--neon-amber); border-color: var(--neon-amber); background: rgba(255, 176, 0, 0.08); }
      .chip.bad { color: var(--neon-red); border-color: var(--neon-red); background: rgba(255, 51, 102, 0.09); }
      [data-theme="light"] .chip.good { background: rgba(5, 150, 105, 0.08); }
      [data-theme="light"] .chip.warn { background: rgba(217, 119, 6, 0.09); }
      [data-theme="light"] .chip.bad { background: rgba(225, 29, 72, 0.08); }

      /* Flush Panel Bracket Header (Signature YED1Z / RPC HUD bar) */
      .panel-header-bracket {
        background: var(--bg-panel-header);
        border-bottom: 1px solid var(--border-line);
        padding: 9px 16px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
      }
      .bracket-title {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }
      .sec-num {
        background: var(--neon-cyan);
        color: var(--sec-num-fg);
        font-weight: 800;
        font-size: 10px;
        padding: 2px 6px;
        letter-spacing: 0.06em;
        line-height: 1.3;
        flex: none;
      }
      .sec-name {
        font-size: 12px;
        font-weight: 700;
        letter-spacing: 0.06em;
        color: var(--text-main);
        text-transform: uppercase;
      }
      .bracket-status {
        display: flex;
        align-items: center;
        gap: 7px;
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.06em;
        color: var(--text-muted);
      }
      .status-pip {
        width: 7px;
        height: 7px;
        background: var(--neon-green);
        box-shadow: 0 0 6px var(--neon-green);
        flex: none;
      }

      /* Section 00: Hero Topology & Live Pulse */
      .hero {
        padding: 0;
        overflow: visible;
      }
      .hero-body {
        display: grid;
        grid-template-columns: minmax(300px, 0.85fr) minmax(460px, 1.15fr);
        gap: 1px;
        background: var(--border-line);
      }
      .hero-copy {
        background: var(--bg-panel);
        padding: 16px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: 14px;
      }
      .hero-pitch {
        display: grid;
        gap: 8px;
      }
      .eyebrow {
        display: inline-flex;
        align-items: center;
        width: fit-content;
        gap: 8px;
        padding: 3px 9px;
        border: 1px solid var(--neon-cyan);
        background: rgba(0, 242, 254, 0.08);
        color: var(--neon-cyan);
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.14em;
        text-transform: uppercase;
      }
      [data-theme="light"] .eyebrow {
        background: rgba(2, 132, 199, 0.08);
      }
      .hero-headline {
        font-size: clamp(20px, 2.2vw, 28px);
        line-height: 1.12;
        font-weight: 800;
        letter-spacing: -0.02em;
        color: var(--text-main);
      }
      .hero-headline span { color: var(--neon-cyan); }
      .hero-lead {
        color: var(--text-muted);
        font-size: 12px;
        line-height: 1.55;
        max-width: 58ch;
      }
      .source-grid {
        background: var(--bg-panel);
        padding: 16px;
        display: grid;
        gap: 10px;
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }
      .source-card {
        height: 100%;
        padding: 12px;
        display: flex;
        flex-direction: column;
        gap: 8px;
        background: var(--bg-subpod);
        border: 1px solid var(--border-line);
        border-top: 2px solid var(--border-highlight);
        transition: border-color 0.15s ease;
      }
      .source-card:hover {
        border-color: var(--border-highlight);
        border-top-color: var(--neon-cyan);
      }
      .source-card-tag {
        font-size: 10px;
        font-weight: 800;
        letter-spacing: 0.08em;
        color: var(--neon-cyan);
      }
      .source-card strong {
        display: flex;
        align-items: center;
        gap: 8px;
        padding-bottom: 8px;
        border-bottom: 1px solid var(--border-line);
        font-size: 13px;
        font-weight: 700;
        color: var(--text-main);
      }
      .source-card p {
        margin: 0;
        color: var(--text-muted);
        font-size: 12px;
        line-height: 1.5;
      }
      .activity-strip {
        padding: 10px 12px;
        border: 1px solid var(--border-line);
        background: var(--bg-subpod);
      }
      .activity-head {
        display: flex;
        justify-content: space-between;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px 12px;
        color: var(--text-muted);
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.1em;
        text-transform: uppercase;
      }
      .activity-meta {
        display: inline-flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 10px;
      }
      .ecg-bpm {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 2px 7px;
        border: 1px solid rgba(0, 242, 254, 0.36);
        background: rgba(0, 242, 254, 0.08);
        color: var(--neon-cyan);
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.08em;
        transition: border-color 140ms ease, color 140ms ease, background 140ms ease, box-shadow 140ms ease;
      }
      .ecg-bpm::before {
        content: "";
        width: 6px;
        height: 6px;
        background: currentColor;
        box-shadow: 0 0 6px currentColor;
      }
      .ecg-bpm.pulse-hit {
        box-shadow: 0 0 10px rgba(0, 242, 254, 0.45);
      }
      .ecg-bpm.warn {
        border-color: rgba(255, 184, 0, 0.5);
        background: rgba(255, 184, 0, 0.1);
        color: var(--neon-amber);
      }
      .ecg-bpm.bad {
        border-color: rgba(255, 59, 92, 0.52);
        background: rgba(255, 59, 92, 0.12);
        color: var(--neon-red);
      }
      #activity-label { color: var(--neon-green); }
      .heartbeat {
        position: relative;
        height: 86px;
        margin-top: 8px;
        overflow: hidden;
        border: 1px solid var(--border-highlight);
        background:
          linear-gradient(rgba(0, 242, 254, 0.09) 1px, transparent 1px),
          linear-gradient(90deg, rgba(0, 242, 254, 0.09) 1px, transparent 1px),
          linear-gradient(rgba(0, 242, 254, 0.03) 1px, transparent 1px),
          linear-gradient(90deg, rgba(0, 242, 254, 0.03) 1px, transparent 1px),
          #04070d;
        background-size: 28px 28px, 28px 28px, 7px 7px, 7px 7px;
      }
      [data-theme="light"] .heartbeat {
        background:
          linear-gradient(rgba(2, 132, 199, 0.14) 1px, transparent 1px),
          linear-gradient(90deg, rgba(2, 132, 199, 0.14) 1px, transparent 1px),
          linear-gradient(rgba(2, 132, 199, 0.05) 1px, transparent 1px),
          linear-gradient(90deg, rgba(2, 132, 199, 0.05) 1px, transparent 1px),
          #07101c;
        background-size: 28px 28px, 28px 28px, 7px 7px, 7px 7px;
      }
      [data-theme="light"] .ecg-bpm {
        border-color: rgba(2, 132, 199, 0.35);
        background: rgba(2, 132, 199, 0.09);
      }
      #ecg-canvas {
        display: block;
        width: 100%;
        height: 100%;
      }
      .nav-menu { position: relative; }
      .menu-popover {
        position: absolute;
        top: calc(100% + 10px);
        right: 0;
        width: min(440px, calc(100vw - 24px));
        padding: 14px;
        background: var(--bg-panel);
        border: 1px solid var(--neon-cyan);
        box-shadow: 0 16px 42px rgba(0, 0, 0, 0.65);
        z-index: 999;
      }
      .menu-links {
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
        margin-bottom: 14px;
      }
      .hero-card {
        padding: 14px;
        background: var(--bg-subpod);
        border: 1px solid var(--border-line);
      }
      .hero-card h2 {
        font-size: 14px;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: var(--neon-cyan);
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .hero-card p {
        margin-top: 8px;
        color: var(--text-muted);
        font-size: 12px;
        line-height: 1.55;
      }
      form, .stack {
        display: grid;
        gap: 12px;
      }
      fieldset {
        margin: 4px 0;
        padding: 12px;
        border: 1px solid var(--border-highlight);
        background: var(--bg-subpod);
        display: grid;
        gap: 10px;
      }
      legend {
        padding: 0 8px;
        font-size: 10px;
        font-weight: 800;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--neon-cyan);
      }
      label {
        display: grid;
        gap: 6px;
        color: var(--text-muted);
        font-size: 11px;
        font-weight: 600;
        letter-spacing: 0.04em;
      }
      .form-field {
        display: grid;
        gap: 6px;
        color: var(--text-muted);
        font-size: 11px;
        font-weight: 600;
      }
      input, textarea, select, .input {
        width: 100%;
        padding: 9px 12px;
        color: var(--text-main);
        background: var(--bg-subpod);
        border: 1px solid var(--border-highlight);
        font-family: var(--font-mono);
        font-size: 12px;
        transition: border-color 0.14s ease;
      }
      input:focus, textarea:focus, select:focus, .input:focus {
        outline: none;
        border-color: var(--neon-cyan);
      }
      textarea {
        min-height: 116px;
        resize: vertical;
      }
      .compact-textarea {
        min-height: 44px;
        max-height: 180px;
        overflow: auto;
        resize: vertical;
      }
      .prompt-user-textarea {
        min-height: 84px;
        border-color: var(--border-highlight);
      }
      .prompt-user-textarea:focus {
        border-color: var(--neon-green);
      }
      button, button.primary {
        border: 1px solid var(--neon-cyan);
        padding: 9px 14px;
        color: var(--neon-cyan);
        background: rgba(0, 242, 254, 0.1);
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        cursor: pointer;
        transition: all 0.14s ease;
      }
      [data-theme="light"] button, [data-theme="light"] button.primary {
        background: rgba(2, 132, 199, 0.08);
      }
      button:hover:not(:disabled), button.primary:hover:not(:disabled) {
        background: var(--neon-cyan);
        color: var(--sec-num-fg);
      }
      button.secondary {
        background: var(--bg-panel);
        border-color: var(--border-highlight);
        color: var(--text-main);
      }
      button.secondary:hover:not(:disabled) {
        background: var(--bg-hover);
        border-color: var(--neon-cyan);
        color: var(--neon-cyan);
      }
      button.warn {
        background: rgba(255, 176, 0, 0.1);
        border-color: var(--neon-amber);
        color: var(--neon-amber);
      }
      button.warn:hover:not(:disabled) {
        background: var(--neon-amber);
        color: #06080e;
      }
      button.bad {
        background: rgba(255, 51, 102, 0.12);
        border-color: var(--neon-red);
        color: var(--neon-red);
      }
      button.bad:hover:not(:disabled) {
        background: var(--neon-red);
        color: #ffffff;
      }
      button:disabled { opacity: 0.48; cursor: not-allowed; }
      .status {
        min-height: 18px;
        color: var(--text-muted);
        font-size: 11px;
      }
      .main-grid {
        display: grid;
        gap: 16px;
      }
      #admin-dashboard {
        display: grid;
        gap: 16px;
      }
      .section {
        padding: var(--frame-pad);
      }
      .section-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 12px;
        margin-bottom: 14px;
      }
      section.panel.section > .section-head {
        background: var(--bg-panel-header);
        border-bottom: 1px solid var(--border-line);
        margin: calc(var(--frame-pad) * -1) calc(var(--frame-pad) * -1) 16px;
        padding: 10px var(--frame-pad);
      }
      .section-body .section-head {
        margin: 18px 0 12px;
        padding-bottom: 8px;
        border-bottom: 1px solid var(--border-line);
      }
      .section-title-row {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }
      .section-head-actions {
        display: inline-flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-end;
        gap: 8px;
        margin-left: auto;
      }
      .section-title {
        font-size: 13px;
        font-weight: 700;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: var(--text-main);
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .section-copy {
        margin-top: 6px;
        color: var(--text-muted);
        font-size: 12px;
        line-height: 1.5;
      }
      .stats-grid {
        display: grid;
        gap: 10px;
        grid-template-columns: repeat(4, minmax(0, 1fr));
      }
      .card {
        padding: 14px;
        background: var(--bg-subpod);
        border: 1px solid var(--border-line);
        border-top: 2px solid var(--neon-cyan);
        position: relative;
      }
      .label {
        color: var(--text-muted);
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.1em;
        text-transform: uppercase;
      }
      .metric {
        margin-top: 8px;
        font-size: 26px;
        font-weight: 800;
        letter-spacing: -0.02em;
        color: var(--text-main);
      }
      .metric-sub {
        margin-top: 6px;
        color: var(--text-muted);
        font-size: 11px;
      }
      .chart-grid, .shell-grid {
        display: grid;
        gap: 14px;
        grid-template-columns: 1.15fr 0.85fr;
      }
      .apps-shell {
        grid-template-columns: minmax(260px, 0.58fr) minmax(600px, 1.42fr);
        align-items: start;
      }
      .chart-card {
        display: grid;
        gap: 12px;
        align-content: start;
      }
      .chart-card > .section-head {
        margin: 0;
        padding-bottom: 10px;
        border-bottom: 1px solid var(--border-line);
      }
      .chart-frame {
        position: relative;
        min-height: 220px;
        padding: 14px;
        background: var(--bg-subpod);
        border: 1px solid var(--border-line);
        overflow-x: auto;
        min-width: 0;
      }
      .bar-chart {
        height: 188px;
        display: grid;
        grid-auto-flow: column;
        grid-auto-columns: minmax(8px, 1fr);
        align-items: end;
        gap: 6px;
      }
      .bar-column {
        display: grid;
        gap: 6px;
        align-items: end;
      }
      .bar-stack {
        position: relative;
        height: 160px;
        display: flex;
        align-items: flex-end;
        justify-content: center;
      }
      .bar {
        width: 100%;
        min-height: 4px;
        background: linear-gradient(180deg, var(--neon-cyan), var(--neon-green));
      }
      .bar.fail {
        position: absolute;
        bottom: 0;
        width: 100%;
        background: linear-gradient(180deg, var(--neon-red), var(--neon-amber));
      }
      .bar-label {
        color: var(--text-muted);
        font-size: 10px;
        text-align: center;
      }
      .route-list {
        display: grid;
        gap: 12px;
      }
      .route-item {
        display: grid;
        gap: 6px;
      }
      .route-meta {
        display: flex;
        justify-content: space-between;
        gap: 12px;
        font-size: 12px;
      }
      .route-track {
        overflow: hidden;
        height: 9px;
        background: var(--bg-deep);
        border: 1px solid var(--border-line);
      }
      .route-fill {
        height: 100%;
        background: linear-gradient(90deg, var(--neon-cyan), var(--neon-green));
      }
      .role-banner {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        padding: 12px 16px;
        background: var(--bg-panel-header);
        border: 1px solid var(--border-line);
        border-left: 3px solid var(--neon-green);
      }
      .role-banner strong {
        font-size: 13px;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: var(--neon-green);
      }
      .role-banner.is-critical {
        background: rgba(255, 51, 102, 0.12);
        border-color: var(--neon-red);
        border-left: 3px solid var(--neon-red);
      }
      .role-banner.is-critical strong {
        color: var(--neon-red);
      }
      .response-box, .mono-box {
        min-height: 200px;
        padding: 12px 14px;
        background: var(--bg-subpod);
        border: 1px solid var(--border-line);
        white-space: pre-wrap;
        line-height: 1.6;
        overflow: auto;
        font-size: 12px;
      }
      .response-box.markdown-body { white-space: normal; }
      .response-box.markdown-body > :first-child { margin-top: 0; }
      .response-box.markdown-body > :last-child { margin-bottom: 0; }
      .response-box.markdown-body h1,
      .response-box.markdown-body h2,
      .response-box.markdown-body h3 {
        margin: 1.1em 0 0.45em;
        line-height: 1.2;
      }
      .response-box.markdown-body p,
      .response-box.markdown-body ul,
      .response-box.markdown-body ol,
      .response-box.markdown-body blockquote,
      .response-box.markdown-body pre {
        margin: 0.75em 0;
      }
      .response-box.markdown-body ul,
      .response-box.markdown-body ol {
        padding-left: 1.35em;
      }
      .response-box.markdown-body blockquote {
        padding-left: 12px;
        border-left: 2px solid var(--neon-cyan);
        color: var(--text-muted);
      }
      .response-box.markdown-body code {
        padding: 0.1em 0.35em;
        background: var(--bg-hover);
      }
      .response-box.markdown-body pre code {
        display: block;
        padding: 12px;
        overflow: auto;
        background: var(--bg-deep);
        border: 1px solid var(--border-line);
      }
      .response-box.markdown-body a { color: var(--neon-cyan); text-decoration: underline; }
      .prompt-response-box {
        border-color: var(--border-highlight);
      }
      .mono-box, .footer-note, .mono {
        font-family: var(--font-mono);
      }
      .footer-note {
        color: var(--text-muted);
        font-size: 11px;
        line-height: 1.55;
      }
      .table-wrap {
        overflow: auto;
        border: 1px solid var(--border-line);
        background: var(--bg-panel);
      }
      .table {
        width: 100%;
        border-collapse: collapse;
        min-width: 720px;
      }
      .table th, .table td {
        padding: 10px 12px;
        vertical-align: middle;
        border-bottom: 1px solid var(--border-line);
        font-size: 12px;
      }
      .table th {
        text-align: left;
        background: var(--bg-panel-header);
        border-bottom: 2px solid var(--border-highlight);
        color: var(--text-muted);
        text-transform: uppercase;
        letter-spacing: 0.08em;
        font-size: 10px;
        font-weight: 700;
      }
      .table tbody tr:nth-child(even) {
        background: rgba(148, 163, 184, 0.03);
      }
      .table tbody tr:hover {
        background: var(--bg-hover);
      }
      .quota-shell {
        grid-template-columns: minmax(300px, 0.78fr) minmax(420px, 1.22fr);
        align-items: start;
      }
      .accounts-table { min-width: 0; }
      .accounts-table th, .accounts-table td { padding: 10px 12px; }
      .accounts-table th:nth-child(1), .accounts-table td:nth-child(1) { width: 26%; }
      .accounts-table th:nth-child(2), .accounts-table td:nth-child(2) { width: 34%; }
      .accounts-table th:nth-child(3), .accounts-table td:nth-child(3) { width: 12%; }
      .accounts-table th:nth-child(4), .accounts-table td:nth-child(4) { width: 28%; }
      .quota-table { min-width: 0; }
      .quota-table th, .quota-table td { white-space: normal; overflow-wrap: anywhere; }
      .quota-table th:nth-child(1), .quota-table td:nth-child(1) { width: 16%; }
      .quota-table th:nth-child(2), .quota-table td:nth-child(2) { width: 22%; }
      .quota-table th:nth-child(3), .quota-table td:nth-child(3),
      .quota-table th:nth-child(4), .quota-table td:nth-child(4),
      .quota-table th:nth-child(5), .quota-table td:nth-child(5) { width: 13%; }
      .quota-table th:nth-child(6), .quota-table td:nth-child(6) { width: 23%; }
      .speech-quota-table th, .speech-quota-table td { width: 14%; }
      .speech-quota-table th:nth-child(1), .speech-quota-table td:nth-child(1) { width: 34%; }
      .speech-quota-table th:nth-child(2), .speech-quota-table td:nth-child(2) { width: 10%; }
      .speech-quota-table th:nth-child(6), .speech-quota-table td:nth-child(6) { width: 14%; }
      .public-rpd-table { min-width: 0; table-layout: fixed; }
      .public-rpd-table th, .public-rpd-table td {
        padding: 7px 12px;
        vertical-align: middle;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .public-rpd-table th:nth-child(1), .public-rpd-table td:nth-child(1) { width: 34%; }
      .public-rpd-table th:nth-child(2), .public-rpd-table td:nth-child(2) { width: 14%; }
      .public-rpd-table th:nth-child(3), .public-rpd-table td:nth-child(3) { width: 22%; }
      .public-rpd-table th:nth-child(4), .public-rpd-table td:nth-child(4) { width: 16%; }
      .public-rpd-table th:nth-child(5), .public-rpd-table td:nth-child(5) { width: 14%; }
      .usage-mini-table { min-width: 0; table-layout: fixed; }
      .usage-mini-table th, .usage-mini-table td {
        padding: 7px 12px;
        vertical-align: middle;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .usage-mini-table th:nth-child(1), .usage-mini-table td:nth-child(1) { width: 42%; }
      .usage-mini-table th:nth-child(2), .usage-mini-table td:nth-child(2) { width: 18%; }
      .usage-mini-table th:nth-child(3), .usage-mini-table td:nth-child(3) { width: 24%; }
      .usage-mini-table th:nth-child(4), .usage-mini-table td:nth-child(4) { width: 16%; }
      .nvidia-models-table { min-width: 0; table-layout: fixed; }
      .nvidia-models-table th, .nvidia-models-table td {
        padding: 6px 10px;
        vertical-align: middle;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .nvidia-models-table th:nth-child(1), .nvidia-models-table td:nth-child(1) { width: 27%; }
      .nvidia-models-table th:nth-child(2), .nvidia-models-table td:nth-child(2) { width: 11%; }
      .nvidia-models-table th:nth-child(3), .nvidia-models-table td:nth-child(3) { width: 11%; }
      .nvidia-models-table th:nth-child(4), .nvidia-models-table td:nth-child(4) { width: 13%; }
      .nvidia-models-table th:nth-child(5), .nvidia-models-table td:nth-child(5) { width: 13%; }
      .nvidia-models-table th:nth-child(6), .nvidia-models-table td:nth-child(6) { width: 13%; }
      .nvidia-models-table th:nth-child(7), .nvidia-models-table td:nth-child(7) { width: 12%; }
      .nvidia-models-table .chip { padding: 1px 7px; white-space: nowrap; }
      .quota-meter {
        width: 78px;
        height: 8px;
        overflow: hidden;
        background: var(--bg-deep);
        border: 1px solid var(--border-highlight);
      }
      .quota-meter > span {
        display: block;
        height: 100%;
        min-width: 2px;
        background: var(--neon-green);
      }
      .quota-meter.warn > span { background: var(--neon-amber); }
      .quota-meter.bad > span { background: var(--neon-red); }
      .codex-quota-table .quota-meter { width: 100%; min-width: 76px; max-width: 180px; }
      .codex-account-controls { display: flex; align-items: end; flex-wrap: wrap; gap: 12px; margin-bottom: 12px; }
      .codex-login-link {
        display: inline-flex;
        align-items: center;
        min-height: 44px;
        padding: 10px 16px;
        border: 1px solid var(--neon-cyan);
        background: var(--bg-subpod);
        color: var(--neon-cyan);
        font-weight: 700;
        text-decoration: underline;
        text-underline-offset: 3px;
        cursor: pointer;
      }
      .codex-login-link:hover { background: var(--bg-hover); }
      .codex-login-link:focus-visible { outline: 2px solid var(--neon-cyan); outline-offset: 3px; }
      .codex-runtime-banner {
        display: flex;
        gap: 16px;
        align-items: center;
        justify-content: space-between;
        padding: 12px 14px;
        margin-bottom: 14px;
        border: 1px solid var(--neon-amber);
        border-left: 3px solid var(--neon-amber);
        background: var(--bg-subpod);
      }
      .codex-runtime-banner strong { font-size: 13px; color: var(--neon-amber); }
      .codex-runtime-controls { padding-bottom: 14px; margin-bottom: 14px; border-bottom: 1px solid var(--border-line); }
      @media (max-width: 680px) { .codex-runtime-banner { flex-direction: column; align-items: stretch; } }
      .codex-account-controls > label { min-width: 220px; flex: 1; }
      #codex-account-panel h4 { margin: 18px 0 10px; }
      #codex-account-login, .codex-usage-details { margin-top: 14px; }
      #codex-account-usage { white-space: pre-wrap; overflow-wrap: anywhere; margin-top: 10px; }
      .interactions-table { min-width: 0; table-layout: fixed; }
      .interactions-table th:nth-child(1), .interactions-table td:nth-child(1) { width: 10%; }
      .interactions-table th:nth-child(2), .interactions-table td:nth-child(2) { width: 8%; }
      .interactions-table th:nth-child(3), .interactions-table td:nth-child(3) { width: 17%; }
      .interactions-table th:nth-child(4), .interactions-table td:nth-child(4) { width: 21%; }
      .interactions-table th:nth-child(5), .interactions-table td:nth-child(5) { width: 26%; }
      .interactions-table th:nth-child(6), .interactions-table td:nth-child(6) { width: 8%; }
      .interactions-table th:nth-child(7), .interactions-table td:nth-child(7) { width: 10%; }
      .interactions-table td {
        white-space: pre-wrap;
        overflow-wrap: anywhere;
        word-break: break-word;
      }
      @media (max-width: 980px) {
        .table.responsive-table,
        .table.responsive-table thead,
        .table.responsive-table tbody,
        .table.responsive-table tr,
        .table.responsive-table th,
        .table.responsive-table td {
          display: block;
          width: 100% !important;
          min-width: 0;
        }
        .table.responsive-table thead { display: none; }
        .table.responsive-table tr {
          padding: 10px;
          border-bottom: 1px solid var(--border-line);
        }
        .table.responsive-table td {
          display: grid;
          grid-template-columns: 104px minmax(0, 1fr);
          gap: 10px;
          padding: 6px 4px;
          border-bottom: 0;
        }
        .table.responsive-table td::before {
          content: attr(data-label);
          color: var(--text-muted);
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 0.08em;
          text-transform: uppercase;
        }
      }
      iframe {
        width: 100%;
        min-height: 520px;
        border: 0;
        background: var(--bg-deep);
      }
      .auth-grid { display: grid; gap: 12px; }
      .muted { color: var(--text-muted); }
      .field-inline { display: inline-flex; align-items: center; gap: 8px; }
      .section-inline-control {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        color: var(--text-muted);
        font-size: 11px;
      }
      .section-inline-control select {
        width: auto;
        min-width: 74px;
        padding: 6px 22px 6px 10px;
      }
      .field-help {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 16px;
        height: 16px;
        border: 1px solid var(--border-highlight);
        color: var(--text-muted);
        font-size: 10px;
        font-weight: 700;
        cursor: help;
      }
      .model-picker {
        border: 1px solid var(--border-line);
        background: var(--bg-subpod);
      }
      .model-picker summary {
        padding: 10px 12px;
        cursor: pointer;
        color: var(--text-main);
        list-style: none;
        font-size: 12px;
      }
      .model-picker summary::-webkit-details-marker { display: none; }
      .model-picker summary::after { content: '▸'; float: right; color: var(--neon-cyan); }
      .model-picker[open] summary::after { content: '▾'; }
      .model-picker-panel {
        max-height: 280px;
        overflow: auto;
        border-top: 1px solid var(--border-line);
      }
      .model-access-option {
        display: flex;
        grid-template-columns: none;
        align-items: flex-start;
        gap: 8px;
        padding: 9px 12px;
        border: 1px solid var(--border-line);
        background: var(--bg-subpod);
        color: var(--text-main);
      }
      .model-access-option input { width: auto; margin-top: 2px; }
      .model-access-option .footer-note { display: block; }
      .model-picker-actions {
        display: flex;
        gap: 8px;
        padding: 8px;
        border-top: 1px solid var(--border-line);
      }
      .model-picker-actions button { flex: 1; padding: 7px 10px; }
      .model-picker-option {
        display: grid;
        gap: 2px;
        padding: 9px 12px;
        border-bottom: 1px solid var(--border-line);
      }
      .model-picker-option.is-disabled { opacity: 0.55; }
      .model-picker-option:last-child { border-bottom: 0; }
      .model-picker-option input { width: auto; margin-right: 8px; }
      .section-toggle {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        min-width: 104px;
        justify-content: center;
      }
      .section-toggle-label { font-size: 11px; }
      .section-toggle-arrow {
        display: inline-block;
        line-height: 1;
        transition: transform 0.16s ease;
      }
      .section-toggle[aria-expanded="true"] .section-toggle-arrow { transform: rotate(90deg); }
      .rpd-toggle-arrow {
        display: inline-block;
        line-height: 1;
        transition: transform 0.16s ease;
      }
      .rpd-toggle[aria-expanded="true"] .rpd-toggle-arrow { transform: rotate(90deg); }
      .model-picker-title { color: var(--text-main); font-size: 12px; font-weight: 700; }
      .apps-table { min-width: 640px; }
      .apps-table th, .apps-table td { white-space: normal; overflow-wrap: anywhere; }
      .image-preview-box {
        min-height: 220px;
        padding: 14px;
        background: var(--bg-subpod);
        border: 1px solid var(--border-line);
      }
      .image-preview-grid { display: grid; gap: 12px; }
      .image-preview-card { display: grid; gap: 10px; }
      .image-preview-card img {
        width: 100%;
        border: 1px solid var(--border-line);
        background: var(--bg-deep);
        cursor: zoom-in;
        transition: transform 0.16s ease, border-color 0.16s ease;
      }
      .image-preview-card img:hover {
        transform: translateY(-1px);
        border-color: var(--neon-cyan);
      }
      .image-preview-meta {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
      }
      .image-download-link {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 7px 12px;
        border: 1px solid var(--border-highlight);
        background: var(--bg-panel);
        color: var(--text-main);
        font-size: 11px;
        font-weight: 700;
      }
      .image-download-link:hover {
        border-color: var(--neon-cyan);
        color: var(--neon-cyan);
      }
      .image-lightbox {
        position: fixed;
        inset: 0;
        display: grid;
        place-items: center;
        padding: 28px;
        background: rgba(6, 8, 14, 0.88);
        backdrop-filter: blur(8px);
        z-index: 1500;
        cursor: zoom-out;
      }
      .image-lightbox img {
        display: block;
        max-width: min(92vw, 1440px);
        max-height: 88vh;
        width: auto;
        height: auto;
        border: 1px solid var(--neon-cyan);
        box-shadow: 0 24px 64px rgba(0, 0, 0, 0.7);
        background: var(--bg-deep);
      }
      .image-lightbox.hidden { display: none !important; }
      .key-modal {
        position: fixed;
        inset: 0;
        display: grid;
        place-items: center;
        padding: 28px;
        background: rgba(6, 8, 14, 0.88);
        backdrop-filter: blur(8px);
        z-index: 1600;
      }
      .key-modal.hidden { display: none !important; }
      .key-modal-card {
        width: min(680px, 100%);
        padding: 18px;
        border: 1px solid var(--neon-cyan);
        background: var(--bg-panel);
        box-shadow: 0 24px 64px rgba(0, 0, 0, 0.7);
      }
      .key-modal-card input[readonly] {
        font-family: var(--font-mono);
        letter-spacing: 0.01em;
      }
      .key-modal-warning {
        margin-bottom: 14px;
        color: var(--neon-amber);
        font-size: 12px;
      }

      /* Footer HUD */
      .app-footer {
        padding: 18px;
        background: var(--bg-panel);
      }
      .footer-grid {
        display: grid;
        gap: 18px;
        grid-template-columns: minmax(260px, 1.1fr) minmax(0, 1.9fr);
        align-items: start;
      }
      .footer-brand { display: grid; gap: 10px; }
      .footer-brand-top {
        display: flex;
        align-items: center;
        gap: 10px;
        font-size: 16px;
        font-weight: 800;
        letter-spacing: 0.04em;
      }
      .footer-brand-top span { color: var(--neon-cyan); }
      .footer-brand-mark { width: 28px; height: 28px; flex: 0 0 auto; }
      .footer-brand-copy {
        max-width: 34ch;
        color: var(--text-muted);
        font-size: 12px;
        line-height: 1.6;
      }
      .footer-columns {
        display: grid;
        gap: 14px;
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .footer-column { display: grid; gap: 8px; align-content: start; }
      .footer-column h4 {
        color: var(--neon-cyan);
        font-size: 11px;
        font-weight: 800;
        letter-spacing: 0.1em;
        text-transform: uppercase;
      }
      .footer-column a {
        color: var(--text-muted);
        font-size: 12px;
        line-height: 1.5;
      }
      .footer-column a:hover { color: var(--neon-cyan); }
      .footer-bottom {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-top: 16px;
        padding-top: 12px;
        border-top: 1px solid var(--border-line);
      }
      .footer-legal {
        color: var(--text-dim);
        font-size: 11px;
        line-height: 1.6;
      }

      /* Responsive Breakpoints */
      @media (max-width: 1120px) {
        .hero-body, .chart-grid, .shell-grid { grid-template-columns: 1fr; }
        .source-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
        .stats-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .quota-shell { grid-template-columns: 1fr; }
        .footer-grid { grid-template-columns: 1fr; }
      }
      @media (max-width: 980px) {
        .hud-chassis-tag { display: none; }
        .source-grid { grid-template-columns: 1fr; }
      }
      @media (max-width: 760px) {
        .site-header {
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto;
          padding: 8px 12px;
          gap: 8px;
        }
        .hud-header-center {
          grid-row: 2;
          grid-column: 1 / -1;
          justify-content: flex-start;
        }
        .hud-telemetry-pill { width: 100%; }
        .site-header .nav-actions { grid-row: 1; grid-column: 2; gap: 6px; }
        .app-shell {
          width: calc(100vw - 14px);
          margin: 10px auto 24px;
          gap: 12px;
        }
        .section { padding: 12px; }
        section.panel.section > .section-head {
          margin: -12px -12px 12px;
          padding: 9px 12px;
        }
        .hero-copy, .source-grid { padding: 12px; }
        .stats-grid { grid-template-columns: 1fr; }
        .footer-columns { grid-template-columns: 1fr 1fr; }
        .footer-bottom { flex-direction: column; align-items: flex-start; }
      }
      .hud-refresh-select {
        width: auto;
        min-width: 58px;
        height: 36px;
        padding: 0 8px;
        background: var(--bg-panel);
        border: 1px solid var(--border-highlight);
        color: var(--text-muted);
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.04em;
        cursor: pointer;
      }
      .hud-refresh-select:hover, .hud-refresh-select:focus {
        border-color: var(--neon-cyan);
        color: var(--neon-cyan);
        outline: none;
      }
      @media (max-width: 460px) {
        .hud-brand-sub { display: none; }
        .hud-brand-box { padding: 3px 7px 3px 5px; gap: 6px; }
        .hud-brand-title { font-size: 13px; }
        .brand-mark { width: 24px; height: 24px; }
        .site-header .nav-actions { gap: 4px; }
        .icon-btn { width: 32px; height: 32px; }
        .hud-refresh-select { height: 32px; min-width: 46px; padding: 0 4px; font-size: 10px; }
      }
      .key-snippets-wrap {
        margin-top: 14px;
        display: grid;
        gap: 6px;
      }
      .key-snippets-box {
        padding: 10px 12px;
        background: var(--bg-subpod);
        border: 1px solid var(--border-line);
        font-family: var(--font-mono);
        font-size: 11px;
        line-height: 1.5;
        max-height: 190px;
        overflow: auto;
        white-space: pre;
        user-select: all;
      }
    </style>
  </head>
  <body>
    <div class="cyber-grid-canvas" aria-hidden="true"></div>
    <div class="crt-overlay" aria-hidden="true"></div>
    <div class="vignette-overlay" aria-hidden="true"></div>
    ${hiddenSocialPreview}
    <header class="panel nav site-header">
        <div class="hud-header-left">
          <div class="brand">
            <div class="hud-brand-box">
              <div class="brand-mark">${brandMark}</div>
              <div class="brand-copy">
                ${brandTitle}
              </div>
            </div>
          </div>
          <div class="hud-chassis-tag" aria-hidden="true">
            <span class="tag-bracket">[</span>
            <span class="tag-text">SYS:CTRL</span>
            <span class="tag-sep">//</span>
            <span class="tag-text">MULTI-PROVIDER GATEWAY</span>
            <span class="tag-bracket">]</span>
          </div>
        </div>
        <div class="hud-header-center">
          <div class="hud-telemetry-pill" aria-live="polite">
            <span class="pill-dot" aria-hidden="true"></span>
            <span class="pill-label">PLANE:</span>
            <span class="pill-value" id="header-telemetry-val">ONLINE · SYNCING</span>
          </div>
        </div>
        <div class="nav-actions nav-menu">
          <select id="auto-refresh-select" class="hud-refresh-select" aria-label="Auto-refresh interval" title="Auto-refresh interval (press R to refresh now)">
            <option value="5000">5S</option>
            <option value="15000">15S</option>
            <option value="30000">30S</option>
            <option value="0">PAUSE</option>
          </select>
          <button id="theme-toggle" type="button" class="icon-btn" aria-label="Toggle theme" title="Toggle theme">${svgIcon('moon')}</button>
          <a id="health-link" class="icon-btn" href="/health" target="_blank" rel="noreferrer" aria-label="Health JSON" title="Health JSON">${svgIcon('health')}</a>
          <button id="menu-refresh-button" type="button" class="icon-btn" aria-label="Refresh" title="Refresh (shortcut: R)">${svgIcon('activity')}</button>
          <button id="menu-toggle" type="button" class="icon-btn" aria-label="Open admin login" title="Admin login">${svgIcon('admin')}</button>
          <div id="top-menu" class="menu-popover hidden">
            <div class="hero-card">
              <h2>${svgIcon('admin')} Operator Access</h2>
              <p>Authenticate with dashboard credentials from <span class="mono">.env</span>. Session persists via HttpOnly cookie.</p>
              <div id="auth-summary" class="status" style="margin-top:12px">Loading session state…</div>
              <form id="login-form" style="margin-top:12px">
                <label>
                  Username
                  <input type="text" name="username" autocomplete="username" placeholder="admin" required />
                </label>
                <label>
                  Password
                  <input type="password" name="password" autocomplete="current-password" placeholder="Dashboard password" required />
                </label>
                <div class="button-row">
                  <button type="submit">${svgIcon('admin')} Sign in</button>
                  <button id="menu-logout-button" type="button" class="warn">${svgIcon('plug')} Log out</button>
                </div>
              </form>
              <div id="auth-status" class="status" style="margin-top:10px"></div>
              <div class="footer-note" style="margin-top:12px">Admin actions execute live within this browser session across the same GemRouter control plane APIs.</div>
            </div>
          </div>
        </div>
    </header>

    <main class="app-shell">
      <section class="panel hero">
        <div class="panel-header-bracket">
          <div class="bracket-title">
            <span class="sec-num" aria-hidden="true">SYS.00</span>
            <span class="sec-name">ROUTING PLANE TOPOLOGY &amp; LIVE PULSE</span>
          </div>
          <div class="bracket-status">
            <span class="status-pip" aria-hidden="true"></span>
            <span>ZERO-DOWNTIME FAILOVER</span>
          </div>
        </div>
        <div class="hero-body">
          <div class="hero-copy">
            <div class="hero-pitch">
              <div class="eyebrow">AI INFERENCE // CONTROL PLANE</div>
              <h1 class="hero-headline">Unified Multi-Provider <span>AI Router.</span></h1>
              <p class="hero-lead">One gateway across Gemini API, OpenAI Codex, NVIDIA NIM, and local Ollama — with real-time quota arbitration, automatic failover, and per-app keys.</p>
            </div>
            <div class="activity-strip">
              <div class="activity-head">
                <span>Live router pulse</span>
                <span class="activity-meta">
                  <span id="ecg-bpm-pill" class="ecg-bpm">60 BPM · IDLE</span>
                  <span id="activity-label">waiting for traffic</span>
                </span>
              </div>
              <div class="heartbeat" aria-hidden="true">
                <canvas id="ecg-canvas"></canvas>
              </div>
            </div>
          </div>
          <div class="source-grid">
            <div class="source-card">
              <div class="source-card-tag">01 // QUOTA-AWARE POOL</div>
              <strong>${svgIcon('api')} Multi-Provider Pool</strong>
              <p>Unified key and session pool across Gemini API, Codex accounts, NVIDIA NIM racing, and local Ollama with live RPD/RPM/TPM accounting.</p>
            </div>
            <div class="source-card">
              <div class="source-card-tag">02 // INSTANT FAILOVER</div>
              <strong>${svgIcon('route')} Autonomous Routing</strong>
              <p>Sub-millisecond fallback across prioritized accounts and model tiers whenever upstream quota depletes or rate limits trip.</p>
            </div>
            <div class="source-card">
              <div class="source-card-tag">03 // SINGLE GATEWAY</div>
              <strong>${svgIcon('chart')} Unified Control Plane</strong>
              <p>Drop-in OpenAI, DeepSeek, and Ollama surfaces with scoped app API keys, interactive Prompt Lab, and sanitized telemetry.</p>
            </div>
          </div>
        </div>
      </section>

      <section class="panel section">
        <div class="section-head">
          <div>
            <div class="section-title-row"><span class="sec-num" aria-hidden="true">SYS.01</span><h2 class="section-title">${svgIcon('activity')} Guest Overview</h2></div>
            <p class="section-copy">Guest view hides prompts, app names, secrets, and raw key metadata. It shows aggregate usage, sanitized routing state, and Gemini quota state.</p>
          </div>
          <div id="public-runtime-pills" class="meta-row"></div>
        </div>
        <div id="public-stats" class="stats-grid"></div>
      </section>

      <section class="panel section">
        <div class="section-head">
          <div>
            <div class="section-title-row"><span class="sec-num" aria-hidden="true">SYS.02</span><h3 class="section-title">${svgIcon('api')} Gemini RPD Capacity</h3></div>
          </div>
          <div id="provider-pills" class="meta-row"></div>
        </div>
        <div>
          <p id="public-rpd-copy" class="section-copy" style="margin-bottom:8px">Loading router quota ledger.</p>
          <div class="table-wrap">
            <table class="table responsive-table quota-table public-rpd-table">
              <thead>
                <tr>
                  <th>Model</th>
                  <th>Accounts</th>
                  <th>RPD left</th>
                  <th>Used / limit</th>
                  <th></th>
                </tr>
              </thead>
              <tbody id="public-rpd-table"></tbody>
            </table>
          </div>
          <p class="section-copy" style="margin:18px 0 8px">Per-account daily request capacity from the same ledger used by routing. RPD resets at the next Pacific midnight.</p>
          <div class="table-wrap">
            <table class="table responsive-table quota-table public-rpd-table">
              <thead>
                <tr>
                  <th>Account</th>
                  <th>Model</th>
                  <th>RPD left</th>
                  <th>Used / limit</th>
                  <th></th>
                </tr>
              </thead>
              <tbody id="public-rpd-account-table"></tbody>
            </table>
          </div>
        </div>
      </section>

      ${codexQuotaHtml}

      <section class="panel section" id="nvidia-section" style="display:none">
        <div class="section-head">
          <div>
            <div class="section-title-row"><span class="sec-num" aria-hidden="true">SYS.04</span><h3 class="section-title">${svgIcon('api')} NVIDIA NIM Models</h3></div>
            <p class="section-copy">Free NVIDIA surface with per-hour scoring. Score = success rate / first-token latency, so faster and more reliable models rank higher and win the race; models that stall or time out are cooled down. "Avg resp" is the mean full response time (wall clock).</p>
          </div>
          <div id="nvidia-meta" class="meta-row"></div>
        </div>
        <div class="table-wrap">
          <table class="table responsive-table nvidia-models-table">
            <thead>
              <tr>
                <th>Model</th>
                <th>Tier</th>
                <th>Score now</th>
                <th>TTFB (hour)</th>
                <th>Avg resp</th>
                <th>Success</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody id="nvidia-table"></tbody>
          </table>
        </div>
      </section>

      <section class="panel section" id="ollama-local-section" style="display:none">
        <div class="section-head">
          <div>
            <div class="section-title-row"><h3 class="section-title">${svgIcon('chart')} Ollama Local RPD</h3></div>
            <p class="section-copy">Local-only embedding and vision models with their daily request budgets (resets America/Los_Angeles).</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="table responsive-table usage-mini-table">
            <thead>
              <tr><th>Model</th><th>Type</th><th>RPD</th><th></th></tr>
            </thead>
            <tbody id="ollama-local-table"></tbody>
          </table>
        </div>
      </section>

      <section class="panel section" id="speech-overview-section" hidden>
        <div class="section-head">
          <div class="section-title-row"><span class="sec-num" aria-hidden="true">SYS.05</span><h3 class="section-title">${svgIcon('activity')} Gemini Text to Speech</h3></div>
          <div id="speech-overview-queue" class="chip"></div>
        </div>
        <div class="table-wrap">
          <table class="table responsive-table quota-table speech-quota-table">
            <thead>
              <tr><th>Speech model</th><th>Accounts</th><th>RPM used</th><th>TPM used</th><th>RPD used</th><th>RPD left</th></tr>
            </thead>
            <tbody id="speech-overview-quota"></tbody>
          </table>
        </div>
        <p id="speech-overview-reset" class="footer-note"></p>
      </section>

      <section class="panel section" id="agnes-section" style="display:none">
        <div class="section-head">
          <div>
            <div class="section-title-row"><span class="sec-num" aria-hidden="true">SYS.06</span><h3 class="section-title">${svgIcon('api')} Agnes AI (image + video)</h3></div>
            <p class="section-copy">External Agnes AI gateway for image and video generation, with daily request counts (resets America/Los_Angeles).</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="table responsive-table usage-mini-table">
            <thead>
              <tr><th>Model</th><th>Type</th><th>Requests today</th><th></th></tr>
            </thead>
            <tbody id="agnes-table"></tbody>
          </table>
        </div>
      </section>

      ${desktopQuotaPanel('vision')}
      ${desktopQuotaPanel('decision')}

      <section class="panel section">
        <div class="chart-grid">
          <div class="chart-card">
          <div class="section-head">
            <div>
              <div class="section-title-row"><span class="sec-num" aria-hidden="true">SYS.09</span><h3 class="section-title">${svgIcon('chart')} 24h Throughput</h3></div>
              <p class="section-copy">Last 24 clock hours of request volume. Failed requests are highlighted when present.</p>
            </div>
            </div>
            <div class="chart-frame">
              <div id="hourly-chart" class="bar-chart"></div>
            </div>
          </div>
          <div class="chart-card">
            <div class="section-head">
              <div>
              <div class="section-title-row"><span class="sec-num" aria-hidden="true">SYS.10</span><h3 class="section-title">${svgIcon('route')} Compatibility Surface Mix</h3></div>
              <p class="section-copy">Top compatibility traffic families across the latest 240 logged interactions. Each bar shows request count and share of this sampled window.</p>
              </div>
            </div>
            <div class="chart-frame">
              <div id="route-chart" class="route-list"></div>
            </div>
          </div>
        </div>
      </section>

      <section id="admin-dashboard" class="hidden">
        <div class="role-banner panel">
          <div>
            <strong id="admin-banner-title">Operator console active</strong>
            <div id="admin-banner-copy" class="section-copy">Admin controls are available in this browser session.</div>
          </div>
          <div class="button-row">
            <button id="refresh-button" type="button" class="secondary">Refresh</button>
            <button id="logout-button" type="button" class="warn">Log out</button>
          </div>
        </div>

        <section class="panel section">
          <div class="section-head">
            <div>
              <div class="section-title-row"><span class="sec-num" aria-hidden="true">ADM.01</span><h3 class="section-title">Backend Routing</h3></div>
              <p class="section-copy">Gemini API, NVIDIA and Codex: routing by model and app permissions. When Codex quota is depleted, use the configured Gemini fallback chain.</p>
            </div>
            <div class="section-head-actions">
              <div id="backend-pills" class="meta-row"></div>
              <button type="button" class="secondary section-toggle" data-section-toggle="backend-section-body" aria-controls="backend-section-body" aria-expanded="false">
                <span class="section-toggle-label">Expand</span>
                <span class="section-toggle-arrow" aria-hidden="true">▸</span>
              </button>
            </div>
          </div>
          <div id="backend-section-body" class="section-body hidden">
            <div id="backend-output" class="mono-box">Loading backend routing snapshot…</div>
            <div id="backend-hint" class="footer-note" style="margin-top:10px"></div>
          </div>
        </section>

        ${codexAccountHtml}

        <section class="panel section">
          <div class="section-head">
            <div>
              <div class="section-title-row"><span class="sec-num" aria-hidden="true">ADM.03</span><h3 class="section-title">${svgIcon('api')} Backup &amp; Restore</h3></div>
              <p class="section-copy">One-click snapshot of the full router state into <span class="mono">gemrouter.cfg</span>, and restore from a previous snapshot.</p>
            </div>
            <div class="section-head-actions">
              <button type="button" class="secondary section-toggle" data-section-toggle="backup-section-body" aria-controls="backup-section-body" aria-expanded="false">
                <span class="section-toggle-label">Expand</span>
                <span class="section-toggle-arrow" aria-hidden="true">▸</span>
              </button>
            </div>
          </div>
          <div id="backup-section-body" class="section-body hidden">
            <div id="backup-inventory" class="mono-box">Loading backup inventory…</div>
            <div class="button-row" style="margin-top:12px">
              <button id="backup-export-button" type="button" class="secondary">Export gemrouter.cfg</button>
              <button id="backup-import-button" type="button" class="warn">Import…</button>
              <input id="backup-import-file" type="file" accept=".cfg,.json,application/json" style="display:none" />
            </div>
            <div id="backup-status" class="footer-note" style="margin-top:8px">The exported file contains every secret (.env, account keys, app keys) — store it safely.</div>
          </div>
        </section>

        <section class="panel section">
          <div class="section-head">
            <div>
              <div class="section-title-row"><span class="sec-num" aria-hidden="true">ADM.04</span><h3 class="section-title">${svgIcon('api')} Provider Diagnostics</h3></div>
              <p class="section-copy">Admin-only raw backend state for the Gemini API key pool and fallback investigation.</p>
            </div>
            <div class="section-head-actions">
              <button type="button" class="secondary section-toggle" data-section-toggle="provider-section-body" aria-controls="provider-section-body" aria-expanded="false">
                <span class="section-toggle-label">Expand</span>
                <span class="section-toggle-arrow" aria-hidden="true">▸</span>
              </button>
            </div>
          </div>
          <div id="provider-section-body" class="section-body hidden">
            <div id="provider-output" class="mono-box">Loading model and quota snapshot…</div>
          </div>
        </section>

        <section class="panel section">
          <div class="section-head">
            <div>
              <div class="section-title-row"><span class="sec-num" aria-hidden="true">ADM.05</span><h3 class="section-title">${svgIcon('api')} Gemini Accounts</h3></div>
              <p class="section-copy">Manage the Gemini API key pool: add accounts, set per-account priority, enable/disable, and download the free models each account can serve. Changes apply live and persist to the accounts file.</p>
            </div>
            <div class="section-head-actions">
              <button type="button" class="secondary section-toggle" data-section-toggle="accounts-section-body" aria-controls="accounts-section-body" aria-expanded="false">
                <span class="section-toggle-label">Expand</span>
                <span class="section-toggle-arrow" aria-hidden="true">▸</span>
              </button>
            </div>
          </div>
          <div id="accounts-section-body" class="section-body hidden">
            <div class="table-wrap">
              <table class="table responsive-table">
                <thead>
                  <tr><th>Account</th><th>Quota group</th><th>Priority</th><th>Enabled</th><th>Key</th><th>Actions</th></tr>
                </thead>
                <tbody id="accounts-table"></tbody>
              </table>
            </div>
            <div id="accounts-status" class="footer-note" style="margin-top:8px"></div>

            <div class="shell-grid" style="margin-top:16px">
              <div>
                <h4 class="model-picker-title">Add account</h4>
                <form id="account-add-form" class="stack" autocomplete="off">
                  <input class="input" id="account-add-key" type="password" placeholder="API key secret (AIza… / AQ.…)" required />
                  <input class="input" id="account-add-owner" type="text" placeholder="Label / owner (optional)" />
                  <input class="input" id="account-add-group" type="text" placeholder="Quota group / project id (optional)" />
                  <input class="input" id="account-add-priority" type="number" placeholder="Priority (default 100)" />
                  <button type="submit" class="primary">Add account</button>
                </form>
              </div>
              <div>
                <h4 class="model-picker-title">Download free models</h4>
                <div class="stack">
                  <select class="input" id="account-models-select"></select>
                  <button type="button" class="secondary" id="account-models-btn">Fetch models for account</button>
                  <div id="account-models-output" class="mono-box" style="max-height:280px;overflow:auto">Pick an account and fetch its catalog.</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section class="panel section">
          <div class="section-head">
            <div>
              <div class="section-title-row"><span class="sec-num" aria-hidden="true">ADM.06</span><h3 class="section-title">${svgIcon('plug')} Outbound Proxy</h3></div>
              <p class="section-copy">Manage the outbound proxy pool. Disabled by default and not yet applied to upstream calls (Gemini runs direct from the host IP); configure it here so it is ready when needed.</p>
            </div>
            <div class="section-head-actions">
              <button type="button" class="secondary section-toggle" data-section-toggle="proxy-section-body" aria-controls="proxy-section-body" aria-expanded="false">
                <span class="section-toggle-label">Expand</span>
                <span class="section-toggle-arrow" aria-hidden="true">▸</span>
              </button>
            </div>
          </div>
          <div id="proxy-section-body" class="section-body hidden">
            <form id="proxy-form" class="stack" autocomplete="off">
              <label class="model-picker-option"><div><input type="checkbox" id="proxy-enabled" /> <span class="model-picker-title">Enable outbound proxy</span></div></label>
              <label class="footer-note">Strategy
                <select class="input" id="proxy-strategy">
                  <option value="round-robin">round-robin</option>
                  <option value="random">random</option>
                </select>
              </label>
              <label class="footer-note">Proxy URLs (one per line, e.g. http://user:pass@host:port)
                <textarea class="input" id="proxy-urls" rows="4" placeholder="http://user:pass@host:port"></textarea>
              </label>
              <label class="footer-note">Bypass hosts (one per line; supports *.suffix)
                <textarea class="input" id="proxy-bypass" rows="3"></textarea>
              </label>
              <button type="submit" class="primary">Save proxy config</button>
              <div id="proxy-status" class="footer-note"></div>
            </form>
          </div>
        </section>

        <section class="panel section">
          <div class="section-head">
            <div>
              <div class="section-title-row"><span class="sec-num" aria-hidden="true">ADM.07</span><h3 class="section-title">${svgIcon('route')} Routed Models</h3></div>
              <p class="section-copy">Choose which Gemini models the router offers and in what order (strongest first). The first entry is the default; the rest are the fallback chain. Applies live and persists.</p>
            </div>
            <div class="section-head-actions">
              <button type="button" class="secondary section-toggle" data-section-toggle="models-config-body" aria-controls="models-config-body" aria-expanded="false">
                <span class="section-toggle-label">Expand</span>
                <span class="section-toggle-arrow" aria-hidden="true">▸</span>
              </button>
            </div>
          </div>
          <div id="models-config-body" class="section-body hidden">
            <div class="shell-grid">
              <div>
                <h4 class="model-picker-title">Enabled - in routing order</h4>
                <div id="models-enabled" class="model-picker-panel"></div>
              </div>
              <div>
                <h4 class="model-picker-title">Available</h4>
                <div id="models-available" class="model-picker-panel"></div>
              </div>
            </div>
            <div style="margin-top:12px">
              <button type="button" class="primary" id="models-config-save">Save model order</button>
              <div id="models-config-status" class="footer-note" style="margin-top:8px"></div>
            </div>
          </div>
        </section>


        <section class="panel section">
          <div class="section-head">
            <div>
              <div class="section-title-row"><span class="sec-num" aria-hidden="true">ADM.08</span><h3 class="section-title">Compatibility Surfaces</h3></div>
              <p class="section-copy">Choose the primary compatibility surface and inspect the routed endpoints.</p>
            </div>
            <div class="section-head-actions">
              <button type="button" class="secondary section-toggle" data-section-toggle="compatibility-section-body" aria-controls="compatibility-section-body" aria-expanded="false">
                <span class="section-toggle-label">Expand</span>
                <span class="section-toggle-arrow" aria-hidden="true">▸</span>
              </button>
            </div>
          </div>
          <div id="compatibility-section-body" class="section-body hidden">
          <div class="shell-grid">
            <div>
              <form id="compatibility-form">
                <label>
                  Primary surface
                  <select name="defaultSurface">
                    <option value="gemrouter">gemrouter</option>
                    <option value="openai">openai</option>
                    <option value="deepseek">deepseek</option>
                    <option value="ollama">ollama</option>
                  </select>
                </label>
                <div id="compatibility-status" class="status">Changes apply automatically when you switch the surface.</div>
              </form>
              <div class="section-head" style="margin-top:24px">
                <div>
                  <h3 class="section-title">Prompt Lab</h3>
                  <p class="section-copy">Test prompts against the live router with the selected app policy and current backend selection rules.</p>
                </div>
              </div>
              <form id="prompt-form">
                <label>
                  App
                  <select name="appId" id="prompt-app"></select>
                </label>
                <label>
                  Model
                  <select name="model" id="prompt-model"></select>
                </label>
                <label>
                  System prompt
                  <textarea class="compact-textarea" rows="1" name="systemPrompt" placeholder="Optional system instruction"></textarea>
                </label>
                <label>
                  User prompt
                  <textarea class="compact-textarea prompt-user-textarea" rows="2" data-min-height="84" name="prompt" placeholder="Write a prompt to test" required></textarea>
                </label>
                <label>
                  Session hint
                  <input type="text" name="sessionHint" placeholder="Optional session hint" />
                </label>
                <div class="button-row">
                  <button type="submit">Run prompt</button>
                </div>
                <div id="prompt-status" class="status"></div>
              </form>
              <div id="prompt-response" class="response-box markdown-body prompt-response-box"><div class="muted">No prompt run yet.</div></div>
            </div>
            <div>
              <div id="compatibility-output" class="mono-box">Loading compatibility surface snapshot…</div>
              <div class="footer-note" style="margin-top:10px">
                For Eliza with <span class="mono">modelProvider=ollama</span>, use <span class="mono">OLLAMA_SERVER_URL</span>
                without <span class="mono">/api</span>.
              </div>
              <div class="section-head" style="margin-top:18px">
                <div>
                  <h3 class="section-title" style="font-size:15px">${svgIcon('api')} Generated Image</h3>
                  <p class="section-copy">Shown here when the selected model returns inline image output.</p>
                </div>
              </div>
              <div id="prompt-image-output" class="image-preview-box"><div class="muted">No generated image yet.</div></div>
            </div>
          </div>
          </div>
        </section>

        <section class="panel section">
          <div class="section-head">
            <div>
              <h3 class="section-title">Text to speech</h3>
              <p class="section-copy"><span class="mono">POST /tts</span> · <span class="mono">POST /v1/audio/speech</span></p>
            </div>
            <button type="button" class="secondary section-toggle" data-section-toggle="speech-section-body" aria-controls="speech-section-body" aria-expanded="false">
              <span class="section-toggle-label">Expand</span><span class="section-toggle-arrow" aria-hidden="true">▸</span>
            </button>
          </div>
          <div id="speech-section-body" class="section-body hidden">
            <div id="speech-queue" class="footer-note" role="status"></div>
            <div class="table-wrap">
              <table class="table responsive-table">
                <thead><tr><th>Speech model</th><th>Accounts</th><th>RPM used</th><th>TPM used</th><th>RPD used</th><th>RPD left</th></tr></thead>
                <tbody id="speech-quota"></tbody>
              </table>
            </div>
            <form id="speech-form" style="margin-top:16px">
              <div class="form-grid">
                <label>App<select id="speech-app" name="appId" required></select></label>
                <label>Model<select id="speech-model" name="model"></select></label>
                <label>Voice type<select id="speech-gender"><option value="">All voices</option><option value="female">Female</option><option value="male">Male</option></select></label>
                <label>Voice<select id="speech-voice" name="voice" required></select></label>
                <label>Format<select name="response_format"><option value="wav">WAV</option><option value="opus">Opus</option><option value="mp3">MP3</option></select></label>
                <label>Speed<input name="speed" type="number" value="1" min="0.25" max="4" step="0.05" required /></label>
              </div>
              <label>Text<textarea name="input" rows="3" maxlength="4096" required></textarea></label>
              <div class="button-row"><button type="submit">Generate audio</button></div>
              <div class="status" id="speech-status" role="status"></div>
              <audio id="speech-audio" controls hidden></audio>
            </form>
          </div>
        </section>

        <section class="panel section">
          <div class="section-head">
            <div>
              <div class="section-title-row"><span class="sec-num" aria-hidden="true">ADM.09</span><h3 class="section-title">Apps and API Keys</h3></div>
              <p class="section-copy">Create apps, rotate API keys, and manage client-facing limits from one console.</p>
            </div>
            <div class="section-head-actions">
              <button type="button" class="secondary section-toggle" data-section-toggle="apps-section-body" aria-controls="apps-section-body" aria-expanded="false">
                <span class="section-toggle-label">Expand</span>
                <span class="section-toggle-arrow" aria-hidden="true">▸</span>
              </button>
            </div>
          </div>
          <div id="apps-section-body" class="section-body hidden">
          <div class="shell-grid apps-shell">
            <div>
              <form id="app-form">
                <input type="hidden" name="id" />
                <label>
                  App name
                  <input type="text" name="name" placeholder="client-app" required />
                </label>
                <label>
                  Allowed origins
                  <textarea class="compact-textarea" rows="1" name="allowedOrigins" placeholder="https://app.example.com, http://localhost:*"></textarea>
                </label>
                <div class="form-field">
                  <span>Standard models</span>
                  <label class="model-access-option">
                    <input type="checkbox" id="allowed-models-all" name="modelAccessAll" />
                    <span><strong>All standard models</strong><span class="footer-note">Includes future standard models. Vision, Decision and Codex require separate access below.</span></span>
                  </label>
                  <details id="allowed-models-picker" class="model-picker">
                    <summary>Select allowed models</summary>
                    <div class="model-picker-actions">
                      <button type="button" class="secondary" id="allowed-models-select-all">Select all current</button>
                      <button type="button" class="secondary" id="allowed-models-clear">Clear</button>
                    </div>
                    <div id="allowed-models-options" class="model-picker-panel"></div>
                  </details>
                  <div id="allowed-models-summary" class="footer-note">Leave empty to disable standard routes.</div>
                </div>
                <label>
                  Session namespace
                  <input type="text" name="sessionNamespace" placeholder="client-app" />
                </label>
                <fieldset>
                  <legend>Codex for this app</legend>
                  <label class="model-access-option"><input type="checkbox" name="codexEnabled" /><span>Allow Codex for this app</span></label>
                  <label>Primary account<select name="codexAccountId"><option value="">Use global selection</option><option value="account-1">Account 1</option><option value="account-2">Account 2</option><option value="account-3">Account 3</option></select></label>
                  <label>Other account on exhausted quota<select name="codexAccountFallbackEnabled"><option value="">Use global policy</option><option value="true">Allow fallback</option><option value="false">Disable fallback</option></select></label>
                  <label>Default thinking<select name="codexReasoningEffort"><option>low</option><option>medium</option><option selected>high</option><option>xhigh</option><option>max</option><option>ultra</option></select></label>
                  <label class="model-access-option"><input type="checkbox" name="codexFallbackEnabled" checked /><span>Quota depleted → authorized Gemini fallback</span></label>
                  <p class="footer-note">Also allow the GPT models in the list above. Requests can select thinking with reasoning_effort; available levels appear in Codex Backend Routing. Allow at least one Gemini model for fallback.</p>
                </fieldset>
                ${desktopAccessPicker('vision')}
                ${desktopAccessPicker('decision')}
                <label>
                  <span class="field-inline">Custom API key <span class="field-help" title="Optional. Empty = auto-generate. Ending in '_' (e.g. esempio_) = brand prefix, a random suffix is appended. A full value is stored verbatim.">?</span></span>
                  <input type="text" name="apiKey" placeholder="(optional) esempio_ = prefix · or a full key" autocomplete="off" />
                </label>
                <label>
                  <span class="field-inline">Rate limit per minute <span class="field-help" title="Zero for no limits">?</span></span>
                  <input type="number" min="0" step="1" name="rateLimitPerMinute" value="30" />
                </label>
                <label>
                  <span class="field-inline">Max concurrency <span class="field-help" title="Zero for no limits">?</span></span>
                  <input type="number" min="0" step="1" name="maxConcurrency" value="2" />
                </label>
                <div class="button-row">
                  <button type="submit">Save app</button>
                  <button type="button" class="secondary" id="app-reset">Reset</button>
                </div>
                <div id="app-status" class="status"></div>
              </form>
            </div>
            <div class="table-wrap">
              <table class="table apps-table">
                <thead>
                  <tr>
                    <th>App</th>
                    <th>Origins</th>
                    <th>Limits</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody id="apps-table"></tbody>
              </table>
            </div>
          </div>
          </div>
        </section>

        <section class="panel section">
          <div class="section-head">
            <div>
              <div class="section-title-row"><span class="sec-num" aria-hidden="true">ADM.10</span><h3 class="section-title">Recent Interactions</h3></div>
              <p class="section-copy">Prompt and output excerpts, token usage, latency, and operator feedback.</p>
            </div>
            <div class="section-head-actions">
              <label class="section-inline-control" for="interactions-family-filter">
                Route
                <select id="interactions-family-filter">
                  <option value="all">All routes</option>
                  <option value="standard">Standard only</option>
                  <option value="vision">Vision + Live</option>
                  <option value="decision">Decision</option>
                </select>
              </label>
              <label class="section-inline-control" for="interactions-app-filter">
                App
                <select id="interactions-app-filter">
                  <option value="">All apps</option>
                </select>
              </label>
              <label class="section-inline-control" for="interactions-limit-select">
                Latest
                <select id="interactions-limit-select">
                  <option value="10" selected>10</option>
                  <option value="20">20</option>
                  <option value="50">50</option>
                </select>
              </label>
              <button type="button" class="secondary section-toggle" data-section-toggle="interactions-section-body" aria-controls="interactions-section-body" aria-expanded="true">
                <span class="section-toggle-label">Collapse</span>
                <span class="section-toggle-arrow" aria-hidden="true">▸</span>
              </button>
            </div>
          </div>
          <div id="interactions-section-body" class="section-body">
          <div class="table-wrap">
            <table class="table responsive-table interactions-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>App</th>
                  <th>Routing</th>
                  <th>Prompt</th>
                  <th>Output</th>
                  <th>Usage</th>
                  <th>Feedback</th>
                </tr>
              </thead>
              <tbody id="interactions-table"></tbody>
            </table>
          </div>
          </div>
        </section>
      </section>
      <footer class="panel app-footer">
        <div class="footer-grid">
          <div class="footer-brand">
            <div class="footer-brand-top">
              <div class="footer-brand-mark">${gemRouterBrandSvg()}</div>
              <div>Gem<span>Router</span> Control Plane</div>
            </div>
            <p class="footer-brand-copy">Unified multi-provider AI inference across Gemini, OpenAI Codex, NVIDIA NIM, and local Ollama — one endpoint, zero-downtime failover, and per-app access control.</p>
          </div>
          <div class="footer-columns">
            <div class="footer-column">
              <h4>Console</h4>
              <a href="/">Dashboard</a>
              <a href="/admin">Operator Console</a>
              <a href="/health" target="_blank" rel="noreferrer">Health Telemetry</a>
            </div>
            <div class="footer-column">
              <h4>Project</h4>
              <a href="https://github.com/0xfunboy/GemRouterFE" target="_blank" rel="noopener noreferrer">Source Code</a>
              <a href="https://github.com/0xfunboy/GemRouterFE/tree/main/docs" target="_blank" rel="noopener noreferrer">Documentation</a>
              <a href="https://github.com/0xfunboy/GemRouterFE/blob/main/LICENSING.md" target="_blank" rel="noopener noreferrer">License</a>
            </div>
          </div>
        </div>
        <div class="footer-bottom"><div class="footer-legal">© 2026 AIRewardrop · GemRouter Multi-Provider AI Gateway</div></div>
      </footer>
      <div id="image-lightbox" class="image-lightbox hidden" aria-hidden="true">
        <img id="image-lightbox-media" src="" alt="Expanded generated image" />
      </div>
      <div id="app-key-modal" class="key-modal hidden" aria-hidden="true">
        <div id="app-key-modal-card" class="key-modal-card" role="dialog" aria-modal="true" aria-labelledby="app-key-modal-title">
          <div class="section-head" style="margin-bottom:14px">
            <div>
              <h3 id="app-key-modal-title" class="section-title" style="font-size:18px">API key ready</h3>
              <p class="section-copy">This key will be shown only once. Save it now.</p>
            </div>
            <button id="app-key-modal-close" type="button" class="secondary">Close</button>
          </div>
          <div class="key-modal-warning">This key will be shown only once. Save it now.</div>
          <label>
            API key
            <input id="app-key-modal-input" type="text" readonly value="" />
          </label>
          <div class="button-row" style="margin-top:14px">
            <button id="app-key-modal-copy" type="button">Copy key</button>
          </div>
          <div class="key-snippets-wrap">
            <div class="label">Quick client integration snippets</div>
            <pre id="app-key-snippets" class="key-snippets-box"></pre>
          </div>
          <div id="app-key-modal-status" class="status" style="margin-top:10px"></div>
        </div>
      </div>
    </main>

    <script>
      window.__GEMROUTER_BOOTSTRAP__ = ${bootstrap};
    </script>
    <script>
      const bootstrap = window.__GEMROUTER_BOOTSTRAP__;
      const state = {
        apps: [],
        appFormDirty: false,
        appFormRevision: 0,
        appSaveInFlight: false,
        modelsConfigDirty: false,
        proxyDirty: false,
        accountsDirty: false,
        adminRefreshInFlight: false,
        adminSummary: null,
        adminStats: null,
        compatibility: null,
        authenticated: false,
        csrfToken: '',
        interactionLimit: 10,
        interactionAppFilter: '',
        interactionFamilyFilter: 'all',
        interactionRequest: 0,
        interactionQuery: '',
        modelCatalog: [],
        projectQuota: null,
        projectQuotaRefreshInFlight: false,
        username: '',
        publicSummary: null,
        publicRefreshInFlight: false,
      };
      const PUBLIC_REFRESH_MS = 5000;
      const PROJECT_QUOTA_REFRESH_MS = 30000;

      const root = document.documentElement;
      const savedTheme = localStorage.getItem('gemrouter-theme') || 'dark';
      root.setAttribute('data-theme', savedTheme);

      const menuToggle = document.getElementById('menu-toggle');
      const topMenu = document.getElementById('top-menu');
      const themeToggle = document.getElementById('theme-toggle');
      const menuRefreshButton = document.getElementById('menu-refresh-button');
      const menuLogoutButton = document.getElementById('menu-logout-button');
      const authSummary = document.getElementById('auth-summary');
      const authStatus = document.getElementById('auth-status');
      const loginForm = document.getElementById('login-form');
      const activityLabel = document.getElementById('activity-label');
      const ecgCanvas = document.getElementById('ecg-canvas');
      const ecgBpmPill = document.getElementById('ecg-bpm-pill');
      const publicRuntimePills = document.getElementById('public-runtime-pills');
      const publicStats = document.getElementById('public-stats');
      const publicRpdCopy = document.getElementById('public-rpd-copy');
      const publicRpdTable = document.getElementById('public-rpd-table');
      const publicRpdAccountTable = document.getElementById('public-rpd-account-table');
      const ollamaLocalSection = document.getElementById('ollama-local-section');
      const ollamaLocalTable = document.getElementById('ollama-local-table');
      const agnesSection = document.getElementById('agnes-section');
      const agnesTable = document.getElementById('agnes-table');
      const nvidiaSection = document.getElementById('nvidia-section');
      const nvidiaTable = document.getElementById('nvidia-table');
      const nvidiaMeta = document.getElementById('nvidia-meta');
      const hourlyChart = document.getElementById('hourly-chart');
      const routeChart = document.getElementById('route-chart');
      const adminDashboard = document.getElementById('admin-dashboard');
      const adminBannerTitle = document.getElementById('admin-banner-title');
      const adminBannerCopy = document.getElementById('admin-banner-copy');
      const refreshButton = document.getElementById('refresh-button');
      const logoutButton = document.getElementById('logout-button');
      const runtimePills = document.getElementById('runtime-pills');
      const backendPills = document.getElementById('backend-pills');
      const backendOutput = document.getElementById('backend-output');
      const backendHint = document.getElementById('backend-hint');
      const providerPills = document.getElementById('provider-pills');
      const providerOutput = document.getElementById('provider-output');
      const statsGrid = document.getElementById('stats-grid');
      const compatibilityForm = document.getElementById('compatibility-form');
      const compatibilityStatus = document.getElementById('compatibility-status');
      const compatibilityOutput = document.getElementById('compatibility-output');
      const promptForm = document.getElementById('prompt-form');
      const promptApp = document.getElementById('prompt-app');
      const promptModel = document.getElementById('prompt-model');
      const promptStatus = document.getElementById('prompt-status');
      const promptResponse = document.getElementById('prompt-response');
      const promptImageOutput = document.getElementById('prompt-image-output');
      const speechForm = document.getElementById('speech-form');
      const speechApp = document.getElementById('speech-app');
      const speechModel = document.getElementById('speech-model');
      const speechGender = document.getElementById('speech-gender');
      const speechVoice = document.getElementById('speech-voice');
      const speechStatus = document.getElementById('speech-status');
      const speechAudio = document.getElementById('speech-audio');
      let speechAudioUrl = null;
      const imageLightbox = document.getElementById('image-lightbox');
      const imageLightboxMedia = document.getElementById('image-lightbox-media');
      const appKeyModal = document.getElementById('app-key-modal');
      const appKeyModalCard = document.getElementById('app-key-modal-card');
      const appKeyModalTitle = document.getElementById('app-key-modal-title');
      const appKeyModalInput = document.getElementById('app-key-modal-input');
      const appKeyModalStatus = document.getElementById('app-key-modal-status');
      const appKeyModalCopyButton = document.getElementById('app-key-modal-copy');
      const appKeyModalCloseButton = document.getElementById('app-key-modal-close');
      const appKeySnippets = document.getElementById('app-key-snippets');
      const autoRefreshSelect = document.getElementById('auto-refresh-select');
      const appForm = document.getElementById('app-form');
      const appStatus = document.getElementById('app-status');
      const appReset = document.getElementById('app-reset');
      const appSubmit = appForm.querySelector('button[type="submit"]');
      const appsTable = document.getElementById('apps-table');
      const interactionsTable = document.getElementById('interactions-table');
      const interactionsLimitSelect = document.getElementById('interactions-limit-select');
      const interactionsAppFilter = document.getElementById('interactions-app-filter');
      const interactionsFamilyFilter = document.getElementById('interactions-family-filter');
      const desktopFamilies = ['vision', 'decision'];
      const livePath = '/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
      const allowedModelsPicker = document.getElementById('allowed-models-picker');
      const allowedModelsOptions = document.getElementById('allowed-models-options');
      const allowedModelsSummary = document.getElementById('allowed-models-summary');
      const allowedModelsAll = document.getElementById('allowed-models-all');
      const allowedModelsSelectAll = document.getElementById('allowed-models-select-all');
      const allowedModelsClear = document.getElementById('allowed-models-clear');

      function fmtNumber(value) {
        return new Intl.NumberFormat().format(value || 0);
      }

      function escapeHtml(value) {
        return String(value ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }

      function setTheme(theme) {
        root.setAttribute('data-theme', theme);
        localStorage.setItem('gemrouter-theme', theme);
        themeToggle.innerHTML = (theme === 'dark' ? '${svgIcon('sun')}' : '${svgIcon('moon')}');
        themeToggle.setAttribute('title', theme === 'dark' ? 'Switch to light' : 'Switch to dark');
        themeToggle.setAttribute('aria-label', theme === 'dark' ? 'Switch to light' : 'Switch to dark');
      }

      menuToggle.addEventListener('click', () => {
        topMenu.classList.toggle('hidden');
      });
      document.addEventListener('click', (event) => {
        if (!topMenu.contains(event.target) && !menuToggle.contains(event.target)) {
          topMenu.classList.add('hidden');
        }
      });
      themeToggle.addEventListener('click', () => {
        setTheme(root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
      });
      setTheme(savedTheme);

      function htmlToText(value) {
        return String(value || '')
          .replace(/<script[\\s\\S]*?<\\/script>/gi, ' ')
          .replace(/<style[\\s\\S]*?<\\/style>/gi, ' ')
          .replace(/<[^>]+>/g, ' ')
          .replace(/&nbsp;/gi, ' ')
          .replace(/&amp;/gi, '&')
          .replace(/&quot;/gi, '"')
          .replace(/&#39;/gi, "'")
          .replace(/\\s+/g, ' ')
          .trim();
      }

      function summarizeHtmlError(html, statusCode) {
        const text = htmlToText(html);
        if (statusCode === 504 || /gateway time-?out|error code 504/i.test(text)) {
          return 'Gateway timeout while waiting for the router response. Retry or use a faster image model.';
        }
        if (/cloudflare/i.test(text)) {
          return 'Cloudflare returned an error page while waiting for the router response.';
        }
        return 'The server returned an HTML error page instead of JSON' + (statusCode ? ' (HTTP ' + statusCode + ')' : '') + '.';
      }

      function normalizeRequestError(response, body) {
        if (body && typeof body === 'object' && body.error && body.error.message) {
          return String(body.error.message);
        }
        if (typeof body === 'string') {
          const trimmed = body.trim();
          if (!trimmed) {
            return 'Request failed with HTTP ' + response.status + '.';
          }
          if (response.status === 504 || /gateway time-?out|error code:\s*504/i.test(trimmed)) {
            return 'Gateway timeout while waiting for the router response. Retry or use a faster image model.';
          }
          if (/<(!doctype|html)\\b/i.test(trimmed)) {
            return summarizeHtmlError(trimmed, response.status);
          }
          return trimmed.length > 320 ? trimmed.slice(0, 317) + '…' : trimmed;
        }
        return 'Request failed with HTTP ' + response.status + '.';
      }

      function imageFileExtension(mimeType) {
        const normalized = String(mimeType || '').trim().toLowerCase();
        if (normalized === 'image/jpeg') return 'jpg';
        if (normalized === 'image/svg+xml') return 'svg';
        if (!normalized.startsWith('image/')) return 'png';
        const rawExtension = normalized.slice('image/'.length);
        const cleaned = rawExtension.replace(/[^a-z0-9]+/gi, '');
        return cleaned || 'png';
      }

      function syncBodyScrollLock() {
        const hasImageLightbox = imageLightbox && !imageLightbox.classList.contains('hidden');
        const hasKeyModal = appKeyModal && !appKeyModal.classList.contains('hidden');
        document.body.style.overflow = (hasImageLightbox || hasKeyModal) ? 'hidden' : '';
      }

      function closeImageLightbox() {
        if (!imageLightbox || !imageLightboxMedia) return;
        imageLightbox.classList.add('hidden');
        imageLightbox.setAttribute('aria-hidden', 'true');
        imageLightboxMedia.setAttribute('src', '');
        syncBodyScrollLock();
      }

      function toggleImageLightbox(src, alt) {
        if (!imageLightbox || !imageLightboxMedia || !src) return;
        const isOpen = !imageLightbox.classList.contains('hidden');
        const isSameImage = imageLightboxMedia.getAttribute('src') === src;
        if (isOpen && isSameImage) {
          closeImageLightbox();
          return;
        }
        imageLightboxMedia.setAttribute('src', src);
        imageLightboxMedia.setAttribute('alt', alt || 'Expanded generated image');
        imageLightbox.classList.remove('hidden');
        imageLightbox.setAttribute('aria-hidden', 'false');
        syncBodyScrollLock();
      }

      function closeAppKeyModal() {
        if (!appKeyModal || !appKeyModalInput || !appKeyModalStatus) return;
        appKeyModal.classList.add('hidden');
        appKeyModal.setAttribute('aria-hidden', 'true');
        appKeyModalInput.value = '';
        if (appKeySnippets) appKeySnippets.textContent = '';
        appKeyModalStatus.textContent = '';
        syncBodyScrollLock();
      }

      function openAppKeyModal(title, apiKey, app) {
        if (!appKeyModal || !appKeyModalTitle || !appKeyModalInput || !appKeyModalStatus) return;
        appKeyModalTitle.textContent = title || 'API key ready';
        appKeyModalInput.value = String(apiKey || '');
        appKeyModalStatus.textContent = '';
        if (appKeySnippets) {
          const base = (bootstrap && bootstrap.publicBaseUrl) ? String(bootstrap.publicBaseUrl).replace(/\\/+$/, '') : window.location.origin;
          const k = String(apiKey || '<YOUR_API_KEY>');
          const snippets = app && (app.modelAccess === 'all' || (app.allowedModels || []).length) ? [
            '# OpenAI-compatible SDK (.env)',
            'OPENAI_BASE_URL=' + base + '/v1',
            'OPENAI_API_KEY=' + k,
            '',
            '# Test Chat + Free Google Embeddings',
            'curl -s ' + base + '/v1/embeddings -H "Authorization: Bearer ' + k + '" -H "Content-Type: application/json" -d \\'{"model":"gemini-embedding-2","input":"hello"}\\'',
            '',
            '# Ollama / ElizaOS integration',
            'OLLAMA_SERVER_URL=' + base,
          ] : [];
          const vision = app && app.visionModels || [];
          const decision = app && app.decisionModels || [];
          if (vision.length || decision.length) {
            snippets.push('# Freefall via GemRouter', 'FREEFALL_GEMINI_BASE_URL=' + base + '/v1beta',
              'GEMINI_API_KEY=' + k, '# Granted models · GET /v1beta/models');
          }
          if (vision.length) {
            snippets.push('# Vision · ' + vision.join(', '), '# POST /v1/vision', '# POST /v1beta/models/{model}:generateContent');
            if (vision.some(function(id) { return /-live|native-audio/.test(id); })) {
              snippets.push('# Live · ' + base.replace(/^http/, 'ws') + livePath);
            }
          }
          if (decision.length) snippets.push('# Decision · ' + decision.join(', '), '# POST /v1beta/decisions');
          appKeySnippets.textContent = snippets.join('\\n');
        }
        appKeyModal.classList.remove('hidden');
        appKeyModal.setAttribute('aria-hidden', 'false');
        syncBodyScrollLock();
        appKeyModalInput.focus();
        appKeyModalInput.select();
      }

      async function copyAppKeyFromModal() {
        if (!appKeyModalInput || !appKeyModalStatus) return;
        const value = String(appKeyModalInput.value || '').trim();
        if (!value) return;
        try {
          if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(value);
          } else {
            appKeyModalInput.focus();
            appKeyModalInput.select();
            document.execCommand('copy');
          }
          appKeyModalStatus.textContent = 'API key copied.';
        } catch {
          appKeyModalInput.focus();
          appKeyModalInput.select();
          appKeyModalStatus.textContent = 'Copy failed. Copy it manually now.';
        }
      }

      function describeRouteFamily(label) {
        switch (String(label || '')) {
          case 'chat':
            return { title: 'GemRouter / OpenAI chat', detail: 'Traffic hitting /chat/completions style compatibility routes' };
          case 'images':
            return { title: 'GemRouter / OpenAI images', detail: 'Traffic hitting /images/generations style compatibility routes' };
          case 'embeddings':
            return { title: 'Embeddings (/v1/embeddings)', detail: 'Traffic hitting Google & Ollama compatible embedding routes' };
          case 'tts':
            return { title: 'Text to speech', detail: 'Speech synthesis via /tts and /v1/audio/speech' };
          case 'vision':
            return { title: 'Vision + Live', detail: 'Screen analysis, native generateContent and Live sessions' };
          case 'decision':
            return { title: 'Decision', detail: 'Action evaluation via the Gemini Decisions API' };
          case 'responses':
            return { title: 'OpenAI responses', detail: 'Traffic hitting the OpenAI-style /responses endpoint' };
          case 'ollama_chat':
            return { title: 'Ollama chat', detail: 'Traffic hitting Ollama-compatible /api/chat requests' };
          case 'ollama_generate':
            return { title: 'Ollama generate', detail: 'Traffic hitting Ollama-compatible /api/generate requests' };
          case 'models':
            return { title: 'Model discovery', detail: 'Traffic hitting model list, tags, show, or discovery endpoints' };
          default:
            return { title: 'Other compatibility routes', detail: 'Traffic outside the main chat, image, Ollama, and model-discovery families' };
        }
      }

      Array.from(document.querySelectorAll('.compact-textarea')).forEach(function(textarea) {
        autosizeTextarea(textarea);
        textarea.addEventListener('input', function() {
          autosizeTextarea(textarea);
        });
      });

      async function request(url, options = {}) {
        const response = await fetch(url, {
          credentials: 'include',
          ...options,
          headers: {
            'content-type': 'application/json',
            ...(options.headers || {}),
            ...(state.csrfToken && !['GET', 'HEAD'].includes(options.method || 'GET') ? { 'x-gemrouter-csrf': state.csrfToken } : {}),
          },
        });
        const contentType = response.headers.get('content-type') || '';
        const body = contentType.includes('application/json') ? await response.json() : await response.text();
        if (!response.ok) {
          throw new Error(normalizeRequestError(response, body));
        }
        if (typeof body === 'string' && /<(!doctype|html)\\b/i.test(body.trim())) {
          throw new Error(summarizeHtmlError(body, response.status));
        }
        return body;
      }
      ${codexAccountScript}

      // ---- Gemini account manager (admin) ----
      const accountsTable = document.getElementById('accounts-table');
      const accountsStatus = document.getElementById('accounts-status');
      const accountAddForm = document.getElementById('account-add-form');
      const accountModelsSelect = document.getElementById('account-models-select');
      const accountModelsBtn = document.getElementById('account-models-btn');
      const accountModelsOutput = document.getElementById('account-models-output');

      function setAccountsStatus(message, isError) {
        if (!accountsStatus) return;
        accountsStatus.textContent = message || '';
        accountsStatus.style.color = isError ? 'var(--bad)' : 'var(--muted)';
      }

      function renderAccounts(accounts) {
        if (!accountsTable) return;
        // Fresh authoritative data (initial load or post-mutation): edits are settled.
        state.accountsDirty = false;
        const list = Array.isArray(accounts) ? accounts : [];
        accountsTable.innerHTML = list.map(function(account) {
          const id = escapeHtml(String(account.id || ''));
          return '<tr>' +
            '<td data-label="Account"><strong>' + id + '</strong>' + (account.owner ? '<div class="footer-note">' + escapeHtml(String(account.owner)) + '</div>' : '') + '</td>' +
            '<td data-label="Quota group">' + escapeHtml(String(account.quotaGroup || '')) + '</td>' +
            '<td data-label="Priority"><input class="input account-priority" data-account="' + id + '" type="number" value="' + escapeHtml(String(account.priority)) + '" style="width:84px" /></td>' +
            '<td data-label="Enabled"><input type="checkbox" class="account-enabled" data-account="' + id + '"' + (account.enabled ? ' checked' : '') + ' /></td>' +
            '<td data-label="Key"><code>' + escapeHtml(String(account.keyPreview || '')) + '</code></td>' +
            '<td data-label="Actions"><button type="button" class="secondary account-save" data-account="' + id + '">Save</button> <button type="button" class="secondary account-remove" data-account="' + id + '">Remove</button></td>' +
          '</tr>';
        }).join('') || '<tr><td colspan="6" class="muted">No Gemini accounts configured.</td></tr>';

        if (accountModelsSelect) {
          const previous = accountModelsSelect.value;
          accountModelsSelect.innerHTML = list.map(function(account) {
            return '<option value="' + escapeHtml(String(account.id)) + '">' + escapeHtml(String(account.id)) + (account.owner ? ' (' + escapeHtml(String(account.owner)) + ')' : '') + '</option>';
          }).join('');
          if (previous) accountModelsSelect.value = previous;
        }
      }

      async function loadAccounts() {
        if (!accountsTable) return;
        // Don't clobber in-progress priority/enable edits during a background refresh.
        if (state.accountsDirty) return;
        try {
          const data = await request('/admin/provider/gemini-api/accounts');
          renderAccounts(data.accounts);
        } catch (error) {
          setAccountsStatus(error.message || 'Failed to load accounts.', true);
        }
      }

      if (accountsTable) {
        // Editing a priority/enabled field marks the table dirty so refreshes leave it alone.
        accountsTable.addEventListener('input', function() { state.accountsDirty = true; });
        accountsTable.addEventListener('click', async function(event) {
          const saveBtn = event.target.closest('.account-save');
          const removeBtn = event.target.closest('.account-remove');
          if (saveBtn) {
            const id = saveBtn.getAttribute('data-account');
            const priorityInput = accountsTable.querySelector('.account-priority[data-account="' + id + '"]');
            const enabledInput = accountsTable.querySelector('.account-enabled[data-account="' + id + '"]');
            try {
              const data = await request('/admin/provider/gemini-api/accounts/update', {
                method: 'POST',
                body: JSON.stringify({ id: id, priority: Number(priorityInput.value), enabled: enabledInput.checked }),
              });
              renderAccounts(data.accounts);
              setAccountsStatus('Saved ' + id + '. Routing reloaded live.', false);
            } catch (error) {
              setAccountsStatus(error.message || 'Save failed.', true);
            }
          } else if (removeBtn) {
            const id = removeBtn.getAttribute('data-account');
            if (!window.confirm('Remove account ' + id + '? This deletes its key from the pool.')) return;
            try {
              const data = await request('/admin/provider/gemini-api/accounts/remove', {
                method: 'POST',
                body: JSON.stringify({ id: id }),
              });
              renderAccounts(data.accounts);
              setAccountsStatus('Removed ' + id + '.', false);
            } catch (error) {
              setAccountsStatus(error.message || 'Remove failed.', true);
            }
          }
        });
      }

      if (accountAddForm) {
        accountAddForm.addEventListener('submit', async function(event) {
          event.preventDefault();
          const keyInput = document.getElementById('account-add-key');
          const ownerInput = document.getElementById('account-add-owner');
          const groupInput = document.getElementById('account-add-group');
          const priorityInput = document.getElementById('account-add-priority');
          const payload = { key: keyInput.value.trim() };
          if (ownerInput.value.trim()) payload.owner = ownerInput.value.trim();
          if (groupInput.value.trim()) payload.quotaGroup = groupInput.value.trim();
          if (priorityInput.value.trim()) payload.priority = Number(priorityInput.value);
          try {
            const data = await request('/admin/provider/gemini-api/accounts/add', {
              method: 'POST',
              body: JSON.stringify(payload),
            });
            renderAccounts(data.accounts);
            accountAddForm.reset();
            setAccountsStatus('Added ' + data.added + '. Routing reloaded live.', false);
          } catch (error) {
            setAccountsStatus(error.message || 'Add failed.', true);
          }
        });
      }

      if (accountModelsBtn) {
        accountModelsBtn.addEventListener('click', async function() {
          const accountId = accountModelsSelect ? accountModelsSelect.value : '';
          if (!accountId) return;
          accountModelsOutput.textContent = 'Fetching ' + accountId + '…';
          try {
            const data = await request('/admin/provider/gemini-api/accounts/list-models', {
              method: 'POST',
              body: JSON.stringify({ accountId: accountId }),
            });
            if (!data.ok) {
              accountModelsOutput.textContent = 'Error: ' + (data.error || data.status || 'unknown');
              return;
            }
            const lines = (data.models || []).slice().sort(byModelPower).map(function(model) {
              const lim = model.limit ? ('  rpm=' + model.limit.rpm + ' tpm=' + model.limit.tpm + ' rpd=' + model.limit.rpd) : '  (no configured limit)';
              return model.id + (model.routingAvailable === false ? '  [excluded from routing]' : '  [listed; inference access not verified]') + lim;
            });
            accountModelsOutput.textContent = lines.join('\\n') || 'No chat models returned.';
          } catch (error) {
            accountModelsOutput.textContent = 'Error: ' + (error.message || 'request failed');
          }
        });
      }

      // ---- Outbound proxy management (admin) ----
      const proxyForm = document.getElementById('proxy-form');
      const proxyEnabled = document.getElementById('proxy-enabled');
      const proxyStrategy = document.getElementById('proxy-strategy');
      const proxyUrls = document.getElementById('proxy-urls');
      const proxyBypass = document.getElementById('proxy-bypass');
      const proxyStatus = document.getElementById('proxy-status');

      async function loadProxyConfig() {
        if (!proxyForm) return;
        if (state.proxyDirty) return;
        try {
          const data = await request('/admin/provider/proxy');
          proxyEnabled.checked = data.enabled === true;
          proxyStrategy.value = data.strategy === 'random' ? 'random' : 'round-robin';
          proxyUrls.value = (data.urls || []).join('\\n');
          proxyBypass.value = (data.bypassHosts || []).join('\\n');
        } catch (error) {
          if (proxyStatus) proxyStatus.textContent = error.message || 'Failed to load proxy config.';
        }
      }

      if (proxyForm) {
        // Editing any field marks the form dirty so background refreshes don't overwrite it.
        proxyForm.addEventListener('input', function() { state.proxyDirty = true; });
        proxyForm.addEventListener('submit', async function(event) {
          event.preventDefault();
          const splitLines = function(value) { return String(value || '').split('\\n').map(function(line) { return line.trim(); }).filter(Boolean); };
          try {
            const data = await request('/admin/provider/proxy', {
              method: 'POST',
              body: JSON.stringify({
                enabled: proxyEnabled.checked,
                strategy: proxyStrategy.value,
                urls: splitLines(proxyUrls.value),
                bypassHosts: splitLines(proxyBypass.value),
              }),
            });
            state.proxyDirty = false;
            proxyUrls.value = (data.urls || []).join('\\n');
            if (proxyStatus) { proxyStatus.style.color = 'var(--muted)'; proxyStatus.textContent = 'Proxy config saved' + (data.enabled ? ' (enabled)' : ' (disabled)') + '.'; }
          } catch (error) {
            if (proxyStatus) { proxyStatus.style.color = 'var(--bad)'; proxyStatus.textContent = error.message || 'Save failed.'; }
          }
        });
      }

      // ---- Routed-models editor (admin) ----
      const modelsEnabledBox = document.getElementById('models-enabled');
      const modelsAvailableBox = document.getElementById('models-available');
      const modelsConfigSave = document.getElementById('models-config-save');
      const modelsConfigStatus = document.getElementById('models-config-status');
      let modelsEnabledOrder = [];
      let modelsAvailableList = [];

      function renderModelsConfig() {
        if (!modelsEnabledBox) return;
        modelsEnabledBox.innerHTML = modelsEnabledOrder.map(function(id, index) {
          return '<div class="model-picker-option"><div><span class="model-picker-title">' + (index + 1) + '. ' + escapeHtml(id) + '</span></div>' +
            '<div>' +
            '<button type="button" class="secondary" data-mc-up="' + escapeHtml(id) + '"' + (index === 0 ? ' disabled' : '') + '>↑</button> ' +
            '<button type="button" class="secondary" data-mc-down="' + escapeHtml(id) + '"' + (index === modelsEnabledOrder.length - 1 ? ' disabled' : '') + '>↓</button> ' +
            '<button type="button" class="secondary" data-mc-remove="' + escapeHtml(id) + '">✕</button>' +
            '</div></div>';
        }).join('') || '<div class="footer-note" style="padding:10px">No models enabled.</div>';
        modelsAvailableBox.innerHTML = modelsAvailableList.map(function(id) {
          return '<div class="model-picker-option"><div><span class="model-picker-title">' + escapeHtml(id) + '</span></div>' +
            '<button type="button" class="secondary" data-mc-add="' + escapeHtml(id) + '">+ add</button></div>';
        }).join('') || '<div class="footer-note" style="padding:10px">All known models are enabled.</div>';
      }

      async function loadModelsConfig() {
        if (!modelsEnabledBox) return;
        // Don't reset an in-progress reorder/selection during a background refresh.
        if (state.modelsConfigDirty) return;
        try {
          const data = await request('/admin/provider/models-config');
          modelsEnabledOrder = Array.isArray(data.enabled) ? data.enabled.slice() : [];
          modelsAvailableList = Array.isArray(data.available) ? data.available.slice().sort(byModelPower) : [];
          renderModelsConfig();
        } catch (error) {
          if (modelsConfigStatus) modelsConfigStatus.textContent = error.message || 'Failed to load model config.';
        }
      }

      if (modelsEnabledBox) {
        function move(id, delta) {
          const i = modelsEnabledOrder.indexOf(id);
          const j = i + delta;
          if (i < 0 || j < 0 || j >= modelsEnabledOrder.length) return;
          const tmp = modelsEnabledOrder[i]; modelsEnabledOrder[i] = modelsEnabledOrder[j]; modelsEnabledOrder[j] = tmp;
          state.modelsConfigDirty = true;
          renderModelsConfig();
        }
        modelsEnabledBox.addEventListener('click', function(event) {
          const up = event.target.closest('[data-mc-up]');
          const down = event.target.closest('[data-mc-down]');
          const rem = event.target.closest('[data-mc-remove]');
          if (up) move(up.getAttribute('data-mc-up'), -1);
          else if (down) move(down.getAttribute('data-mc-down'), 1);
          else if (rem) {
            const id = rem.getAttribute('data-mc-remove');
            modelsEnabledOrder = modelsEnabledOrder.filter(function(m) { return m !== id; });
            if (modelsAvailableList.indexOf(id) < 0) modelsAvailableList.push(id);
            modelsAvailableList.sort(byModelPower);
            state.modelsConfigDirty = true;
            renderModelsConfig();
          }
        });
        modelsAvailableBox.addEventListener('click', function(event) {
          const add = event.target.closest('[data-mc-add]');
          if (!add) return;
          const id = add.getAttribute('data-mc-add');
          if (modelsEnabledOrder.indexOf(id) < 0) modelsEnabledOrder.push(id);
          modelsAvailableList = modelsAvailableList.filter(function(m) { return m !== id; });
          state.modelsConfigDirty = true;
          renderModelsConfig();
        });
        modelsConfigSave.addEventListener('click', async function() {
          try {
            await request('/admin/provider/models-config', { method: 'POST', body: JSON.stringify({ textModels: modelsEnabledOrder }) });
            state.modelsConfigDirty = false;
            if (modelsConfigStatus) { modelsConfigStatus.style.color = 'var(--muted)'; modelsConfigStatus.textContent = 'Saved. Routing order applied live.'; }
          } catch (error) {
            if (modelsConfigStatus) { modelsConfigStatus.style.color = 'var(--bad)'; modelsConfigStatus.textContent = error.message || 'Save failed.'; }
          }
        });
      }

      function setSectionExpanded(button, expanded) {
        const bodyId = button && typeof button.getAttribute === 'function' ? button.getAttribute('aria-controls') : '';
        const body = bodyId ? document.getElementById(bodyId) : null;
        if (!body) return;
        body.classList.toggle('hidden', !expanded);
        button.setAttribute('aria-expanded', expanded ? 'true' : 'false');
        const label = button.querySelector('.section-toggle-label');
        if (label) {
          label.textContent = expanded ? 'Collapse' : 'Expand';
        }
      }

      Array.from(document.querySelectorAll('[data-section-toggle]')).forEach(function(button) {
        const bodyId = button.getAttribute('aria-controls');
        const body = bodyId ? document.getElementById(bodyId) : null;
        setSectionExpanded(button, body ? !body.classList.contains('hidden') : false);
        button.addEventListener('click', function() {
          setSectionExpanded(button, button.getAttribute('aria-expanded') !== 'true');
        });
      });

      // Delegated handler: expand/collapse the idle (untouched) quota rows in any RPD table.
      document.addEventListener('click', function(event) {
        const button = event.target.closest ? event.target.closest('[data-rpd-toggle]') : null;
        if (!button) return;
        const expanded = button.getAttribute('aria-expanded') === 'true';
        button.setAttribute('aria-expanded', expanded ? 'false' : 'true');
        const tbody = button.closest('tbody');
        if (tbody && tbody.id) expandedRpdTables[tbody.id] = !expanded;
        Array.from(tbody ? tbody.querySelectorAll('tr.rpd-idle') : []).forEach(function(row) {
          row.classList.toggle('hidden', expanded);
        });
        const count = button.textContent.replace(/[^0-9]/g, '');
        button.innerHTML = '<span class="rpd-toggle-arrow">&#9656;</span> ' +
          (expanded ? 'Show ' : 'Hide ') + count + ' idle model' + (count === '1' ? '' : 's');
      });

      function autosizeTextarea(textarea) {
        if (!textarea || !textarea.classList || !textarea.classList.contains('compact-textarea')) return;
        const minHeight = Math.max(46, Number(textarea.dataset.minHeight || 46) || 46);
        textarea.style.height = minHeight + 'px';
        const nextHeight = Math.max(minHeight, Math.min(textarea.scrollHeight, 180));
        textarea.style.height = nextHeight + 'px';
      }

      function normalizeMarkdownInline(value) {
        return value
          .replace(/\`([^\`]+)\`/g, '<code>$1</code>')
          .replace(/\\*\\*([^*]+)\\*\\*/g, '<strong>$1</strong>')
          .replace(/\\*([^*]+)\\*/g, '<em>$1</em>')
          .replace(/\\[([^\\]]+)\\]\\((https?:\\/\\/[^\\s)]+)\\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
      }

      function renderMarkdown(markdown) {
        const source = String(markdown || '').trim();
        if (!source) return '<div class="muted">No text response returned.</div>';
        const escaped = escapeHtml(source).replace(/\\r\\n/g, '\\n');
        const blocks = [];
        const lines = escaped.split('\\n');
        let paragraph = [];
        let listType = '';
        let listItems = [];
        let inCodeBlock = false;
        let codeLines = [];

        function flushParagraph() {
          if (paragraph.length === 0) return;
          blocks.push('<p>' + normalizeMarkdownInline(paragraph.join(' ')) + '</p>');
          paragraph = [];
        }

        function flushList() {
          if (!listType || listItems.length === 0) return;
          blocks.push('<' + listType + '>' + listItems.map(function(item) {
            return '<li>' + normalizeMarkdownInline(item) + '</li>';
          }).join('') + '</' + listType + '>');
          listType = '';
          listItems = [];
        }

        function flushCodeBlock() {
          if (!inCodeBlock) return;
          blocks.push('<pre><code>' + codeLines.join('\\n') + '</code></pre>');
          inCodeBlock = false;
          codeLines = [];
        }

        lines.forEach(function(line) {
          if (line.trim().startsWith('\`\`\`')) {
            flushParagraph();
            flushList();
            if (inCodeBlock) {
              flushCodeBlock();
            } else {
              inCodeBlock = true;
              codeLines = [];
            }
            return;
          }

          if (inCodeBlock) {
            codeLines.push(line);
            return;
          }

          if (!line.trim()) {
            flushParagraph();
            flushList();
            return;
          }

          const heading = line.match(/^(#{1,3})\\s+(.+)$/);
          if (heading) {
            flushParagraph();
            flushList();
            const level = String(heading[1]).length;
            blocks.push('<h' + level + '>' + normalizeMarkdownInline(heading[2]) + '</h' + level + '>');
            return;
          }

          const quote = line.match(/^&gt;\\s?(.*)$/);
          if (quote) {
            flushParagraph();
            flushList();
            blocks.push('<blockquote>' + normalizeMarkdownInline(quote[1]) + '</blockquote>');
            return;
          }

          const unordered = line.match(/^[-*]\\s+(.+)$/);
          if (unordered) {
            flushParagraph();
            if (listType && listType !== 'ul') flushList();
            listType = 'ul';
            listItems.push(unordered[1]);
            return;
          }

          const ordered = line.match(/^\\d+\\.\\s+(.+)$/);
          if (ordered) {
            flushParagraph();
            if (listType && listType !== 'ol') flushList();
            listType = 'ol';
            listItems.push(ordered[1]);
            return;
          }

          flushList();
          paragraph.push(line);
        });

        flushParagraph();
        flushList();
        flushCodeBlock();
        return blocks.join('') || '<div class="muted">No text response returned.</div>';
      }

      function renderPromptImages(images) {
        if (!Array.isArray(images) || images.length === 0) {
          promptImageOutput.innerHTML = '<div class="muted">No generated image yet.</div>';
          return;
        }
        promptImageOutput.innerHTML = '<div class="image-preview-grid">' + images.map(function(image, index) {
          const mimeType = typeof image.mimeType === 'string' && image.mimeType.trim() ? image.mimeType.trim() : 'image/png';
          const data = typeof image.data === 'string' ? image.data.trim() : '';
          const src = 'data:' + mimeType + ';base64,' + data;
          const extension = imageFileExtension(mimeType);
          return '<div class="image-preview-card">' +
            '<img class="prompt-preview-image" src="' + src + '" data-image-src="' + src + '" alt="Generated image ' + escapeHtml(String(index + 1)) + '" />' +
            '<div class="image-preview-meta">' +
              '<div class="footer-note mono">' + escapeHtml(mimeType) + '</div>' +
              '<a class="image-download-link" href="' + src + '" download="gemrouter-image-' + escapeHtml(String(index + 1)) + '.' + escapeHtml(extension) + '">Download</a>' +
            '</div>' +
          '</div>';
        }).join('') + '</div>';
      }

      function setAdminVisible(enabled) {
        adminDashboard.classList.toggle('hidden', !enabled);
        if (!enabled) { state.csrfToken = ''; clearCodexAccount(); }
      }

      function renderPublicPills(summary) {
        const pills = [];
        const runtime = summary.runtime || {};
        const stats = summary.stats || {};
        if (runtime.lastBackendUsed) {
          pills.push('<span class="chip">Last backend ' + escapeHtml(runtime.lastBackendUsed) + '</span>');
        }
        publicRuntimePills.innerHTML = pills.join('');
        if (typeof document !== 'undefined') {
          const telemetryEl = document.getElementById('header-telemetry-val');
          if (telemetryEl) {
            const reqText = typeof stats.requests === 'number' ? fmtNumber(stats.requests) + ' req' : 'ONLINE';
            const rateText = typeof stats.successRatePct === 'number' ? stats.successRatePct + '% OK' : 'ACTIVE';
            const backendText = runtime.lastBackendUsed ? String(runtime.lastBackendUsed).toUpperCase() : 'AUTO';
            telemetryEl.textContent = reqText + ' · ' + rateText + ' · ' + backendText;
          }
        }
      }

      function renderPublicStats(summary) {
        const stats = summary.stats || {};
        const measuredTokens = typeof stats.totalTokens === 'number' ? stats.totalTokens : stats.knownTotalTokens;
        const missingUsage = stats.usageUnavailableRequests || 0;
        const tokenVolume = typeof measuredTokens === 'number' && (measuredTokens > 0 || missingUsage === 0)
          ? fmtNumber(measuredTokens) : '—';
        const tokenDetail = missingUsage > 0
          ? 'Partial total · ' + fmtNumber(missingUsage) + ' requests without token usage'
          : 'Prompt and completion tokens';
        const completeWindow = stats.windowComplete === true;
        const windowLabel = completeWindow ? '24h' : 'tracking';
        const requestDetail = completeWindow
          ? 'Successful and failed requests'
          : 'Precise telemetry started ' + formatTimestamp(stats.windowStartedAt);
        if (activityLabel) {
          activityLabel.textContent = fmtNumber(stats.requests) + ' req / ' + windowLabel + ' · ' + escapeHtml(String(stats.successRatePct || 0)) + '% ok';
        }
        const speed = Math.max(4.4, Math.min(9.4, 9.4 - Math.log10((stats.requests || 0) + 1) * 1.15));
        root.style.setProperty('--heartbeat-speed', speed.toFixed(2) + 's');
        publicStats.innerHTML = [
          ['Requests (' + windowLabel + ')', fmtNumber(stats.requests), requestDetail],
          ['Success Rate', escapeHtml(String(stats.successRatePct || 0)) + '%', 'Calculated from logged requests'],
          ['Avg Latency', fmtNumber(stats.avgLatencyMs) + ' ms', 'Router-side average'],
          ['Token Volume', tokenVolume, tokenDetail],
        ].map(function(entry) {
          return '<div class="card"><div class="label">' + escapeHtml(entry[0]) + '</div><div class="metric">' + entry[1] + '</div><div class="metric-sub">' + escapeHtml(entry[2]) + '</div></div>';
        }).join('');
      }

      // Strongest -> weakest. Keep every model-facing view on this same order;
      // anything not listed sorts after it, alphabetically.
      const MODEL_POWER_ORDER = [
        'gemini-4-helium',
        'gemini-4-hydrogen',
        'gemini-3.8-flash',
        'gemini-3.7-flash',
        'gemini-3.6-flash',
        'gemini-3.5-flash',
        'gemini-3-flash-preview',
        'gemini-3.5-flash-lite',
        'gemini-3.1-flash-lite',
        'gemma-4-31b-it',
        'gemma-4-26b-a4b-it',
        'gemini-3-flash',
        'gemini-2.5-pro',
        'gemini-2.5-flash',
        'gemini-3.1-flash-lite-preview',
        'gemini-2.5-flash-lite',
        'gemini-2.0-flash',
        'gemini-2.0-flash-lite',
        'gemini-robotics-er-2-preview',
        'gemini-embedding-2',
        'gemini-embedding-001',
      ];
      function modelPowerId(value) {
        if (typeof value === 'string') return value.trim().toLowerCase();
        return String(value && (value.model || value.id) || '').trim().toLowerCase();
      }
      function modelPowerRank(value) {
        const index = MODEL_POWER_ORDER.indexOf(modelPowerId(value));
        return index === -1 ? MODEL_POWER_ORDER.length : index;
      }
      function byModelPower(left, right) {
        const delta = modelPowerRank(left) - modelPowerRank(right);
        return delta !== 0 ? delta : modelPowerId(left).localeCompare(modelPowerId(right));
      }
      function quotaMeterCell(used, limit) {
        const percent = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
        const meterClass = percent >= 100 ? 'bad' : percent > 75 ? 'warn' : 'good';
        return '<td data-label=""><div class="quota-meter ' + meterClass + '" title="' + escapeHtml(String(percent)) + '% used"><span style="width:' + escapeHtml(String(percent)) + '%"></span></div></td>';
      }
      // Tables (by tbody id) whose idle rows the operator has expanded. Persisted across the
      // 5s refresh re-renders so the section does not snap shut on every tick.
      const expandedRpdTables = {};
      // Preserve performance order even when idle rows are collapsed.
      function renderRpdRows(tableEl, rows, idleColspan) {
        const expanded = expandedRpdTables[tableEl.id] === true;
        const idleCount = rows.filter(function(r) { return r.html.used <= 0; }).length;
        let out = rows.map(function(entry) {
          if (entry.html.used > 0) return entry.row;
          return entry.row.replace('<tr>', '<tr class="rpd-idle' + (expanded ? '' : ' hidden') + '">');
        }).join('');
        if (idleCount > 0) {
          out += '<tr class="rpd-toggle-row"><td colspan="' + idleColspan + '">' +
            '<button type="button" class="secondary rpd-toggle" data-rpd-toggle aria-expanded="' + (expanded ? 'true' : 'false') + '">' +
            '<span class="rpd-toggle-arrow">&#9656;</span> ' + (expanded ? 'Hide ' : 'Show ') + idleCount + ' idle model' + (idleCount === 1 ? '' : 's') +
            '</button></td></tr>';
        }
        tableEl.innerHTML = rows.length > 0
          ? out
          : '<tr><td colspan="' + idleColspan + '" class="muted">No Gemini RPD limits are configured.</td></tr>';
      }

      function renderPublicRpd(summary) {
        if (!publicRpdTable || !publicRpdCopy) return;
        const quota = summary && summary.provider && summary.provider.quota ? summary.provider.quota : {};
        const apiKeys = Array.isArray(quota.apiKeys) ? quota.apiKeys : [];
        const accountLabelsByGroup = new Map();
        apiKeys.forEach(function(key) {
          if (key.enabled === false) return;
          const group = typeof key.quotaGroup === 'string' && key.quotaGroup.trim() ? key.quotaGroup.trim() : '';
          const account = typeof key.id === 'string' && key.id.trim() ? key.id.trim() : '';
          if (!group || !account) return;
          const labels = accountLabelsByGroup.get(group) || [];
          if (!labels.includes(account)) labels.push(account);
          accountLabelsByGroup.set(group, labels);
        });

        const resetAt = quota.rpdResetAt ? formatTimestamp(quota.rpdResetAt) : 'the next Pacific midnight';
        publicRpdCopy.textContent = 'Cumulative daily request capacity from the same ledger used by routing. RPD resets at ' + resetAt + '.';

        const byModel = new Map();
        const perAccount = [];
        const groups = Array.isArray(quota.quotaGroups) ? quota.quotaGroups : [];
        groups.forEach(function(group) {
          const groupId = typeof group.id === 'string' && group.id.trim() ? group.id.trim() : 'account';
          const accounts = accountLabelsByGroup.get(groupId);
          const accountLabels = accounts && accounts.length > 0 ? accounts : [groupId];
          const models = Array.isArray(group.models) ? group.models : [];
          models.forEach(function(model) {
            const modelId = String(model && model.model || '').trim();
            if (!modelId) return;
            const modelAccountLabels = Array.isArray(model.accountIds) ? model.accountIds : accountLabels;
            if (!modelAccountLabels.length) return;
            const rpd = model && model.rpd ? model.rpd : null;
            if (!rpd || rpd.limit === null || rpd.limit === undefined) return;
            const used = typeof rpd.used === 'number' ? rpd.used : 0;
            const limit = typeof rpd.limit === 'number' ? rpd.limit : null;
            if (limit === null) return;
            const entry = byModel.get(modelId) || {
              model: modelId, accounts: new Set(), used: 0, limit: 0, remaining: 0,
            };
            modelAccountLabels.forEach(function(label) { entry.accounts.add(label); });
            entry.used += used;
            entry.limit += limit;
            entry.remaining += Math.max(0, limit - used);
            byModel.set(modelId, entry);
            modelAccountLabels.forEach(function(label) {
              perAccount.push({ account: label, model: modelId, used: used, limit: limit, remaining: Math.max(0, limit - used) });
            });
          });
        });

        const modelRows = Array.from(byModel.values())
          .sort(byModelPower)
          .map(function(entry) {
            const accountCount = entry.accounts.size;
            const accountLabel = accountCount + ' ' + (accountCount === 1 ? 'account' : 'accounts');
            return {
              html: { used: entry.used },
              row: '<tr>' +
                '<td data-label="Model"><strong>' + escapeHtml(entry.model) + '</strong></td>' +
                '<td data-label="Accounts">' + escapeHtml(accountLabel) + '</td>' +
                '<td data-label="RPD left"><strong>' + escapeHtml(fmtNumber(entry.remaining)) + '</strong></td>' +
                '<td data-label="Used / limit">' + escapeHtml(fmtNumber(entry.used)) + ' / ' + escapeHtml(fmtNumber(entry.limit)) + '</td>' +
                quotaMeterCell(entry.used, entry.limit) +
              '</tr>',
            };
          });
        renderRpdRows(publicRpdTable, modelRows, 5);

        if (publicRpdAccountTable) {
          const accountRows = perAccount
            .sort(function(left, right) {
              const accountDelta = String(left.account).localeCompare(String(right.account));
              return accountDelta !== 0 ? accountDelta : byModelPower(left, right);
            })
            .map(function(entry) {
              return {
                html: { used: entry.used },
                row: '<tr>' +
                  '<td data-label="Account"><strong>' + escapeHtml(entry.account) + '</strong></td>' +
                  '<td data-label="Model">' + escapeHtml(entry.model) + '</td>' +
                  '<td data-label="RPD left"><strong>' + escapeHtml(fmtNumber(entry.remaining)) + '</strong></td>' +
                  '<td data-label="Used / limit">' + escapeHtml(fmtNumber(entry.used)) + ' / ' + escapeHtml(fmtNumber(entry.limit)) + '</td>' +
                  quotaMeterCell(entry.used, entry.limit) +
                '</tr>',
              };
            });
          renderRpdRows(publicRpdAccountTable, accountRows, 5);
        }
      }

      function renderNvidiaModels(summary) {
        if (!nvidiaSection || !nvidiaTable) return;
        const nvidia = summary && summary.nvidia ? summary.nvidia : null;
        const models = nvidia && Array.isArray(nvidia.models) ? nvidia.models : [];
        if (!nvidia || nvidia.enabled !== true || models.length === 0) {
          nvidiaSection.style.display = 'none';
          return;
        }
        nvidiaSection.style.display = '';
        if (nvidiaMeta) {
          const pills = [];
          pills.push('<span class="chip ' + (nvidia.available ? 'good' : 'bad') + '">' + (nvidia.available ? 'Available' : 'Unavailable') + '</span>');
          if (nvidia.rpm && typeof nvidia.rpm.used === 'number') {
            pills.push('<span class="chip">RPM ' + escapeHtml(String(nvidia.rpm.used)) + ' / ' + escapeHtml(String(nvidia.rpm.limit)) + '</span>');
          }
          if (nvidia.lastResolvedModel) {
            pills.push('<span class="chip">Last winner ' + escapeHtml(String(nvidia.lastResolvedModel)) + '</span>');
          }
          if (nvidia.race && nvidia.race.enabled) {
            pills.push('<span class="chip">Race ×' + escapeHtml(String(nvidia.race.maxCandidates)) + '</span>');
          }
          if (nvidia.probe && nvidia.probe.enabled) {
            pills.push('<span class="chip">Probe ' + escapeHtml(String(Math.round((nvidia.probe.intervalMs || 0) / 60000))) + 'm</span>');
          }
          nvidiaMeta.innerHTML = pills.join('');
        }
        nvidiaTable.innerHTML = models.map(function(model) {
          const hour = model.hour || null;
          const overall = model.overall || null;
          const ttfb = hour && hour.avgTtfbMs !== null && hour.avgTtfbMs !== undefined ? hour.avgTtfbMs
            : (overall && overall.avgTtfbMs !== null && overall.avgTtfbMs !== undefined ? overall.avgTtfbMs : null);
          const ttfbLabel = ttfb === null ? '—' : (ttfb >= 1000 ? (Math.round(ttfb / 100) / 10) + 's' : ttfb + 'ms');
          const ttfbSource = hour && hour.avgTtfbMs !== null && hour.avgTtfbMs !== undefined ? '' : (ttfb === null ? '' : ' (all)');
          // Average full response time (total latency): prefer the stable overall history,
          // fall back to the current hour. This is what the model actually costs in wall time.
          const respMs = overall && overall.avgLatencyMs !== null && overall.avgLatencyMs !== undefined ? overall.avgLatencyMs
            : (hour && hour.avgLatencyMs !== null && hour.avgLatencyMs !== undefined ? hour.avgLatencyMs : null);
          const respLabel = respMs === null ? '—' : (respMs >= 1000 ? (Math.round(respMs / 100) / 10) + 's' : Math.round(respMs) + 'ms');
          const successRate = hour && typeof hour.successRate === 'number' ? hour.successRate
            : (overall && typeof overall.successRate === 'number' ? overall.successRate : null);
          const samples = (hour && hour.samples) || (overall && overall.samples) || 0;
          const successLabel = successRate === null ? '—' : Math.round(successRate * 100) + '% · ' + samples;
          let statusChip;
          if (model.coolingDown) {
            statusChip = '<span class="chip bad">cooldown</span>';
          } else if (model.lastStatus === 'success') {
            statusChip = '<span class="chip good">ok</span>';
          } else if (model.lastStatus === 'timeout') {
            statusChip = '<span class="chip warn">stalled</span>';
          } else if (model.lastStatus === 'failure') {
            statusChip = '<span class="chip warn">' + escapeHtml(String(model.lastErrorCode || 'error')) + '</span>';
          } else {
            statusChip = '<span class="chip">no data</span>';
          }
          return '<tr>' +
            '<td data-label="Model"><strong>' + escapeHtml(String(model.id || '')) + '</strong></td>' +
            '<td data-label="Tier"><span class="chip">' + escapeHtml(String(model.tier || '')) + '</span></td>' +
            '<td data-label="Score now">' + escapeHtml(String(typeof model.score === 'number' ? Math.round(model.score) : '—')) + '</td>' +
            '<td data-label="TTFB (hour)">' + escapeHtml(ttfbLabel + ttfbSource) + '</td>' +
            '<td data-label="Avg resp">' + escapeHtml(respLabel) + '</td>' +
            '<td data-label="Success">' + escapeHtml(successLabel) + '</td>' +
            '<td data-label="Status">' + statusChip + '</td>' +
          '</tr>';
        }).join('');
      }

      function renderOllamaLocalRpd(summary) {
        if (!ollamaLocalSection || !ollamaLocalTable) return;
        const local = summary && summary.ollamaLocal ? summary.ollamaLocal : null;
        const models = local && Array.isArray(local.models) ? local.models : [];
        if (!local || local.enabled !== true || models.length === 0) {
          ollamaLocalSection.style.display = 'none';
          return;
        }
        ollamaLocalSection.style.display = '';
        ollamaLocalTable.innerHTML = models.map(function(model) {
          const id = String(model.model || 'unknown');
          const kind = String(model.kind || 'text');
          const used = typeof model.used === 'number' ? model.used : 0;
          const limit = typeof model.limit === 'number' && model.limit > 0 ? model.limit : null;
          const percent = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
          const meterClass = percent >= 100 ? 'bad' : percent > 75 ? 'warn' : 'good';
          const rpdLabel = limit ? (fmtNumber(used) + ' / ' + fmtNumber(limit)) : (fmtNumber(used) + ' / ∞');
          return '<tr>' +
            '<td data-label="Model"><strong>' + escapeHtml(id) + '</strong></td>' +
            '<td data-label="Type"><span class="chip">' + escapeHtml(kind) + '</span></td>' +
            '<td data-label="RPD">' + escapeHtml(rpdLabel) + '</td>' +
            '<td data-label=""><div class="quota-meter ' + meterClass + '" title="' + escapeHtml(String(percent)) + '% used"><span style="width:' + escapeHtml(String(percent)) + '%"></span></div></td>' +
          '</tr>';
        }).join('');
      }

      function renderAgnes(summary) {
        if (!agnesSection || !agnesTable) return;
        const agnes = summary && summary.agnes ? summary.agnes : null;
        const models = agnes && Array.isArray(agnes.models) ? agnes.models : [];
        if (!agnes || agnes.enabled !== true || models.length === 0) {
          agnesSection.style.display = 'none';
          return;
        }
        agnesSection.style.display = '';
        agnesTable.innerHTML = models.map(function(model) {
          const id = String(model.model || 'unknown');
          const kind = String(model.kind || 'image');
          const used = typeof model.used === 'number' ? model.used : 0;
          return '<tr>' +
            '<td data-label="Model"><strong>' + escapeHtml(id) + '</strong></td>' +
            '<td data-label="Type"><span class="chip">' + escapeHtml(kind) + '</span></td>' +
            '<td data-label="Requests today">' + escapeHtml(fmtNumber(used)) + '</td>' +
            '<td data-label=""></td>' +
          '</tr>';
        }).join('');
      }

      function renderHourlyChart(summary) {
        const points = (summary.charts && summary.charts.hourly) || [];
        const maxRequests = points.reduce(function(max, item) { return Math.max(max, item.requests || 0); }, 0) || 1;
        hourlyChart.innerHTML = points.map(function(item) {
          const requests = item.requests || 0;
          const failed = item.failed || 0;
          const requestHeight = Math.max(4, Math.round((requests / maxRequests) * 160));
          const failedHeight = requests > 0 ? Math.max(0, Math.round((failed / maxRequests) * 160)) : 0;
          return '<div class="bar-column">' +
            '<div class="bar-stack">' +
              '<div class="bar" style="height:' + requestHeight + 'px"></div>' +
              (failed > 0 ? '<div class="bar fail" style="height:' + failedHeight + 'px"></div>' : '') +
            '</div>' +
            '<div class="bar-label">' + escapeHtml(item.label || '') + '</div>' +
          '</div>';
        }).join('');
      }

      function renderRouteChart(summary) {
        const points = (summary.charts && summary.charts.routes) || [];
        const maxRequests = points.reduce(function(max, item) { return Math.max(max, item.requests || 0); }, 0) || 1;
        const totalRequests = points.reduce(function(total, item) { return total + (item.requests || 0); }, 0) || 1;
        routeChart.innerHTML = points.map(function(item) {
          const requests = item.requests || 0;
          const width = Math.max(6, Math.round((requests / maxRequests) * 100));
          const routeInfo = describeRouteFamily(item.label);
          const share = Math.round((requests / totalRequests) * 1000) / 10;
          return '<div class="route-item">' +
            '<div class="route-meta"><strong>' + escapeHtml(routeInfo.title) + '</strong><span class="muted">' + escapeHtml(String(requests)) + ' req · ' + escapeHtml(String(share)) + '%</span></div>' +
            '<div class="route-track"><div class="route-fill" style="width:' + width + '%"></div></div>' +
            '<div class="footer-note">' + escapeHtml(routeInfo.detail) + '</div>' +
          '</div>';
        }).join('') || '<div class="muted">No compatibility traffic logged in the latest 240 interactions.</div>';
      }

      function modelId(entry) {
        return entry && typeof entry.id === 'string' ? entry.id.trim() : '';
      }

      function modelDisplayName(entry) {
        const displayName = entry && typeof entry.displayName === 'string' ? entry.displayName.trim() : '';
        return displayName || modelId(entry);
      }

      function modelCapabilities(entry) {
        return entry && entry.capabilities && typeof entry.capabilities === 'object' ? entry.capabilities : {};
      }

      function modelSupportsChat(entry) {
        return modelCapabilities(entry).chat === true;
      }

      function modelSupportsImage(entry) {
        return modelCapabilities(entry).imageGeneration === true;
      }

      function modelSupportsRouter(entry) {
        const capabilities = modelCapabilities(entry);
        return !requiresDesktopRoute(entry) && (modelSupportsChat(entry) || modelSupportsImage(entry) || capabilities.longRunning === true);
      }

      function requiresDesktopRoute(entry) {
        const capabilities = modelCapabilities(entry);
        const id = modelId(entry);
        return capabilities.decisions === true || /^gemini-decision-/.test(id) ||
          (/^gemini-/.test(id) && (capabilities.live || capabilities.nativeAudio || /-(?:live|native-audio)(?:-|$)/.test(id)));
      }

      function modelSupportsAppPolicy(entry) {
        const capabilities = modelCapabilities(entry);
        return modelSupportsRouter(entry) || capabilities.embeddings === true || capabilities.tts === true;
      }

      function modelCapabilityTags(entry) {
        const capabilities = modelCapabilities(entry);
        return [
          capabilities.chat ? 'chat' : '',
          capabilities.decisions ? 'decisions' : '',
          capabilities.imageGeneration ? 'image' : '',
          capabilities.live ? 'live' : '',
          capabilities.nativeAudio ? 'native-audio' : '',
          capabilities.tts ? 'tts' : '',
          capabilities.embeddings ? 'embeddings' : '',
          capabilities.longRunning ? 'long-running' : '',
        ].filter(Boolean);
      }

      function getModelCatalog() {
        const entries = Array.isArray(state.modelCatalog) ? state.modelCatalog : [];
        if (entries.length > 0) return entries;
        return (bootstrap.modelIds || []).map(function(id) {
          return {
            id: id,
            displayName: id,
            label: id,
            capabilities: {
              chat: !/embedding|-tts(?:-|$)|^gemini-decision-/i.test(String(id)),
              decisions: /^gemini-decision-/i.test(String(id)),
              embeddings: /embedding/i.test(String(id)),
              tts: /-tts(?:-|$)/i.test(String(id)),
              imageGeneration: /image|nano-banana/i.test(String(id)),
            },
          };
        });
      }

      function getAllowedModelSelection() {
        return Array.from(allowedModelsOptions.querySelectorAll('input[name="allowedModels"]:checked'))
          .map(function(input) { return String(input.value || '').trim(); })
          .filter(Boolean);
      }

      function getModelAccess() {
        return allowedModelsAll && allowedModelsAll.checked ? 'all' : 'custom';
      }

      function markAppFormDirty() {
        state.appFormDirty = true;
        state.appFormRevision += 1;
      }

      function syncAllowedModelControls() {
        const allModels = getModelAccess() === 'all';
        Array.from(allowedModelsOptions.querySelectorAll('input[name="allowedModels"]')).forEach(function(input) {
          input.disabled = allModels || input.dataset.compatible !== 'true';
        });
        if (allowedModelsSelectAll) allowedModelsSelectAll.disabled = allModels;
        if (allowedModelsClear) allowedModelsClear.disabled = allModels;
        if (allowedModelsPicker) allowedModelsPicker.classList.toggle('is-disabled', allModels);
      }

      function setAllowedModelSelection(models, modelAccess) {
        const selected = new Set((Array.isArray(models) ? models : []).map(function(model) { return String(model || '').trim(); }).filter(Boolean));
        Array.from(allowedModelsOptions.querySelectorAll('input[name="allowedModels"]')).forEach(function(input) {
          if (input.dataset.compatible === 'true') {
            input.checked = selected.has(String(input.value || '').trim());
          }
        });
        if (allowedModelsAll) allowedModelsAll.checked = modelAccess === 'all';
        syncAllowedModelControls();
        updateAllowedModelsSummary();
      }

      function updateAllowedModelsSummary() {
        const selected = getAllowedModelSelection();
        const allModels = getModelAccess() === 'all';
        const preview = selected.length > 3
          ? selected.slice(0, 3).join(', ') + ', +' + String(selected.length - 3) + ' more'
          : selected.join(', ');
        const summary = allowedModelsPicker ? allowedModelsPicker.querySelector('summary') : null;
        if (summary) {
          summary.textContent = allModels
            ? ('All standard models (' + String(getModelCatalog().filter(modelSupportsAppPolicy).length) + ')')
            : selected.length > 0
            ? ('Select allowed models (' + selected.length + ' selected)')
            : 'Select allowed models';
        }
        allowedModelsSummary.textContent = allModels
          ? 'All standard models are allowed, including future additions.'
          : selected.length > 0
          ? (selected.length + ' selected: ' + preview)
          : 'Standard routes disabled.';
      }

      function renderAllowedModelsPicker(modelCatalog, selectedModels, modelAccess) {
        const selected = new Set((Array.isArray(selectedModels) ? selectedModels : []).map(function(model) { return String(model || '').trim(); }).filter(Boolean));
        const sourceEntries = Array.isArray(modelCatalog) && modelCatalog.length > 0 ? modelCatalog : getModelCatalog();
        const entries = sourceEntries
          .filter(function(entry) { return !requiresDesktopRoute(entry); })
          .sort(function(left, right) {
            const leftCompatible = modelSupportsAppPolicy(left) ? 0 : 1;
            const rightCompatible = modelSupportsAppPolicy(right) ? 0 : 1;
            if (leftCompatible !== rightCompatible) return leftCompatible - rightCompatible;
            return byModelPower(left, right);
          });

        allowedModelsOptions.innerHTML = entries.map(function(entry) {
          const id = modelId(entry);
          const compatible = modelSupportsAppPolicy(entry);
          const capabilityTags = modelCapabilityTags(entry);
          const notes = [];
          if (modelDisplayName(entry) && modelDisplayName(entry) !== id) notes.push(modelDisplayName(entry));
          if (capabilityTags.length > 0) notes.push(capabilityTags.join(', '));
          if (!compatible) notes.push('not exposed by the current router');
          return '<label class="model-picker-option' + (compatible ? '' : ' is-disabled') + '">' +
            '<div><input type="checkbox" name="allowedModels" data-compatible="' + String(compatible) + '" value="' + escapeHtml(id) + '"' + (selected.has(id) ? ' checked' : '') + (compatible ? '' : ' disabled') + ' />' +
              '<span class="model-picker-title">' + escapeHtml(id) + '</span></div>' +
            '<div class="footer-note">' + escapeHtml(notes.join(' · ') || 'Gemini API model') + '</div>' +
          '</label>';
        }).join('') || '<div class="footer-note" style="padding:12px 14px">No Gemini model catalog available yet.</div>';

        if (allowedModelsAll) allowedModelsAll.checked = modelAccess === 'all';
        syncAllowedModelControls();
        updateAllowedModelsSummary();
      }

      function findActiveAppById(appId) {
        return state.apps.find(function(app) {
          return !app.revokedAt && app.id === appId;
        }) || null;
      }

      function syncSpeechOptions() {
        const speech = state.adminSummary && state.adminSummary.speech || {};
        const models = speech.models || [];
        const assign = function(select, options) {
          const current = select.value;
          select.replaceChildren(...options.map(function(option) { return new Option(option.label, option.value); }));
          if (options.some(function(option) { return option.value === current; })) select.value = current;
        };
        const apps = state.apps.filter(function(app) {
          return !app.revokedAt && models.some(function(model) { return app.allowedModels.includes(model); });
        });
        assign(speechApp, apps.map(function(app) { return { value: app.id, label: app.name }; }));
        const app = apps.find(function(app) { return app.id === speechApp.value; });
        const granted = app ? models.filter(function(model) { return app.allowedModels.includes(model); }) : [];
        assign(speechModel, [{ value: '', label: 'Automatic' }].concat(granted.map(function(model) {
          return { value: model, label: model };
        })));
        const voices = (speech.voices || []).filter(function(voice) { return !speechGender.value || voice.gender === speechGender.value; });
        assign(speechVoice, voices.map(function(voice) { return { value: voice.id, label: voice.id + ' · ' + voice.description }; }));
        speechApp.disabled = !apps.length;
        speechModel.disabled = !apps.length;
        speechForm.querySelector('button[type="submit"]').disabled = !apps.length || speechForm.dataset.submitting === 'true';
      }

      function speechQueueLabel(queue) {
        return queue ? 'Active ' + queue.active + '/' + queue.concurrency + ' · Waiting ' + queue.queued + '/' + queue.maxQueued : '';
      }

      function renderModelQuota(table, models, groups, showRemaining) {
        table.innerHTML = models.map(function(id) {
          const rows = groups.flatMap(function(group) {
            return (group.models || []).filter(function(model) {
              return model.model === id && Array.isArray(model.accountIds) && model.accountIds.length > 0;
            });
          });
          const accounts = new Set(rows.flatMap(function(row) { return row.accountIds; }));
          const metric = function(name, remaining) {
            if (!rows.length) return '—';
            const counters = rows.map(function(row) { return row[name]; });
            const sum = function(field) {
              return counters.every(function(counter) { return Number.isFinite(counter && counter[field]); })
                ? fmtNumber(counters.reduce(function(total, counter) { return total + counter[field]; }, 0)) : '—';
            };
            return remaining ? sum('remaining') : sum('used') + ' / ' + sum('limit');
          };
          const label = showRemaining ? ' left' : ' used';
          return '<tr><td data-label="' + (showRemaining ? 'Model' : 'Speech model') + '"><strong>' + escapeHtml(id) + '</strong></td>' +
            '<td data-label="Accounts">' + fmtNumber(accounts.size) + '</td>' +
            '<td data-label="RPM' + label + '">' + metric('rpm', showRemaining) + '</td>' +
            '<td data-label="TPM' + label + '">' + metric('tpm', showRemaining) + '</td>' +
            '<td data-label="RPD used">' + metric('rpd') + '</td><td data-label="RPD left"><strong>' + metric('rpd', true) + '</strong></td></tr>';
        }).join('');
      }

      function renderDesktopQuotas(summary) {
        const quota = (summary.provider && summary.provider.quota) || {};
        desktopFamilies.forEach(function(family) {
          const section = document.getElementById(family + '-overview-section');
          const models = summary[family] && summary[family].models || [];
          section.hidden = !models.length;
          if (section.hidden) return;
          document.getElementById(family + '-overview-count').textContent = models.length + (models.length === 1 ? ' model' : ' models');
          document.getElementById(family + '-overview-reset').textContent =
            'Local estimates. A dash indicates missing quota data. RPD resets at ' + (quota.rpdResetAt ? formatTimestamp(quota.rpdResetAt) : 'the next Pacific midnight') + '.';
          renderModelQuota(document.getElementById(family + '-overview-quota'), models, quota.quotaGroups || [], true);
        });
      }

      function renderPublicSpeech(summary) {
        const speech = summary.speech;
        const section = document.getElementById('speech-overview-section');
        section.hidden = !speech || !speech.models || !speech.models.length;
        if (section.hidden) return;
        const quota = (summary.provider && summary.provider.quota) || {};
        document.getElementById('speech-overview-queue').textContent = speechQueueLabel(speech.queue);
        document.getElementById('speech-overview-reset').textContent =
          'Local quota estimates. RPD resets at ' + (quota.rpdResetAt ? formatTimestamp(quota.rpdResetAt) : 'the next Pacific midnight') + '.';
        renderModelQuota(document.getElementById('speech-overview-quota'), speech.models, quota.quotaGroups || [], false);
      }

      function renderSpeech(data) {
        const speech = data.speech || {};
        const models = speech.models || [];
        document.getElementById('speech-queue').textContent = models.length
          ? speechQueueLabel(speech.queue) : 'Speech synthesis is disabled.';
        const groups = data.backends && data.backends.geminiApi && data.backends.geminiApi.quotaGroups || [];
        renderModelQuota(document.getElementById('speech-quota'), models, groups, false);
        syncSpeechOptions();
      }

      speechApp.addEventListener('change', syncSpeechOptions);
      speechGender.addEventListener('change', syncSpeechOptions);
      speechForm.addEventListener('submit', async function(event) {
        event.preventDefault();
        if (speechForm.dataset.submitting === 'true') return;
        speechForm.dataset.submitting = 'true';
        speechForm.querySelector('button[type="submit"]').disabled = true;
        speechStatus.textContent = 'Generating audio…';
        if (speechAudioUrl) URL.revokeObjectURL(speechAudioUrl);
        speechAudioUrl = null;
        speechAudio.removeAttribute('src');
        speechAudio.hidden = true;
        try {
          const form = speechForm.elements;
          const response = await fetch('/admin/tts', {
            method: 'POST', credentials: 'include',
            headers: { 'content-type': 'application/json', 'x-gemrouter-csrf': state.csrfToken || '' },
            body: JSON.stringify({ appId: speechApp.value, model: speechModel.value, voice: speechVoice.value,
              input: form.input.value, speed: Number(form.speed.value), response_format: form.response_format.value }),
          });
          if (!response.ok) throw new Error(normalizeRequestError(response, await response.json().catch(function() { return null; })));
          speechAudioUrl = URL.createObjectURL(await response.blob());
          speechAudio.src = speechAudioUrl;
          speechAudio.hidden = false;
          speechStatus.textContent = [response.headers.get('x-gemrouter-backend-model'), response.headers.get('x-gemrouter-voice')]
            .filter(Boolean).join(' · ');
        } catch (error) {
          speechStatus.textContent = error.message || 'Speech request failed.';
        } finally {
          speechForm.dataset.submitting = 'false';
          syncSpeechOptions();
          void loadAdminSummary().catch(function() {});
        }
      });

      function fillModelOptions(selectedModel) {
        const app = findActiveAppById(promptApp.value);
        const allowed = new Set(app && Array.isArray(app.allowedModels) ? app.allowedModels : []);
        const options = getModelCatalog().filter(function(entry) {
          const id = modelId(entry);
          return modelSupportsRouter(entry) && id && app && (app.modelAccess === 'all' || allowed.has(id))
            && (entry.provider !== 'codex' || app.codexEnabled === true);
        }).sort(byModelPower);
        const nextSelected = typeof selectedModel === 'string' && selectedModel.trim() ? selectedModel.trim() : promptModel.value;
        promptModel.innerHTML = options
          .map(function(entry) {
            const id = modelId(entry);
            const label = modelSupportsImage(entry)
              ? id + ' [image]'
              : id;
            return '<option value="' + escapeHtml(id) + '">' + escapeHtml(label) + '</option>';
          })
          .join('');
        if (options.length === 0) {
          promptModel.innerHTML = '<option value="">No compatible models enabled for this app</option>';
          promptModel.disabled = true;
          return;
        }
        promptModel.disabled = false;
        if (nextSelected && options.some(function(entry) { return modelId(entry) === nextSelected; })) {
          promptModel.value = nextSelected;
        } else {
          promptModel.value = modelId(options[0]);
        }
      }

      function fillAppOptions(apps) {
        const previous = promptApp.value;
        const activeApps = apps.filter(function(app) { return !app.revokedAt; });
        promptApp.innerHTML = activeApps
          .map(function(app) { return '<option value="' + escapeHtml(app.id) + '">' + escapeHtml(app.name) + '</option>'; })
          .join('');
        if (previous && activeApps.some(function(app) { return app.id === previous; })) {
          promptApp.value = previous;
        } else if (activeApps[0]) {
          promptApp.value = activeApps[0].id;
        }
        fillModelOptions();
      }

      function renderRuntimePills(data) {
        if (!runtimePills) return;
        const runtime = data.runtime || {};
        const compatibility = data.compatibility || {};
        const routing = data.routing || {};
        const backends = data.backends || {};
        const geminiApi = backends.geminiApi || {};
        runtimePills.innerHTML = [
          '<span class="chip good">Admin session</span>',
          '<span class="chip">Backend-only</span>',
          '<span class="chip ' + (geminiApi.available ? 'good' : 'warn') + '">' + (geminiApi.available ? 'Gemini API available' : 'Gemini API attention') + '</span>',
          '<span class="chip">Default backend ' + escapeHtml(routing.activeDefaultBackend || routing.configuredDefaultBackend || 'auto') + '</span>',
          '<span class="chip">Last backend ' + escapeHtml(routing.lastBackendUsed || 'n/a') + '</span>',
          '<span class="chip">Primary surface ' + escapeHtml(compatibility.defaultSurface || 'gemrouter') + '</span>',
          '<span class="chip">Apps ' + escapeHtml(String(runtime.apps || 0)) + '</span>',
        ].join('');
      }

      function renderBackendDiagnostics(data) {
        const routing = data.routing || {};
        const backends = data.backends || {};
        const geminiApi = backends.geminiApi || {};
        backendPills.innerHTML = [
          '<span class="chip ' + (geminiApi.available ? 'good' : 'warn') + '">' + (geminiApi.available ? 'Gemini API available' : 'Gemini API attention') + '</span>',
          '<span class="chip">Accounts ' + escapeHtml(String(geminiApi.usableKeyCount || 0)) + '/' + escapeHtml(String(geminiApi.configuredKeyCount || 0)) + '</span>',
          '<span class="chip">Order ' + escapeHtml((data.backendOrder || []).join(' -> ') || 'n/a') + '</span>',
          '<span class="chip">Last backend ' + escapeHtml(routing.lastBackendUsed || 'n/a') + '</span>',
        ].join('');
        backendOutput.textContent = [
          'backend_order=' + (data.backendOrder || []).join(','),
          'configured_default_backend=' + String(routing.configuredDefaultBackend || ''),
          'active_default_backend=' + String(routing.activeDefaultBackend || ''),
          'last_backend_used=' + String(routing.lastBackendUsed || ''),
          'last_fallback_from=' + String(routing.lastFallbackFrom || ''),
          'last_fallback_reason=' + String(routing.lastFallbackReason || ''),
          'last_resolution_at=' + String(routing.lastResolutionAt || ''),
          '',
          '[gemini_api]',
          'enabled=' + String(Boolean(geminiApi.enabled)),
          'available=' + String(Boolean(geminiApi.available)),
          'configured_accounts=' + String(geminiApi.configuredKeyCount || 0),
          'usable_accounts=' + String(geminiApi.usableKeyCount || 0),
          'default_tier=' + String(geminiApi.defaultTier || ''),
          'base_url=' + String(geminiApi.baseUrl || ''),
          'version=' + String(geminiApi.version || ''),
          'last_account=' + String(geminiApi.lastSelectedKeyId || ''),
          'last_quota_group=' + String(geminiApi.lastSelectedQuotaGroup || ''),
          'last_model=' + String(geminiApi.lastResolvedModel || ''),
          'last_error=' + String(geminiApi.lastError || ''),
          'last_failure_at=' + String(geminiApi.lastFailureAt || ''),
          'last_success_at=' + String(geminiApi.lastSuccessAt || ''),
          'last_latency_ms=' + String(geminiApi.lastLatencyMs || ''),
        ].join('\\n');
        backendHint.textContent = geminiApi.lastUpstreamError && geminiApi.lastUpstreamError.message
          ? 'Last upstream error: ' + geminiApi.lastUpstreamError.message
          : 'Fallback stays on the Gemini API key pool; there is no browser or CLI backend.';
      }

      function syncProjectQuotaState(quota) {
        const payload = quota && typeof quota === 'object' ? quota : {};
        state.projectQuota = {
          source: payload.source || 'local-ledger',
          authoritative: payload.authoritative === true,
          monitoringAuthoritative: payload.monitoringAuthoritative === true,
          updatedAt: payload.updatedAt || null,
          lastError: payload.lastError || payload.projectQuotaLastError || null,
          projectQuotas: Array.isArray(payload.projectQuotas) ? payload.projectQuotas : [],
        };
      }

      function resolveProjectQuotaState(quota) {
        if (state.projectQuota && typeof state.projectQuota === 'object') {
          return state.projectQuota;
        }
        return quota && typeof quota === 'object' ? quota : {};
      }

      function lookupAccountIdByProjectId(apiKeys, projectId) {
        const normalizedProjectId = String(projectId || '').trim();
        if (!normalizedProjectId) return 'unknown';
        const match = Array.isArray(apiKeys)
          ? apiKeys.find(function(key) {
            return String(key && key.projectId || '').trim() === normalizedProjectId;
          })
          : null;
        return match && match.id ? String(match.id) : normalizedProjectId;
      }

      function extractProjectQuotaPredictRpm(projectQuota) {
        const metrics = Array.isArray(projectQuota && projectQuota.metrics) ? projectQuota.metrics : [];
        const metric = metrics.find(function(entry) {
          return String(entry && entry.metric || '') === 'generativelanguage.googleapis.com/predict_requests_free_tier_per_model';
        });
        if (!metric || !Array.isArray(metric.limits)) return null;
        for (const limit of metric.limits) {
          const quotaBuckets = Array.isArray(limit && limit.quotaBuckets) ? limit.quotaBuckets : [];
          const bucket = quotaBuckets.find(function(entry) {
            return !entry.dimensions || Object.keys(entry.dimensions).length === 0;
          }) || quotaBuckets[0];
          if (bucket && bucket.effectiveLimit !== undefined && bucket.effectiveLimit !== null) {
            return String(bucket.effectiveLimit);
          }
        }
        return null;
      }

      function renderProviderState(data) {
        const provider = data.provider || {};
        const geminiApi = provider.geminiApi || {};
        const quota = provider.quota || {};
        const models = Array.isArray(provider.models) ? provider.models : [];
        const directModels = models.filter(function(model) { return model && model.kind === 'gemini-api'; });
        const directModelCount = directModels.length || provider.directModelCount || 0;
        providerPills.innerHTML = '';

        providerOutput.textContent = [
          '[gemini_api]',
          'enabled=' + String(Boolean(geminiApi.enabled)),
          'configured_accounts=' + String(geminiApi.configuredKeyCount || 0),
          'usable_accounts=' + String(geminiApi.usableKeyCount || 0),
          'default_tier=' + String(geminiApi.defaultTier || ''),
          'last_account=' + String(geminiApi.lastSelectedKeyId || ''),
          'last_quota_group=' + String(geminiApi.lastSelectedQuotaGroup || ''),
          'last_model=' + String(geminiApi.lastResolvedModel || ''),
          'last_error=' + String(geminiApi.lastError || ''),
          'model_discovery_last_refresh=' + String((geminiApi.modelDiscovery && geminiApi.modelDiscovery.lastRefreshAt) || ''),
          'model_discovery_last_error=' + String((geminiApi.modelDiscovery && geminiApi.modelDiscovery.lastError) || ''),
          '',
          '[upstream]',
          'status=' + String((geminiApi.lastUpstreamError && geminiApi.lastUpstreamError.status) || ''),
          'code=' + String((geminiApi.lastUpstreamError && geminiApi.lastUpstreamError.code) || ''),
          'google_status=' + String((geminiApi.lastUpstreamError && geminiApi.lastUpstreamError.googleStatus) || ''),
          'google_reason=' + String((geminiApi.lastUpstreamError && geminiApi.lastUpstreamError.googleReason) || ''),
          'message=' + String((geminiApi.lastUpstreamError && geminiApi.lastUpstreamError.message) || ''),
          '',
          '[models]',
          ...(models.length > 0
            ? models.map(function(model) {
              return [
                String(model.id || ''),
                'backend=gemini-api',
                'kind=' + String(model.kind || ''),
                'available=' + String(Boolean(model.available)),
              ].join(' ');
            })
            : ['none']),
        ].join('\\n');
      }

      function quotaMetricUsed(metric) {
        return Boolean(metric && typeof metric.used === 'number' && metric.used > 0);
      }

      function hasQuotaActivity(model) {
        return quotaMetricUsed(model && model.rpm) || quotaMetricUsed(model && model.tpm) || quotaMetricUsed(model && model.rpd);
      }

      function formatQuotaMetric(metric) {
        if (!metric) return '0 / n/a';
        const used = fmtNumber(metric.used || 0);
        const limit = metric.limit === null || metric.limit === undefined ? 'unlimited' : fmtNumber(metric.limit);
        const remaining = metric.remaining === null || metric.remaining === undefined ? 'unlimited' : fmtNumber(metric.remaining);
        return used + ' / ' + limit + '<div class="footer-note">remaining ' + remaining + '</div>';
      }

      function formatTimestamp(value) {
        if (!value) return 'never';
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return String(value).replace(/\\.\\d{3}Z$/, 'Z');
        return date.toLocaleString(undefined, {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          timeZoneName: 'short',
        });
      }

      function formatRetryAfter(value, source) {
        if (!value) return 'ready';
        if (source === 'retry-after') return 'retry after ' + formatTimestamp(value);
        if (source === 'daily-depleted' || source === 'pacific-reset') return 'daily quota depleted · resets ' + formatTimestamp(value);
        if (source === '429-backoff') return 'rate-limit backoff until ' + formatTimestamp(value);
        if (source === 'high-demand') return 'upstream busy until ' + formatTimestamp(value);
        return 'local counter active';
      }

      function renderHiddenLabel(label) {
        return '<span class="muted">' + escapeHtml(label) + '</span>';
      }

      function renderGeminiApiKeyTable(apiKeys) {
        geminiApiKeysTable.innerHTML = apiKeys.map(function(key) {
          const enabled = key.enabled !== false;
          const accountId = typeof key.id === 'string' && key.id.trim() ? key.id.trim() : '';
          const owner = typeof key.owner === 'string' && key.owner.trim() ? key.owner.trim() : '';
          const quotaGroup = typeof key.quotaGroup === 'string' && key.quotaGroup.trim() ? key.quotaGroup.trim() : '';
          const accountLabel = accountId ? '<strong>' + escapeHtml(accountId) + '</strong>' : renderHiddenLabel('hidden in guest view');
          const accountMeta = owner ? escapeHtml(owner) : 'API key hidden';
          const quotaLabel = quotaGroup ? escapeHtml(quotaGroup) : renderHiddenLabel('hidden in guest view');
          return '<tr>' +
            '<td data-label="Account">' + accountLabel + '<div class="footer-note">' + accountMeta + '</div></td>' +
            '<td data-label="Quota Group">' + quotaLabel + '<div class="footer-note">' + escapeHtml(formatTimestamp(key.lastUsedAt)) + '</div></td>' +
            '<td data-label="Priority">' + escapeHtml(String(key.priority || 0)) + '</td>' +
            '<td data-label="Health"><span class="chip ' + (enabled ? 'good' : 'warn') + '">' + (enabled ? 'enabled' : 'disabled') + '</span></td>' +
          '</tr>';
        }).join('') || '<tr><td colspan="4" class="muted">No Gemini API accounts configured.</td></tr>';
      }

      function lookupEffectiveLimitFromMetrics(serviceUsageMetrics, quotaMetric, model, isAllocation) {
        if (!Array.isArray(serviceUsageMetrics)) return null;
        const metric = serviceUsageMetrics.find(function(m) { return String(m && m.metric || '') === quotaMetric; });
        if (!metric || !Array.isArray(metric.limits)) return null;
        for (var li = 0; li < metric.limits.length; li++) {
          var limit = metric.limits[li];
          if (!Array.isArray(limit.quotaBuckets)) continue;
          var buckets = limit.quotaBuckets;
          var match = null;
          if (model) {
            match = buckets.find(function(b) {
              var dims = b.dimensions || {};
              return String(dims.model || dims.model_id || '').toLowerCase() === String(model).toLowerCase();
            });
          }
          if (!match) match = buckets.find(function(b) { return !b.dimensions || Object.keys(b.dimensions).length === 0; });
          if (!match) match = buckets[0];
          if (match && match.effectiveLimit !== null && match.effectiveLimit !== undefined) {
            return parseInt(String(match.effectiveLimit), 10) || null;
          }
        }
        return null;
      }


      function renderGeminiApiQuotaTable(quotaGroups, supportedModelIds) {
        const rows = [];
        const supported = Array.isArray(supportedModelIds) && supportedModelIds.length > 0
          ? new Set(supportedModelIds)
          : null;
        quotaGroups.forEach(function(group) {
          const models = Array.isArray(group.models)
            ? group.models.filter(function(model) {
              const modelId = typeof model.model === 'string' ? model.model.trim() : '';
              // Skip models with all-zero limits (removed from config but still in ledger)
              const zeroLimits = model.rpm && model.tpm && model.rpd &&
                model.rpm.limit === 0 && model.tpm.limit === 0 && model.rpd.limit === 0;
              if (zeroLimits) return false;
              return (!supported || supported.has(modelId)) && hasQuotaActivity(model);
            })
            : [];
          const groupId = typeof group.id === 'string' && group.id.trim() ? group.id.trim() : '';
          const groupLabel = groupId ? escapeHtml(groupId) : renderHiddenLabel('hidden in guest view');
          models.slice(0, 12).forEach(function(model) {
            const cooldown = formatRetryAfter(model.cooldownUntil, model.cooldownSource);
            // If upstream headers were captured from the Gemini API response, prefer those for RPM/RPD display
            const hasUpstream = model.upstreamRpmLimit !== null || model.upstreamRpdLimit !== null;
            const rpmDisplay = hasUpstream && model.upstreamRpmRemaining !== null
              ? '<span title="From Gemini API response headers (authoritative)">' +
                  escapeHtml(String(model.upstreamRpmRemaining)) + ' left / ' +
                  (model.upstreamRpmLimit !== null ? escapeHtml(String(model.upstreamRpmLimit)) : '-') +
                  ' <span class="chip good" style="font-size:0.7em">upstream</span></span>'
              : formatQuotaMetric(model.rpm);
            const rpdDisplay = hasUpstream && model.upstreamRpdRemaining !== null
              ? '<span title="From Gemini API response headers (authoritative)">' +
                  escapeHtml(String(model.upstreamRpdRemaining)) + ' left / ' +
                  (model.upstreamRpdLimit !== null ? escapeHtml(String(model.upstreamRpdLimit)) : '-') +
                  ' <span class="chip good" style="font-size:0.7em">upstream</span></span>'
              : formatQuotaMetric(model.rpd);
            const headerNote = model.upstreamHeadersAt
              ? '<div class="footer-note">headers at ' + escapeHtml(formatTimestamp(model.upstreamHeadersAt)) + '</div>'
              : (model.upstreamHeadersRaw === null ? '<div class="footer-note muted">no upstream headers yet</div>' : '');
            rows.push('<tr>' +
              '<td data-label="Group">' + groupLabel + '</td>' +
              '<td data-label="Model"><strong>' + escapeHtml(String(model.model || 'unknown')) + '</strong><div class="footer-note">RPD resets at Pacific midnight</div>' + headerNote + '</td>' +
              '<td data-label="RPM">' + rpmDisplay + '</td>' +
              '<td data-label="TPM">' + formatQuotaMetric(model.tpm) + '</td>' +
              '<td data-label="RPD">' + rpdDisplay + '</td>' +
              '<td data-label="State"><span class="chip ' + (model.cooldownUntil ? 'warn' : 'good') + '">' + escapeHtml(cooldown) + '</span></td>' +
            '</tr>');
          });
        });
        geminiApiQuotaTable.innerHTML = rows.join('') || '<tr><td colspan="6" class="muted">No quota activity recorded yet.</td></tr>';
      }

      function renderStats(summary) {
        if (!statsGrid) return;
        const totals = summary.totals;
        const feedback = summary.feedback;
        statsGrid.innerHTML = [
          ['Requests', fmtNumber(totals.requests), totals.succeeded + ' ok / ' + totals.failed + ' failed'],
          ['Tokens', fmtNumber(totals.totalTokens), fmtNumber(totals.promptTokens) + ' prompt / ' + fmtNumber(totals.completionTokens) + ' completion'],
          ['Avg latency', fmtNumber(totals.avgLatencyMs) + ' ms', 'Across logged interactions'],
          ['Feedback', feedback.good + ' good / ' + feedback.bad + ' bad', feedback.unrated + ' unrated'],
        ].map(function(entry) {
          return '<div class="card"><div class="label">' + escapeHtml(entry[0]) + '</div><div class="metric">' + escapeHtml(entry[1]) + '</div><div class="metric-sub">' + escapeHtml(entry[2]) + '</div></div>';
        }).join('');
      }

      function renderCompatibility(compatibility) {
        state.compatibility = compatibility || null;
        if (!compatibility) {
          compatibilityOutput.textContent = 'Compatibility surface snapshot unavailable.';
          return;
        }
        const endpoints = compatibility.endpoints || {};
        compatibilityForm.elements.defaultSurface.value = compatibility.defaultSurface || 'gemrouter';
        if (!compatibilityStatus.textContent.trim()) {
          compatibilityStatus.textContent = 'Changes apply automatically when you switch the surface.';
        }

        const gemrouter = endpoints.gemrouter || { enabled: false, routes: {} };
        const openai = endpoints.openai || { enabled: false, routes: {} };
        const deepseek = endpoints.deepseek || { enabled: false, routes: {} };
        const ollama = endpoints.ollama || { enabled: false, routes: {} };
        const ollamaServerUrl = ollama.routes ? (ollama.routes.baseUrl || '') : '';
        const ollamaAuthExample = ollamaServerUrl ? ollamaServerUrl.replace(/^https?:\\/\\//, function(prefix) { return prefix + '<API_KEY>@'; }) : '';
        const desktopBase = String((gemrouter.routes && gemrouter.routes.baseUrl) || bootstrap.publicBaseUrl || window.location.origin).replace(/\\/+$/, '');

        compatibilityOutput.textContent = [
          'default_surface=' + (compatibility.defaultSurface || 'gemrouter'),
          'enabled_surfaces=' + (compatibility.enabledSurfaces || []).join(','),
          '',
          '[gemrouter]',
          'enabled=' + String(Boolean(gemrouter.enabled)),
          'GEMROUTER_API_URL=' + String(gemrouter.routes && gemrouter.routes.baseUrl || ''),
          'models=' + String(gemrouter.routes && gemrouter.routes.models || ''),
          'chat=' + String(gemrouter.routes && gemrouter.routes.chat || ''),
          'embeddings=' + String(gemrouter.routes && gemrouter.routes.embeddings || ''),
          'images=' + String(gemrouter.routes && gemrouter.routes.images || ''),
          '',
          '[openai]',
          'enabled=' + String(Boolean(openai.enabled)),
          'OPENAI_API_URL=' + String(openai.routes && openai.routes.baseUrl || ''),
          'models=' + String(openai.routes && openai.routes.models || ''),
          'chat=' + String(openai.routes && openai.routes.chat || ''),
          'embeddings=' + String(openai.routes && openai.routes.embeddings || ''),
          'images=' + String(openai.routes && openai.routes.images || ''),
          'responses=' + String(openai.routes && openai.routes.responses || ''),
          '',
          '[vision]',
          'models=' + desktopBase + '/v1beta/models',
          'vision=' + desktopBase + '/vision',
          'openai_vision=' + desktopBase + '/v1/vision',
          'generate_content=' + desktopBase + '/v1beta/models/{model}:generateContent',
          'stream_generate_content=' + desktopBase + '/v1beta/models/{model}:streamGenerateContent',
          'live=' + desktopBase.replace(/^http/, 'ws') + livePath,
          '',
          '[decision]',
          'models=' + desktopBase + '/v1beta/models',
          'decisions=' + desktopBase + '/v1beta/decisions',
          '',
          '[deepseek]',
          'enabled=' + String(Boolean(deepseek.enabled)),
          'DEEPSEEK_API_URL=' + String(deepseek.routes && deepseek.routes.baseUrl || ''),
          'models=' + String(deepseek.routes && deepseek.routes.models || ''),
          'chat=' + String(deepseek.routes && deepseek.routes.chat || ''),
          'embeddings=' + String(deepseek.routes && deepseek.routes.embeddings || ''),
          'images=' + String(deepseek.routes && deepseek.routes.images || ''),
          '',
          '[ollama]',
          'enabled=' + String(Boolean(ollama.enabled)),
          'OLLAMA_SERVER_URL=' + ollamaServerUrl,
          'OLLAMA_SERVER_URL_with_basic_auth=' + ollamaAuthExample,
          'api_base=' + String(ollama.routes && (ollama.routes.apiBaseUrl || ollama.routes.baseUrl) || ''),
          'tags=' + String(ollama.routes && ollama.routes.tags || ''),
          'chat=' + String(ollama.routes && ollama.routes.chat || ''),
          'generate=' + String(ollama.routes && ollama.routes.generate || ''),
          'embed=' + String(ollama.routes && ollama.routes.embed || ''),
          'embeddings=' + String(ollama.routes && ollama.routes.embeddings || ''),
          'show=' + String(ollama.routes && ollama.routes.show || ''),
          'version=' + String(ollama.routes && ollama.routes.version || ''),
        ].join('\\n');
      }

      function updateDesktopSummary(family) {
        const checked = appForm.querySelectorAll('input[name="' + family + 'Models"]:checked');
        const ids = Array.from(checked, function(input) { return input.value; });
        const summary = document.getElementById(family + '-models-summary');
        summary.textContent = ids.length ? ids.join(', ') : 'Disabled';
      }

      function renderDesktopPickers(app) {
        desktopFamilies.forEach(function(family) {
          const route = state.adminSummary && state.adminSummary[family];
          const models = route && Array.isArray(route.models) ? route.models : [];
          const key = family + 'Models';
          const selected = new Set(app && Array.isArray(app[key]) ? app[key] : []);
          // Keep existing grants visible while a temporary provider outage hides a model.
          const ids = [...new Set([...models, ...selected])];
          const options = document.getElementById(family + '-models-options');
          options.innerHTML = ids.map(function(id) {
            return '<label class="model-picker-option"><div>' +
              '<input type="checkbox" name="' + key + '" value="' + escapeHtml(id) + '"' +
              (selected.has(id) ? ' checked' : '') + ' />' +
              '<span class="model-picker-title">' + escapeHtml(id) + '</span></div>' +
              (models.includes(id) ? '' : '<div class="footer-note">Previously granted · unavailable</div>') + '</label>';
          }).join('') || '<div class="footer-note">No models configured.</div>';
          document.getElementById(family + '-models-select-all').disabled = !models.length;
          document.getElementById(family + '-models-clear').disabled = !ids.length;
          updateDesktopSummary(family);
        });
      }

      function resetAppForm(statusMessage) {
        state.appFormRevision += 1;
        state.appFormDirty = false;
        appForm.reset();
        appForm.elements.id.value = '';
        setAllowedModelSelection([], 'custom');
        renderDesktopPickers(null);
        desktopFamilies.forEach(function(family) {
          document.getElementById(family + '-models-picker').open = false;
        });
        if (allowedModelsPicker) {
          allowedModelsPicker.open = false;
        }
        Array.from(appForm.querySelectorAll('.compact-textarea')).forEach(function(textarea) {
          autosizeTextarea(textarea);
        });
        if (appSubmit) appSubmit.textContent = 'Save app';
        appStatus.textContent = statusMessage || '';
      }

      function populateAppForm(app) {
        state.appFormRevision += 1;
        appForm.elements.id.value = app.id;
        appForm.elements.name.value = app.name;
        appForm.elements.codexEnabled.checked = app.codexEnabled === true;
        appForm.elements.codexReasoningEffort.value = app.codexReasoningEffort || 'high';
        appForm.elements.codexFallbackEnabled.checked = app.codexFallbackEnabled !== false;
        appForm.elements.codexAccountId.value = app.codexAccountId || '';
        appForm.elements.codexAccountFallbackEnabled.value = typeof app.codexAccountFallbackEnabled === 'boolean' ? String(app.codexAccountFallbackEnabled) : '';
        appForm.elements.allowedOrigins.value = app.allowedOrigins.join(', ');
        appForm.elements.sessionNamespace.value = app.sessionNamespace;
        appForm.elements.rateLimitPerMinute.value = app.rateLimitPerMinute;
        appForm.elements.maxConcurrency.value = app.maxConcurrency;
        setAllowedModelSelection(app.allowedModels, app.modelAccess);
        renderDesktopPickers(app);
        Array.from(appForm.querySelectorAll('.compact-textarea')).forEach(function(textarea) {
          autosizeTextarea(textarea);
        });
        appStatus.textContent = 'Editing ' + app.name + '.';
        if (appSubmit) appSubmit.textContent = 'Update ' + app.name;
        // Fresh load from server state: not a user edit yet.
        state.appFormDirty = false;
      }

      function renderApps(apps) {
        appsTable.innerHTML = apps.map(function(app) {
          const badge = app.revokedAt ? '<span class="chip bad">revoked</span>' : '<span class="chip good">active</span>';
          const actions = app.revokedAt
            ? '<button type="button" class="primary" data-action="activate" data-id="' + escapeHtml(app.id) + '">Activate</button>' +
              '<button type="button" class="bad" data-action="remove" data-id="' + escapeHtml(app.id) + '">Remove app</button>'
            : '<button type="button" class="secondary" data-action="edit" data-id="' + escapeHtml(app.id) + '">Edit</button>' +
              '<button type="button" class="warn" data-action="rotate" data-id="' + escapeHtml(app.id) + '">Rotate</button>' +
              '<button type="button" class="bad" data-action="revoke" data-id="' + escapeHtml(app.id) + '">Revoke</button>';
          const modelSummary = app.modelAccess === 'all'
            ? 'All standard models'
            : app.allowedModels.length ? 'Standard · ' + app.allowedModels.join(', ') : 'Standard routes disabled';
          const desktopSummary = desktopFamilies.map(function(family) {
            const models = app[family + 'Models'];
            if (!models || !models.length) return '';
            return '<div class="footer-note"><strong>' + (family === 'vision' ? 'Vision' : 'Decision') +
              '</strong> · ' + escapeHtml(models.join(', ')) + '</div>';
          }).join('');
          return '<tr>' +
            '<td><strong>' + escapeHtml(app.name) + '</strong><div class="footer-note">' + badge + '</div></td>' +
            '<td>' + escapeHtml(app.allowedOrigins.join(', ') || 'none') + '<div class="footer-note">' + escapeHtml(modelSummary) + '</div>' + desktopSummary + '</td>' +
            '<td><div>rpm: ' + escapeHtml(String(app.rateLimitPerMinute)) + '</div><div>conc: ' + escapeHtml(String(app.maxConcurrency)) + '</div><div class="footer-note mono">' + escapeHtml(app.keyPreview) + '</div></td>' +
            '<td><div class="button-row">' + actions + '</div></td>' +
          '</tr>';
        }).join('');
      }

      function formatAttemptTarget(attempt) {
        if (attempt && attempt.keyId) return String(attempt.keyId);
        if (attempt && String(attempt.reason || '').startsWith('local_')) return 'local';
        if (attempt && attempt.provider) return String(attempt.provider);
        return 'no-key';
      }

      function describePolicyRemap(item) {
        const reason = (item && item.policyFallbackReason) || (item && item.fallbackReason) || '';
        if (reason === 'non_free_or_unsupported_model') return 'free-tier';
        if (reason === 'app_model_not_allowed') return 'app';
        return 'policy';
      }

      function describeAttemptReason(attempt) {
        const reason = String(attempt && attempt.reason || '');
        switch (reason) {
          case 'local_rpm_limit_zero':
            return 'quota zero';
          case 'local_tpm_limit_zero':
            return 'tpm zero';
          case 'local_rpd_limit_zero':
            return 'rpd zero';
          case 'local_rpm_unavailable':
            return 'rpm full';
          case 'local_tpm_unavailable':
            return 'tpm full';
          case 'local_rpd_unavailable':
            return 'rpd full';
          case 'local_cooldown_unavailable':
            return 'cooldown';
          case 'local_tpm_request_exceeds_model_limit':
            return 'prompt exceeds model TPM';
          case 'local_request_attempt_budget_exhausted':
            return 'request attempt budget';
          case 'local_request_deadline_reached':
            return 'request deadline';
          case 'local_nvidia_rpm_unavailable':
            return 'NVIDIA rpm full';
          case 'local_nvidia_concurrency_unavailable':
            return 'NVIDIA concurrency full';
          case 'local_nvidia_budget_unavailable':
            return 'NVIDIA local budget';
          case 'gemini_api_auth_failed':
            return 'auth';
          case 'gemini_api_model_not_found':
            return 'model missing';
          case 'gemini_api_rate_limited':
            return 'rate limit';
          case 'gemini_api_high_demand':
            return 'busy';
          case 'gemini_api_upstream_error':
            return 'upstream';
          case 'gemini_api_timeout':
            return 'timeout';
          case 'gemini_api_quota_unavailable':
            return 'no quota';
          case 'gemini_api_no_key_for_model':
            return 'no key';
          default:
            return reason ? reason.replace(/_/g, ' ') : 'attempt failed';
        }
      }

      function buildRoutingSummary(item) {
        const requested = item.requestedModel || item.model || 'n/a';
        const startModel = item.model || requested;
        const finalModel = item.backendModel || startModel;
        const attempts = Array.isArray(item.fallbackAttempts) ? item.fallbackAttempts : [];
        const steps = [];
        let step = 1;

        steps.push('<div class="footer-note">' + String(step++) + '. req ' + escapeHtml(requested) + '</div>');

        if (requested !== startModel) {
          steps.push(
            '<div class="footer-note warn-text">' +
            String(step++) + '. map ' + escapeHtml(requested) + ' -> ' + escapeHtml(startModel) +
            ' [' + escapeHtml(describePolicyRemap(item)) + ']</div>'
          );
        }

        attempts.forEach(function(attempt) {
          const parts = [formatAttemptTarget(attempt), describeAttemptReason(attempt)];
          if (attempt.statusCode) parts.push('[' + String(attempt.statusCode) + ']');
          if (attempt.availableAfter) parts.push('retry ' + formatTimestamp(attempt.availableAfter));
          steps.push(
            '<div class="footer-note">' +
            String(step++) + '. ' + escapeHtml(attempt.model || 'n/a') +
            ' · ' + escapeHtml(parts.filter(Boolean).join(' · ')) + '</div>'
          );
        });

        if (item.status === 'succeeded') {
          steps.push(
            '<div class="footer-note good-text">' +
            String(step++) + '. ok ' + escapeHtml(finalModel) +
            ' · ' + escapeHtml(String(item.codexAccountId || item.apiKeyId || 'unknown'))
            + (item.reasoningEffort ? ' · thinking ' + escapeHtml(item.reasoningEffort) : '')
            + (item.codexAccountFallbackFrom ? ' · quota fallback from ' + escapeHtml(item.codexAccountFallbackFrom) : '') + '</div>'
          );
        } else {
          const finalReason = item.fallbackReason || item.error || 'failed';
          steps.push(
            '<div class="footer-note warn-text">' +
            String(step++) + '. fail ' + escapeHtml(describeAttemptReason({ reason: finalReason })) + '</div>'
          );
        }

        return '<strong>' + escapeHtml(finalModel) + '</strong>' + steps.join('');
      }

      // Keep the app filter populated with non-revoked apps only.
      function fillInteractionAppFilter() {
        if (!interactionsAppFilter) return;
        const apps = Array.isArray(state.apps) ? state.apps.filter(function(app) { return !app.revokedAt; }) : [];
        const current = state.interactionAppFilter || '';
        const options = ['<option value="">All apps</option>'].concat(apps.map(function(app) {
          return '<option value="' + escapeHtml(String(app.id)) + '">' + escapeHtml(String(app.name || app.id)) + '</option>';
        }));
        interactionsAppFilter.innerHTML = options.join('');
        // Drop the filter if its app was revoked/removed.
        if (current && !apps.some(function(app) { return app.id === current; })) {
          state.interactionAppFilter = '';
        }
        interactionsAppFilter.value = state.interactionAppFilter || '';
      }

      async function refreshInteractions() {
        const requestId = ++state.interactionRequest;
        const appId = state.interactionAppFilter;
        const family = state.interactionFamilyFilter;
        if (!appId && family === 'all') {
          state.interactionQuery = '';
          renderInteractions(state.adminStats);
          return;
        }
        // Filter on the server before taking the latest N rows. Live traffic can crowd out other routes.
        const filter = new URLSearchParams({ family: family });
        if (appId) filter.set('appId', appId);
        const query = filter.toString();
        if (query !== state.interactionQuery) {
          state.interactionQuery = query;
          interactionsTable.innerHTML = '<tr><td colspan="7" class="muted">Loading interactions…</td></tr>';
        }
        try {
          const result = await request('/admin/interactions?' + query);
          if (state.interactionRequest === requestId) renderInteractions(result);
        } catch {
          if (state.interactionRequest !== requestId) return;
          interactionsTable.innerHTML = '<tr><td colspan="7" class="muted">Could not load matching interactions. Refresh to retry.</td></tr>';
        }
      }

      function renderInteractions(summary) {
        let recent = Array.isArray(summary && summary.recent) ? summary.recent : [];
        if (state.interactionAppFilter) {
          recent = recent.filter(function(item) { return item.appId === state.interactionAppFilter; });
        }
        recent = recent.slice(0, Math.max(1, Number(state.interactionLimit) || 10));
        interactionsTable.innerHTML = recent.map(function(item) {
          const usage = item.usage
            ? (item.usage.prompt_tokens + ' / ' + item.usage.completion_tokens + ' / ' + item.usage.total_tokens)
            : 'n/a';
          const feedback = item.feedback ? '<span class="chip ' + item.feedback + '">' + item.feedback + '</span>' : '<span class="chip warn">unrated</span>';
          return '<tr>' +
            '<td>' + escapeHtml(new Date(item.createdAt).toLocaleString()) + '<div class="footer-note">' + escapeHtml(item.route) + '</div></td>' +
            '<td><strong>' + escapeHtml(item.appName) + '</strong></td>' +
            '<td>' + buildRoutingSummary(item) + '</td>' +
            '<td>' + escapeHtml(item.promptExcerpt || '(empty)') + '</td>' +
            '<td>' + escapeHtml(item.responseExcerpt || item.error || '(empty)') + '</td>' +
            '<td>' + escapeHtml(usage) + '<div class="footer-note">' + escapeHtml(String(item.latencyMs || 0)) + ' ms</div></td>' +
            '<td>' + feedback +
              '<div class="button-row" style="margin-top:8px">' +
                '<button type="button" data-feedback="good" data-id="' + escapeHtml(item.id) + '">Good</button>' +
                '<button type="button" class="bad" data-feedback="bad" data-id="' + escapeHtml(item.id) + '">Bad</button>' +
                '<button type="button" class="secondary" data-feedback="clear" data-id="' + escapeHtml(item.id) + '">Clear</button>' +
              '</div>' +
              (item.feedbackNotes ? '<div class="footer-note">' + escapeHtml(item.feedbackNotes) + '</div>' : '') +
            '</td>' +
          '</tr>';
        }).join('') || '<tr><td colspan="7" class="muted">No matching interactions.</td></tr>';
      }

      async function loadPublicSummary() {
        if (state.publicRefreshInFlight) return;
        state.publicRefreshInFlight = true;
        try {
          const data = await request('/dashboard/summary');
          state.publicSummary = data;
          renderPublicPills(data);
          renderPublicStats(data);
          updateEcgTelemetry(data);
          renderPublicRpd(data);
          renderPublicSpeech(data);
          renderDesktopQuotas(data);
          await loadCodexQuota();
          renderNvidiaModels(data);
          renderOllamaLocalRpd(data);
          renderAgnes(data);
          if (!state.authenticated) {
            renderProviderState(data);
          }
          renderHourlyChart(data);
          renderRouteChart(data);
        } finally {
          state.publicRefreshInFlight = false;
        }
      }

      async function loadAdminSummary() {
        if (state.adminRefreshInFlight) return;
        state.adminRefreshInFlight = true;
        const editingAppId = String(appForm.elements.id.value || '').trim();
        const appFormRevision = state.appFormRevision;
        const selectedModels = getAllowedModelSelection();
        const selectedModelAccess = getModelAccess();
        const selectedPromptModel = promptModel.value;
        try {
          const data = await request('/admin/summary');
          state.adminSummary = data;
          await loadCodexAccount();
          const currentEditingAppId = String(appForm.elements.id.value || '').trim();
          const appFormSnapshotCurrent =
            state.appFormRevision === appFormRevision && currentEditingAppId === editingAppId;
          state.apps = data.apps;
          renderSpeech(data);
          state.adminStats = data.stats || null;
          state.modelCatalog = Array.isArray(data.modelCatalog) ? data.modelCatalog : [];
          state.compatibility = data.compatibility || null;
          state.freeTierPolicy = data.freeTierPolicy || null;
          syncProjectQuotaState((data.provider && data.provider.quota) || null);
          // Never clobber the app form while the operator is editing it: a background
          // refresh must not wipe in-progress model checkboxes or reset the form fields.
          if (appFormSnapshotCurrent && !state.appFormDirty && !state.appSaveInFlight) {
            renderAllowedModelsPicker(state.modelCatalog, selectedModels, selectedModelAccess);
            if (!editingAppId) renderDesktopPickers(null);
          }
          fillAppOptions(data.apps);
          fillModelOptions(selectedPromptModel);
          renderRuntimePills(data);
          renderBackendDiagnostics(data);
          renderProviderState(data);
          renderStats(data.stats);
          loadAccounts();
          loadProxyConfig();
          loadModelsConfig();
          renderCompatibility(data.compatibility);
          renderApps(data.apps);
          fillInteractionAppFilter();
          void refreshInteractions();
          if (editingAppId && appFormSnapshotCurrent && !state.appFormDirty && !state.appSaveInFlight) {
            const editingApp = data.apps.find(function(app) { return app.id === editingAppId; });
            if (editingApp) {
              populateAppForm(editingApp);
            }
          }
          setAdminVisible(true);
          const freeTierAlerts = state.freeTierPolicy && Array.isArray(state.freeTierPolicy.alerts)
            ? state.freeTierPolicy.alerts
            : [];
          const criticalAlert = freeTierAlerts.find(function(alert) { return alert.level === 'critical'; }) || freeTierAlerts[0];
          const banner = adminBannerTitle ? adminBannerTitle.closest('.role-banner') : null;
          if (banner) banner.classList.toggle('is-critical', Boolean(criticalAlert));
          if (criticalAlert) {
            adminBannerTitle.textContent = criticalAlert.message;
            adminBannerCopy.textContent = (criticalAlert.modelIds || []).join(', ') || 'Free-tier model policy changed.';
          } else {
            adminBannerTitle.textContent = 'Operator console active';
            adminBannerCopy.textContent = state.username ? 'Signed in as ' + state.username + '.' : 'Signed in as admin.';
          }
        } finally {
          state.adminRefreshInFlight = false;
        }
      }

      async function loadProjectQuota(force) {
        if (!state.authenticated || state.projectQuotaRefreshInFlight) return;
        const updatedAt = Date.parse(String(state.projectQuota && state.projectQuota.updatedAt || ''));
        if (!force && Number.isFinite(updatedAt) && (Date.now() - updatedAt) < PROJECT_QUOTA_REFRESH_MS) {
          return;
        }
        state.projectQuotaRefreshInFlight = true;
        try {
          const data = await request('/admin/provider/gemini-api/refresh-quota', {
            method: 'POST',
            body: JSON.stringify({}),
          });
          syncProjectQuotaState(data);
          if (state.adminSummary) {
            renderProviderState(state.adminSummary);
          }
        } finally {
          state.projectQuotaRefreshInFlight = false;
        }
      }

      async function refreshSession() {
        const me = await request('/auth/me');
        state.authenticated = me.authenticated === true;
        state.csrfToken = me.csrfToken || '';
        state.username = me.username || '';
        if (state.authenticated) {
          authSummary.textContent = state.username ? 'Admin session active for ' + state.username + '.' : 'Admin session active.';
          authStatus.textContent = '';
          await loadAdminSummary();
          await loadProjectQuota(false);
        } else {
          state.adminSummary = null;
          state.projectQuota = null;
          setAdminVisible(false);
          authSummary.textContent = 'Guest view is active. Sign in to manage apps, keys, routes and diagnostics.';
          authStatus.textContent = '';
        }
      }

      loginForm.addEventListener('submit', async function(event) {
        event.preventDefault();
        authStatus.textContent = 'Opening admin session…';
        const form = new FormData(loginForm);
        try {
          await request('/auth/login', {
            method: 'POST',
            body: JSON.stringify({
              username: form.get('username'),
              password: form.get('password'),
            }),
          });
          loginForm.reset();
          await refreshSession();
        } catch (error) {
          authStatus.textContent = error.message;
        }
      });

      refreshButton.addEventListener('click', async function() {
        try {
          await loadPublicSummary();
          await refreshSession();
        } catch (error) {
          authStatus.textContent = error.message;
        }
      });

      menuRefreshButton.addEventListener('click', async function() {
        // Spin for at least half a second, then settle back to the icon.
        menuRefreshButton.classList.add('is-loading');
        const minSpin = new Promise(function(resolve) { setTimeout(resolve, 500); });
        try {
          await Promise.all([loadPublicSummary().then(refreshSession), minSpin]);
        } catch (error) {
          authStatus.textContent = error.message;
        } finally {
          menuRefreshButton.classList.remove('is-loading');
        }
      });

      async function logoutAdminSession() {
        try {
          await request('/auth/logout', { method: 'POST', body: JSON.stringify({}) });
        } finally {
          state.authenticated = false;
          state.interactionRequest += 1;
          interactionsTable.textContent = '';
          closeAppKeyModal();
          state.username = '';
          state.adminSummary = null;
          state.projectQuota = null;
          setAdminVisible(false);
          authSummary.textContent = 'Guest view is active. Sign in to manage apps, keys, routes and diagnostics.';
          authStatus.textContent = '';
        }
      }

      logoutButton.addEventListener('click', logoutAdminSession);

      const backupExportButton = document.getElementById('backup-export-button');
      const backupImportButton = document.getElementById('backup-import-button');
      const backupImportFile = document.getElementById('backup-import-file');
      const backupStatus = document.getElementById('backup-status');
      const backupInventory = document.getElementById('backup-inventory');
      let backupInventoryLoaded = false;

      function setBackupStatus(message) {
        if (backupStatus) backupStatus.textContent = message;
      }

      function formatBytes(bytes) {
        if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
        if (bytes >= 1048576) return (Math.round(bytes / 104857.6) / 10) + ' MB';
        if (bytes >= 1024) return Math.round(bytes / 1024) + ' KB';
        return bytes + ' B';
      }

      async function loadBackupInventory() {
        if (!backupInventory) return;
        try {
          const data = await request('/v1/admin/backup/summary');
          backupInventory.textContent = [
            '[snapshot contents]',
            'gemini_accounts   ' + String(data.geminiAccounts) + ' (' + String(data.geminiAccountsEnabled) + ' enabled, ' + String(data.quotaGroups) + ' quota groups)',
            'api_apps          ' + String(data.apps),
            'surfaces          ' + (Array.isArray(data.surfaces) ? data.surfaces.join(', ') : ''),
            'gemini_models     ' + String(data.geminiTextModels) + ' text',
            'nvidia_models     ' + String(data.nvidiaModels) + ' enabled',
            'env_vars          ' + String(data.envVars) + (data.envPresent ? '' : ' (.env missing!)'),
            'data_files        ' + String(data.dataFiles) + ' (' + formatBytes(data.totalBytes) + ')',
          ].join('\\n');
          backupInventoryLoaded = true;
        } catch (error) {
          backupInventory.textContent = 'Inventory unavailable: ' + error.message;
        }
      }

      const backupToggle = document.querySelector('[data-section-toggle="backup-section-body"]');
      if (backupToggle) {
        backupToggle.addEventListener('click', function() {
          if (backupToggle.getAttribute('aria-expanded') === 'true' && !backupInventoryLoaded) {
            loadBackupInventory();
          }
        });
      }

      if (backupExportButton) {
        backupExportButton.addEventListener('click', async function() {
          setBackupStatus('Building snapshot…');
          try {
            const response = await fetch('/v1/admin/backup/export', { credentials: 'include' });
            if (!response.ok) throw new Error('Export failed (HTTP ' + response.status + '). Are you logged in as admin?');
            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = 'gemrouter.cfg';
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            URL.revokeObjectURL(url);
            setBackupStatus('Snapshot downloaded. It contains every secret: store it safely.');
          } catch (error) {
            setBackupStatus(error.message);
          }
        });
      }

      if (backupImportButton && backupImportFile) {
        backupImportButton.addEventListener('click', function() {
          backupImportFile.value = '';
          backupImportFile.click();
        });
        backupImportFile.addEventListener('change', async function() {
          const file = backupImportFile.files && backupImportFile.files[0];
          if (!file) return;
          let payload;
          try {
            payload = JSON.parse(await file.text());
          } catch (error) {
            setBackupStatus('Invalid backup file: not JSON.');
            return;
          }
          if (!payload || payload.format !== 'gemrouter-backup') {
            setBackupStatus('Invalid backup file: missing gemrouter-backup marker.');
            return;
          }
          const stamp = payload.createdAt || 'unknown date';
          if (!window.confirm('Import snapshot from ' + stamp + '?\\n\\nThis OVERWRITES the current .env and all data files, then restarts GemRouter. A safety copy of the current state is kept in backups/.')) {
            setBackupStatus('Import cancelled.');
            return;
          }
          setBackupStatus('Importing snapshot…');
          try {
            const result = await request('/v1/admin/backup/import', {
              method: 'POST',
              body: JSON.stringify(payload),
            });
            setBackupStatus('Restored ' + String(result.restoredFiles) + ' files (env: ' + String(result.envRestored) + '). Router is restarting — the page reloads automatically.');
            // Wait for the service to come back, then reload with the imported state.
            const startedAt = Date.now();
            const poll = setInterval(async function() {
              try {
                const health = await fetch('/health', { cache: 'no-store' });
                if (health.ok) {
                  clearInterval(poll);
                  window.location.reload();
                }
              } catch (error) {
                // still restarting
              }
              if (Date.now() - startedAt > 120000) clearInterval(poll);
            }, 3000);
          } catch (error) {
            setBackupStatus('Import failed: ' + error.message);
          }
        });
      }
      menuLogoutButton.addEventListener('click', logoutAdminSession);

      async function saveCompatibilitySurface() {
        compatibilityStatus.textContent = 'Updating primary surface…';
        try {
          await request('/admin/compatibility', {
            method: 'POST',
            body: JSON.stringify({
              defaultSurface: compatibilityForm.elements.defaultSurface.value,
            }),
          });
          compatibilityStatus.textContent = 'Primary surface updated.';
          await loadPublicSummary();
          await loadAdminSummary();
        } catch (error) {
          compatibilityStatus.textContent = error.message;
        }
      }

      compatibilityForm.addEventListener('submit', async function(event) {
        event.preventDefault();
        await saveCompatibilitySurface();
      });
      compatibilityForm.elements.defaultSurface.addEventListener('change', function() {
        void saveCompatibilitySurface();
      });

      promptForm.addEventListener('submit', async function(event) {
        event.preventDefault();
        if (promptModel.disabled || !promptModel.value) {
          promptStatus.textContent = 'Choose an app with a standard chat or image model to run this test.';
          return;
        }
        promptStatus.textContent = 'Sending prompt through the active router backend…';
        promptResponse.innerHTML = '<div class="muted">Waiting for model response…</div>';
        promptImageOutput.innerHTML = '<div class="muted">No generated image yet.</div>';
        const form = new FormData(promptForm);
        try {
          const response = await request('/admin/test-chat', {
            method: 'POST',
            body: JSON.stringify({
              appId: form.get('appId'),
              model: form.get('model'),
              prompt: form.get('prompt'),
              systemPrompt: form.get('systemPrompt'),
              sessionHint: form.get('sessionHint'),
            }),
          });
          promptStatus.textContent = 'Completed in ' + response.latencyMs + ' ms.';
          promptResponse.innerHTML = renderMarkdown(response.text || '');
          renderPromptImages(response.images || []);
          await loadPublicSummary();
          await loadAdminSummary();
        } catch (error) {
          promptStatus.textContent = error.message;
          promptResponse.innerHTML = '<div class="muted">' + escapeHtml(error.message) + '</div>';
          promptImageOutput.innerHTML = '<div class="muted">No generated image yet.</div>';
        }
      });
      promptImageOutput.addEventListener('click', function(event) {
        const target = event.target;
        if (!target || typeof target.closest !== 'function') return;
        if (target.closest('.image-download-link')) return;
        const image = target.closest('.prompt-preview-image');
        if (!image) return;
        toggleImageLightbox(image.getAttribute('data-image-src') || image.getAttribute('src') || '', image.getAttribute('alt') || 'Expanded generated image');
      });
      if (imageLightbox) {
        imageLightbox.addEventListener('click', function() {
          closeImageLightbox();
        });
      }
      if (appKeyModal) {
        appKeyModal.addEventListener('click', function() {
          closeAppKeyModal();
        });
      }
      if (appKeyModalCard) {
        appKeyModalCard.addEventListener('click', function(event) {
          event.stopPropagation();
        });
      }
      if (appKeyModalCopyButton) {
        appKeyModalCopyButton.addEventListener('click', function() {
          void copyAppKeyFromModal();
        });
      }
      if (appKeyModalCloseButton) {
        appKeyModalCloseButton.addEventListener('click', function() {
          closeAppKeyModal();
        });
      }
      document.addEventListener('keydown', function(event) {
        if (event.key === 'Escape') {
          closeImageLightbox();
          closeAppKeyModal();
        }
      });

      appForm.addEventListener('submit', async function(event) {
        event.preventDefault();
        if (state.appSaveInFlight) return;
        const form = new FormData(appForm);
        const id = String(form.get('id') || '').trim();
        const intendedName = String(form.get('name') || '').trim() || 'app';
        appStatus.textContent = id ? 'Updating app…' : 'Creating app…';
        const payload = {
          name: form.get('name'),
          allowedOrigins: String(form.get('allowedOrigins') || '').split(',').map(function(item) { return item.trim(); }).filter(Boolean),
          modelAccess: getModelAccess(),
          codexEnabled: form.get('codexEnabled') === 'on',
          codexReasoningEffort: form.get('codexReasoningEffort'),
          codexFallbackEnabled: form.get('codexFallbackEnabled') === 'on',
          codexAccountId: form.get('codexAccountId') || null,
          codexAccountFallbackEnabled: form.get('codexAccountFallbackEnabled') === '' ? null : form.get('codexAccountFallbackEnabled') === 'true',
          allowedModels: getAllowedModelSelection(),
          visionModels: form.getAll('visionModels'),
          decisionModels: form.getAll('decisionModels'),
          sessionNamespace: form.get('sessionNamespace'),
          rateLimitPerMinute: Number(form.get('rateLimitPerMinute') || 0),
          maxConcurrency: Number(form.get('maxConcurrency') || 0),
        };
        const customKey = String(form.get('apiKey') || '').trim();
        if (!id && customKey) payload.apiKey = customKey;
        state.appSaveInFlight = true;
        if (appSubmit) appSubmit.disabled = true;
        try {
          const response = await request(id ? '/admin/apps/' + encodeURIComponent(id) : '/admin/apps', {
            method: id ? 'PUT' : 'POST',
            body: JSON.stringify(payload),
          });
          if (id) {
            if (!response.app || response.app.id !== id) {
              throw new Error('Update confirmation targeted a different app. No local state was changed.');
            }
            if (response.app.modelAccess !== payload.modelAccess) {
              throw new Error('The server did not persist the requested model access policy.');
            }
            for (const family of desktopFamilies) {
              const key = family + 'Models';
              const persisted = response.app[key] || [];
              if (JSON.stringify(persisted.slice().sort()) !== JSON.stringify(payload[key].slice().sort())) {
                throw new Error('The server did not persist the ' + family + ' model selection.');
              }
            }
            if (payload.modelAccess === 'custom') {
              const requestedModels = payload.allowedModels.slice().sort();
              const persistedModels = (Array.isArray(response.app.allowedModels) ? response.app.allowedModels : []).slice().sort();
              if (JSON.stringify(requestedModels) !== JSON.stringify(persistedModels)) {
                throw new Error('The server did not persist the complete custom model selection.');
              }
            }
            state.apps = state.apps.map(function(app) { return app.id === id ? response.app : app; });
            renderApps(state.apps);
            resetAppForm(
              response.app.name + ' updated. ' +
              (response.app.modelAccess === 'all'
                ? 'All standard models'
                : String(response.app.allowedModels.length) + ' standard models') +
              ' · Vision ' + payload.visionModels.length + ' · Decision ' + payload.decisionModels.length,
            );
          } else {
            if (!response.app || !response.app.id) {
              throw new Error('The server did not confirm the created app.');
            }
            openAppKeyModal('New API key for ' + String((response.app && response.app.name) || payload.name || 'app'), response.apiKey, response.app);
            state.apps = state.apps.concat([response.app]);
            renderApps(state.apps);
            resetAppForm(intendedName + ' created. The new key is shown in the popup.');
          }
          await loadAdminSummary();
        } catch (error) {
          appStatus.textContent = error.message;
        } finally {
          state.appSaveInFlight = false;
          if (appSubmit) appSubmit.disabled = false;
        }
      });

      appReset.addEventListener('click', function() {
        resetAppForm();
      });
      promptApp.addEventListener('change', function() {
        fillModelOptions();
      });
      if (interactionsLimitSelect) {
        interactionsLimitSelect.value = String(state.interactionLimit);
        interactionsLimitSelect.addEventListener('change', function() {
          const nextValue = Number(interactionsLimitSelect.value || 10);
          state.interactionLimit = Number.isFinite(nextValue) && nextValue > 0 ? nextValue : 10;
          void refreshInteractions();
        });
      }
      if (interactionsAppFilter) {
        interactionsAppFilter.addEventListener('change', function() {
          state.interactionAppFilter = interactionsAppFilter.value || '';
          void refreshInteractions();
        });
      }
      interactionsFamilyFilter.addEventListener('change', function() {
        state.interactionFamilyFilter = interactionsFamilyFilter.value;
        void refreshInteractions();
      });
      desktopFamilies.forEach(function(family) {
        const options = document.getElementById(family + '-models-options');
        options.addEventListener('change', function() {
          markAppFormDirty();
          updateDesktopSummary(family);
        });
        ['select-all', 'clear'].forEach(function(action) {
          document.getElementById(family + '-models-' + action).addEventListener('click', function() {
            options.querySelectorAll('input').forEach(function(input) {
              input.checked = action === 'select-all';
            });
            markAppFormDirty();
            updateDesktopSummary(family);
          });
        });
      });
      allowedModelsOptions.addEventListener('change', function() {
        markAppFormDirty();
        updateAllowedModelsSummary();
      });
      if (allowedModelsAll) {
        allowedModelsAll.addEventListener('change', function() {
          if (allowedModelsAll.checked) {
            Array.from(allowedModelsOptions.querySelectorAll('input[name="allowedModels"][data-compatible="true"]'))
              .forEach(function(input) { input.checked = true; });
          }
          markAppFormDirty();
          syncAllowedModelControls();
          updateAllowedModelsSummary();
        });
      }
      if (allowedModelsSelectAll) {
        allowedModelsSelectAll.addEventListener('click', function() {
          Array.from(allowedModelsOptions.querySelectorAll('input[name="allowedModels"][data-compatible="true"]'))
            .forEach(function(input) { input.checked = true; });
          markAppFormDirty();
          updateAllowedModelsSummary();
        });
      }
      if (allowedModelsClear) {
        allowedModelsClear.addEventListener('click', function() {
          Array.from(allowedModelsOptions.querySelectorAll('input[name="allowedModels"]'))
            .forEach(function(input) { input.checked = false; });
          markAppFormDirty();
          updateAllowedModelsSummary();
        });
      }
      // Any manual edit to the app form marks it dirty so background refreshes leave it alone.
      appForm.addEventListener('input', function(event) {
        const target = event.target;
        if (target && ['allowedModels', 'modelAccessAll', 'visionModels', 'decisionModels'].includes(target.name)) return;
        markAppFormDirty();
      });

      appsTable.addEventListener('click', async function(event) {
        const target = event.target.closest('button');
        if (!target) return;
        const id = target.dataset.id;
        const action = target.dataset.action;
        const app = state.apps.find(function(entry) { return entry.id === id; });
        if (!app) return;
        try {
          if (action === 'edit') {
            populateAppForm(app);
            return;
          }
          if (action === 'rotate') {
            const response = await request('/admin/apps/' + encodeURIComponent(id) + '/rotate', {
              method: 'POST',
              body: JSON.stringify({}),
            });
            appStatus.textContent = 'Key rotated. The new key is shown in the popup.';
            openAppKeyModal('Rotated API key for ' + String((response.app && response.app.name) || app.name || 'app'), response.apiKey, response.app || app);
          }
          if (action === 'activate') {
            if (!window.confirm('Activate ' + app.name + '? A new API key will be generated and the revoked key will remain invalid.')) return;
            const response = await request('/admin/apps/' + encodeURIComponent(id) + '/activate', {
              method: 'POST',
              body: JSON.stringify({}),
            });
            appStatus.textContent = 'App activated with a new key. Save it now: it will not be shown again.';
            openAppKeyModal('New API key for reactivated ' + String((response.app && response.app.name) || app.name || 'app'), response.apiKey, response.app || app);
          }
          if (action === 'revoke') {
            await request('/admin/apps/' + encodeURIComponent(id) + '/revoke', {
              method: 'POST',
              body: JSON.stringify({}),
            });
            appStatus.textContent = 'App revoked.';
          }
          if (action === 'remove') {
            if (!window.confirm('Remove revoked app ' + app.name + ' permanently? This cannot be undone.')) return;
            await request('/admin/apps/' + encodeURIComponent(id), { method: 'DELETE' });
            if (String(appForm.elements.id.value || '') === id) resetAppForm('App removed.');
            else appStatus.textContent = 'App removed.';
          }
          await loadAdminSummary();
        } catch (error) {
          appStatus.textContent = error.message;
        }
      });

      interactionsTable.addEventListener('click', async function(event) {
        const target = event.target.closest('button');
        if (!target) return;
        const id = target.dataset.id;
        const feedback = target.dataset.feedback;
        if (!id || !feedback) return;
        try {
          if (feedback === 'clear') {
            await request('/admin/interactions/' + encodeURIComponent(id) + '/feedback', { method: 'DELETE' });
          } else {
            const notes = window.prompt('Optional note for this rating:', '') || '';
            await request('/admin/interactions/' + encodeURIComponent(id) + '/feedback', {
              method: 'POST',
              body: JSON.stringify({ feedback: feedback, notes: notes }),
            });
          }
          await loadAdminSummary();
        } catch (error) {
          authStatus.textContent = error.message;
        }
      });

      const ecgEngine = {
        bpm: 60,
        targetBpm: 60,
        ampScale: 0.84,
        targetAmpScale: 0.84,
        stress: 0.08,
        targetStress: 0.08,
        burstLevel: 0,
        errorFlash: 0,
        statusTag: 'IDLE',
        statusTone: '',
        ectopicQueue: 0,
        prevRequests: null,
        prevFailed: null,
        lastPollAt: Date.now(),
        sweepX: 0,
        width: 0,
        height: 0,
        dpr: 1,
        vals: null,
        flags: null,
        inBeat: false,
        beatElapsed: 0,
        beatKind: 'sinus',
        beatAmp: 0.84,
        beatDuration: 0.44,
        beatRTriggered: false,
        waitElapsed: 0.25,
        nextInterval: 1.0,
        clockSec: 0,
        lastFrameAt: 0,
        lastLabelAt: 0,
        pillPulseTimer: null,
      };

      function ecgGaussian(t, mu, sigma) {
        const z = (t - mu) / sigma;
        return Math.exp(-0.5 * z * z);
      }

      function computeEcgSample(engine, dtStep) {
        engine.clockSec += dtStep;
        engine.waitElapsed += dtStep;
        const effectiveBpm = Math.max(52, Math.min(165, engine.bpm));
        const baseRr = 60 / effectiveBpm;
        if (!engine.inBeat && engine.waitElapsed >= engine.nextInterval) {
          engine.inBeat = true;
          engine.beatElapsed = 0;
          engine.waitElapsed = 0;
          engine.beatRTriggered = false;
          if (engine.ectopicQueue > 0) {
            engine.ectopicQueue -= 1;
            engine.beatKind = 'ectopic';
            engine.beatAmp = Math.min(1.12, engine.ampScale * 1.14);
            engine.beatDuration = 0.46;
          } else {
            engine.beatKind = 'sinus';
            const microVar = 1 + (Math.random() - 0.5) * 0.06;
            engine.beatAmp = Math.max(0.72, Math.min(1.12, engine.ampScale * microVar));
            engine.beatDuration = Math.min(0.43, baseRr * 0.82);
          }
          const hrv = 1 + Math.sin(engine.clockSec * 1.25) * 0.025 + (Math.random() - 0.5) * 0.03;
          const rrScale = engine.ectopicQueue > 0 ? 0.68 : hrv;
          engine.nextInterval = Math.max(0.38, baseRr * rrScale);
        }

        let norm = 0;
        let sampleFlag = 1;
        if (engine.inBeat) {
          const e = engine.beatElapsed;
          const compScale = engine.beatDuration / 0.44;
          const t = e / Math.max(0.62, Math.min(1.0, compScale));
          if (engine.beatKind === 'ectopic') {
            sampleFlag = 2;
            norm =
              -0.24 * ecgGaussian(t, 0.135, 0.016) +
              1.05 * engine.beatAmp * ecgGaussian(t, 0.172, 0.014) -
              0.48 * engine.beatAmp * ecgGaussian(t, 0.215, 0.018) -
              0.22 * ecgGaussian(t, 0.340, 0.042);
            if (!engine.beatRTriggered && t >= 0.172) {
              engine.beatRTriggered = true;
              triggerBpmPillPulse();
            }
          } else {
            const stShift = engine.stress > 0.45 ? 0.028 * (engine.stress - 0.45) : 0;
            const tSigma = t < 0.325 ? 0.036 : 0.025;
            const tAmp = 0.22 * (1 - 0.16 * engine.stress);
            norm =
              0.105 * ecgGaussian(t, 0.068, 0.019) -
              0.115 * ecgGaussian(t, 0.146, 0.008) +
              1.00 * engine.beatAmp * ecgGaussian(t, 0.168, 0.0078) -
              0.33 * engine.beatAmp * ecgGaussian(t, 0.193, 0.0092) +
              stShift * ecgGaussian(t, 0.255, 0.032) +
              tAmp * ecgGaussian(t, 0.325, tSigma);
            if (!engine.beatRTriggered && t >= 0.168) {
              engine.beatRTriggered = true;
              triggerBpmPillPulse();
            }
          }
          engine.beatElapsed += dtStep;
          if (engine.beatElapsed >= engine.beatDuration) {
            engine.inBeat = false;
          }
        }

        const respWander = Math.sin(engine.clockSec * 0.9) * (0.014 + engine.stress * 0.016);
        const emgJitter = (Math.random() - 0.5) * (0.006 + engine.stress * 0.030);
        return { norm: norm + respWander + emgJitter, flag: sampleFlag };
      }

      function triggerBpmPillPulse() {
        if (!ecgBpmPill) return;
        ecgBpmPill.classList.add('pulse-hit');
        if (ecgEngine.pillPulseTimer !== null) {
          window.clearTimeout(ecgEngine.pillPulseTimer);
        }
        ecgEngine.pillPulseTimer = window.setTimeout(function() {
          ecgBpmPill.classList.remove('pulse-hit');
          ecgEngine.pillPulseTimer = null;
        }, 145);
      }

      function renderBpmReadout() {
        if (!ecgBpmPill) return;
        const shownBpm = Math.round(ecgEngine.bpm);
        const nextText = shownBpm + ' BPM · ' + ecgEngine.statusTag;
        if (ecgBpmPill.textContent !== nextText) {
          ecgBpmPill.textContent = nextText;
        }
        ecgBpmPill.classList.toggle('warn', ecgEngine.statusTone === 'warn');
        ecgBpmPill.classList.toggle('bad', ecgEngine.statusTone === 'bad');
      }

      function updateEcgTelemetry(summary) {
        const stats = (summary && summary.stats) || {};
        const charts = (summary && summary.charts) || {};
        const hourly = Array.isArray(charts.hourly) ? charts.hourly : [];
        const totalReq = typeof stats.requests === 'number' ? stats.requests : 0;
        const totalFailed = typeof stats.failed === 'number' ? stats.failed : 0;
        const avgLatency = typeof stats.avgLatencyMs === 'number' ? stats.avgLatencyMs : 0;
        const successRate = typeof stats.successRatePct === 'number' ? stats.successRatePct : 100;

        const now = Date.now();
        const pollSec = Math.max(1.2, (now - ecgEngine.lastPollAt) / 1000);
        const deltaReq = ecgEngine.prevRequests !== null ? Math.max(0, totalReq - ecgEngine.prevRequests) : 0;
        const deltaFailed = ecgEngine.prevFailed !== null ? Math.max(0, totalFailed - ecgEngine.prevFailed) : 0;
        ecgEngine.prevRequests = totalReq;
        ecgEngine.prevFailed = totalFailed;
        ecgEngine.lastPollAt = now;

        const curHourReq = hourly.length ? (Number(hourly[hourly.length - 1].requests) || 0) : 0;
        const prevHourReq = hourly.length > 1 ? (Number(hourly[hourly.length - 2].requests) || 0) : 0;
        const curHourFail = hourly.length ? (Number(hourly[hourly.length - 1].failed) || 0) : 0;
        const recentRate = curHourReq * 0.78 + prevHourReq * 0.22;

        if (deltaReq > 0) {
          const instantRpm = Math.min(90, (deltaReq * 60) / pollSec);
          ecgEngine.burstLevel = Math.min(1, Math.max(ecgEngine.burstLevel, instantRpm / 22));
          if (!ecgEngine.inBeat && ecgEngine.nextInterval - ecgEngine.waitElapsed > 0.22) {
            ecgEngine.waitElapsed = Math.max(ecgEngine.waitElapsed, ecgEngine.nextInterval - 0.14);
          }
        }
        if (deltaFailed > 0) {
          ecgEngine.ectopicQueue = Math.min(3, ecgEngine.ectopicQueue + deltaFailed);
          ecgEngine.errorFlash = 1;
        }

        const baseLoadBpm = 58 + Math.min(34, Math.log1p(recentRate) * 6.8);
        const latencyBpm = Math.min(15, Math.max(0, (avgLatency - 1400) / 950));
        const burstBpm = ecgEngine.burstLevel * 38;
        ecgEngine.targetBpm = Math.max(56, Math.min(154, baseLoadBpm + latencyBpm + burstBpm));

        const loadNorm = Math.min(1, recentRate / 120 + ecgEngine.burstLevel * 0.65);
        ecgEngine.targetAmpScale = 0.78 + Math.min(0.28, loadNorm * 0.24);
        const failRatio = totalReq > 0 ? totalFailed / totalReq : 0;
        const latencyStress = Math.min(1, Math.max(0, (avgLatency - 1800) / 14000));
        ecgEngine.targetStress = Math.max(0.05, Math.min(1, latencyStress * 0.55 + failRatio * 3.2 + ecgEngine.burstLevel * 0.35 + (curHourFail > 0 ? 0.15 : 0)));

        if (deltaFailed > 0 || successRate < 90 || ecgEngine.errorFlash > 0.25) {
          ecgEngine.statusTag = 'ERR SPIKE';
          ecgEngine.statusTone = 'bad';
        } else if (successRate < 97 || avgLatency > 14000 || ecgEngine.burstLevel > 0.7) {
          ecgEngine.statusTag = 'ELEVATED';
          ecgEngine.statusTone = 'warn';
        } else if (ecgEngine.burstLevel > 0.28 || ecgEngine.targetBpm >= 98) {
          ecgEngine.statusTag = 'SURGE';
          ecgEngine.statusTone = '';
        } else if (recentRate >= 3 || ecgEngine.targetBpm >= 70) {
          ecgEngine.statusTag = 'ACTIVE';
          ecgEngine.statusTone = '';
        } else {
          ecgEngine.statusTag = 'IDLE';
          ecgEngine.statusTone = '';
        }
        renderBpmReadout();
      }

      function initEcgMonitor() {
        if (!ecgCanvas || typeof ecgCanvas.getContext !== 'function') return;
        const ctx = ecgCanvas.getContext('2d');
        if (!ctx) return;
        const host = ecgCanvas.parentElement;
        const BLANK_GAP = 18;

        function resizeCanvas(seedTrace) {
          const rect = (host || ecgCanvas).getBoundingClientRect();
          const w = Math.max(120, Math.floor(rect.width || 480));
          const h = Math.max(64, Math.floor(rect.height || 86));
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          if (w === ecgEngine.width && h === ecgEngine.height && dpr === ecgEngine.dpr && ecgEngine.vals) return;
          ecgCanvas.width = Math.round(w * dpr);
          ecgCanvas.height = Math.round(h * dpr);
          ecgEngine.width = w;
          ecgEngine.height = h;
          ecgEngine.dpr = dpr;
          ecgEngine.vals = new Float32Array(w);
          ecgEngine.flags = new Uint8Array(w);
          if (seedTrace) {
            const seedCols = Math.floor(w * 0.72);
            const dtPerCol = 1 / 116;
            for (let x = 0; x < seedCols; x++) {
              const s = computeEcgSample(ecgEngine, dtPerCol);
              ecgEngine.vals[x] = s.norm;
              ecgEngine.flags[x] = s.flag;
            }
            ecgEngine.sweepX = seedCols;
          } else {
            ecgEngine.sweepX = Math.min(ecgEngine.sweepX, w - 1);
          }
        }

        function drawFrame(ts) {
          const w = ecgEngine.width;
          const h = ecgEngine.height;
          if (!w || !h || !ecgEngine.vals || !ecgEngine.flags) {
            window.requestAnimationFrame(drawFrame);
            return;
          }

          if (!ecgEngine.lastFrameAt) ecgEngine.lastFrameAt = ts;
          const rawDt = (ts - ecgEngine.lastFrameAt) / 1000;
          ecgEngine.lastFrameAt = ts;
          const dt = Math.max(0.001, Math.min(0.08, rawDt));

          // Smooth physiological adaptation to incoming traffic telemetry
          const follow = 1 - Math.exp(-dt * 1.6);
          ecgEngine.bpm += (ecgEngine.targetBpm - ecgEngine.bpm) * follow;
          ecgEngine.ampScale += (ecgEngine.targetAmpScale - ecgEngine.ampScale) * follow;
          ecgEngine.stress += (ecgEngine.targetStress - ecgEngine.stress) * follow;
          ecgEngine.burstLevel *= Math.exp(-dt / 12);
          ecgEngine.errorFlash *= Math.exp(-dt / 6);

          const sweepSpeed = 112 + Math.max(0, Math.min(28, (ecgEngine.bpm - 58) * 0.30));
          const colsFloat = sweepSpeed * dt;
          const prevX = Math.floor(ecgEngine.sweepX);
          ecgEngine.sweepX = (ecgEngine.sweepX + colsFloat) % w;
          const curX = Math.floor(ecgEngine.sweepX);
          const steps = (curX - prevX + w) % w;
          if (steps > 0) {
            const dtStep = dt / steps;
            for (let i = 1; i <= steps; i++) {
              const col = (prevX + i) % w;
              const sample = computeEcgSample(ecgEngine, dtStep);
              ecgEngine.vals[col] = sample.norm;
              ecgEngine.flags[col] = sample.flag;
            }
            for (let g = 1; g <= BLANK_GAP; g++) {
              const gCol = (curX + g) % w;
              ecgEngine.flags[gCol] = 0;
            }
          }

          if (ts - ecgEngine.lastLabelAt > 450) {
            ecgEngine.lastLabelAt = ts;
            renderBpmReadout();
          }

          const isLight = root.getAttribute('data-theme') === 'light';
          const primaryRgb = isLight ? '2, 132, 199' : '0, 242, 254';
          const alertRgb = isLight ? '217, 119, 6' : '255, 184, 0';
          const headDotColor = isLight ? '#38bdf8' : '#e0fcff';
          const baseY = h * 0.61;
          const ampPx = h * 0.44;

          ctx.setTransform(ecgEngine.dpr, 0, 0, ecgEngine.dpr, 0, 0);
          ctx.clearRect(0, 0, w, h);

          // Faint baseline calibration reference line
          ctx.strokeStyle = 'rgba(' + primaryRgb + ', 0.11)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, baseY);
          ctx.lineTo(w, baseY);
          ctx.stroke();

          // Render oscilloscope phosphor bands aged from tail -> sweep cursor
          const bands = 6;
          const maxVisible = Math.max(1, w - BLANK_GAP);
          const vals = ecgEngine.vals;
          const flags = ecgEngine.flags;

          for (let b = 0; b < bands; b++) {
            const ageStart = Math.floor((b / bands) * maxVisible);
            const ageEnd = Math.floor(((b + 1) / bands) * maxVisible);
            const progress = 1 - ((b + 0.5) / bands);
            const alpha = (0.14 + Math.pow(progress, 1.85) * 0.86).toFixed(3);
            ctx.save();
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.lineWidth = b === 0 ? 2.1 : 1.7;
            ctx.strokeStyle = 'rgba(' + primaryRgb + ', ' + alpha + ')';
            if (b === 0) {
              ctx.shadowColor = 'rgba(' + primaryRgb + ', 0.85)';
              ctx.shadowBlur = 8;
            }
            ctx.beginPath();
            let penDown = false;
            let prevDrawCol = -1;
            for (let age = ageEnd; age >= ageStart; age--) {
              const col = (curX - age + w) % w;
              const flag = flags[col];
              if (flag === 0 || (prevDrawCol !== -1 && col !== prevDrawCol + 1)) {
                penDown = false;
              }
              if (flag !== 0) {
                const y = Math.max(4, Math.min(h - 4, baseY - vals[col] * ampPx));
                if (!penDown) {
                  ctx.moveTo(col + 0.5, y);
                  penDown = true;
                } else {
                  ctx.lineTo(col + 0.5, y);
                }
              }
              prevDrawCol = col;
            }
            ctx.stroke();
            ctx.restore();
          }

          // Highlight any ectopic warning beat segments in amber/gold
          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.lineWidth = 2.0;
          ctx.strokeStyle = 'rgba(' + alertRgb + ', 0.92)';
          ctx.shadowColor = 'rgba(' + alertRgb + ', 0.7)';
          ctx.shadowBlur = 7;
          ctx.beginPath();
          let warnDown = false;
          let prevWarnCol = -1;
          for (let age = maxVisible; age >= 0; age--) {
            const col = (curX - age + w) % w;
            if (flags[col] !== 2 || (prevWarnCol !== -1 && col !== prevWarnCol + 1)) {
              warnDown = false;
            }
            if (flags[col] === 2) {
              const y = Math.max(4, Math.min(h - 4, baseY - vals[col] * ampPx));
              if (!warnDown) {
                ctx.moveTo(col + 0.5, y);
                warnDown = true;
              } else {
                ctx.lineTo(col + 0.5, y);
              }
            }
            prevWarnCol = col;
          }
          ctx.stroke();
          ctx.restore();

          // Leading phosphor electron beam cursor dot
          if (flags[curX] !== 0) {
            const headY = Math.max(4, Math.min(h - 4, baseY - vals[curX] * ampPx));
            ctx.save();
            ctx.fillStyle = flags[curX] === 2 ? 'rgb(' + alertRgb + ')' : headDotColor;
            ctx.shadowColor = flags[curX] === 2 ? 'rgb(' + alertRgb + ')' : 'rgb(' + primaryRgb + ')';
            ctx.shadowBlur = 11;
            ctx.beginPath();
            ctx.arc(curX + 0.5, headY, 2.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          window.requestAnimationFrame(drawFrame);
        }

        resizeCanvas(true);
        renderBpmReadout();
        if (typeof ResizeObserver === 'function' && host) {
          const ro = new ResizeObserver(function() { resizeCanvas(false); });
          ro.observe(host);
        } else {
          window.addEventListener('resize', function() { resizeCanvas(false); });
        }
        document.addEventListener('visibilitychange', function() {
          if (!document.hidden) ecgEngine.lastFrameAt = 0;
        });

        if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          ecgEngine.lastFrameAt = performance.now();
          drawFrame(ecgEngine.lastFrameAt + 16);
        } else {
          window.requestAnimationFrame(drawFrame);
        }
      }

      initEcgMonitor();

      Promise.resolve()
        .then(loadPublicSummary)
        .then(refreshSession)
        .catch(function(error) {
          authStatus.textContent = error.message;
        });

      let publicRefreshTimer = null;
      function applyAutoRefreshInterval(ms) {
        if (publicRefreshTimer !== null) {
          window.clearInterval(publicRefreshTimer);
          publicRefreshTimer = null;
        }
        const parsed = Number(ms);
        const interval = Number.isFinite(parsed) && parsed >= 0 ? parsed : PUBLIC_REFRESH_MS;
        localStorage.setItem('gemrouter-refresh-ms', String(interval));
        if (autoRefreshSelect) autoRefreshSelect.value = String(interval);
        if (interval > 0) {
          publicRefreshTimer = window.setInterval(function() {
            if (document.hidden) return;
            Promise.all([
              loadPublicSummary(),
              refreshSession(),
            ]).catch(function(error) {
              authStatus.textContent = error.message;
            });
          }, interval);
        }
      }
      const savedRefresh = localStorage.getItem('gemrouter-refresh-ms');
      applyAutoRefreshInterval(savedRefresh !== null ? savedRefresh : PUBLIC_REFRESH_MS);
      if (autoRefreshSelect) {
        autoRefreshSelect.addEventListener('change', function() {
          applyAutoRefreshInterval(autoRefreshSelect.value);
        });
      }
      document.addEventListener('keydown', function(event) {
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
        const tag = String((event.target && event.target.tagName) || '').toUpperCase();
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (event.target && event.target.isContentEditable)) return;
        if ((event.key === 'r' || event.key === 'R') && menuRefreshButton) {
          menuRefreshButton.click();
        }
      });
    </script>
  </body>
</html>`;
}
