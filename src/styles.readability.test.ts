import { describe, expect, it } from 'vitest';
import { FACTIONS } from './data/content';

type TestFileSystem = { readFileSync: (path: string, encoding: 'utf8') => string };
type NodeTestRuntime = typeof globalThis & {
  process: {
    cwd: () => string;
    getBuiltinModule: (name: 'node:fs') => TestFileSystem;
  };
};

const runtime = globalThis as NodeTestRuntime;
const stylesheet = runtime.process.getBuiltinModule('node:fs')
  .readFileSync(`${runtime.process.cwd()}/src/styles.css`, 'utf8')
  .replace(/\r\n/g, '\n');
const stylesheetLines = stylesheet.split('\n');
const rootDeclarations = stylesheet.match(/^:root\s*\{([^}]*)}/m)?.[1];

function colorForRule(selector: string) {
  const rule = stylesheetLines.find((line) => line.trimStart().startsWith(`${selector} {`))
    ?? stylesheetLines.find((line) => {
    const trimmed = line.trimStart();
    const selectorList = trimmed.slice(0, trimmed.indexOf('{')).split(',').map((item) => item.trim());
    return selectorList.includes(selector);
  });
  if (!rule) throw new Error(`Missing text color rule for ${selector}.`);
  const declaration = rule.match(/(?:\{|;)\s*color:\s*([^;]+);/)?.[1]?.trim();
  if (declaration && /^#[\da-f]{6}$/i.test(declaration)) return declaration;

  const token = declaration?.match(/^var\((--[\w-]+)\)$/)?.[1];
  const tokenColor = token && rootDeclarations?.match(new RegExp(`^\\s*${token}:\\s*(#[\\da-f]{6});`, 'im'))?.[1];
  if (tokenColor) return tokenColor;

  throw new Error(`Missing supported text color declaration for ${selector}.`);
}

function rgbChannels(hex: string) {
  return hex.slice(1).match(/../g)!.map((channel) => Number.parseInt(channel, 16));
}

function composite(foreground: string, background: string, opacity: number) {
  const foregroundChannels = rgbChannels(foreground);
  const backgroundChannels = rgbChannels(background);
  return `#${foregroundChannels.map((channel, index) =>
    Math.round(channel * opacity + backgroundChannels[index] * (1 - opacity))
      .toString(16).padStart(2, '0')).join('')}`;
}

function relativeLuminance(hex: string) {
  const [red, green, blue] = rgbChannels(hex).map((channel) => {
    const normalized = channel / 255;
    return normalized <= .04045 ? normalized / 12.92 : ((normalized + .055) / 1.055) ** 2.4;
  });
  return .2126 * red + .7152 * green + .0722 * blue;
}

function contrastRatio(first: string, second: string) {
  const luminances = [relativeLuminance(first), relativeLuminance(second)].sort((a, b) => b - a);
  return (luminances[0] + .05) / (luminances[1] + .05);
}

describe('campaign setup layout and readability', () => {
  it('balances desktop scenario and faction cards and keeps their guidance readable', () => {
    expect(stylesheet).toMatch(/\.scenario-grid\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);
    expect(stylesheet).toMatch(/\.faction-grid\s*\{[^}]*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/);
    expect(stylesheet).toMatch(/\.scenario-copy small\s*\{[^}]*font-size:\s*10px;/);
    expect(stylesheet).toMatch(/\.scenario-description\s*\{[^}]*font:\s*10px\/1\.65/);
    expect(stylesheet).toMatch(/\.faction-card-copy small\s*\{[^}]*font-size:\s*10px;/);
    expect(stylesheet).toMatch(/\.faction-card-copy i\s*\{[^}]*font:\s*normal 10px/);
    expect(stylesheet).toMatch(/\.difficulty-row>div:first-child small\s*\{[^}]*font-size:\s*10px;/);
    expect(stylesheet).toMatch(/\.difficulty-options button small\s*\{[^}]*font-size:\s*9px;/);
    expect(stylesheet).toMatch(/html\.large-text\s+\.difficulty-row>div:first-child small,\s*html\.large-text\s+\.difficulty-options button :is\(b,small\)\s*\{\s*font-size:\s*max\(12px, 1em\);/);
  });
});

describe('interface text sizes', () => {
  it('keeps the collapsed seasonal ledger clear and keyboard-accessible', () => {
    expect(stylesheet).toContain('.economy-ledger summary { display: flex; min-height: 48px; align-items: center;');
    expect(stylesheet).toContain('.economy-ledger summary:focus-visible { outline: 2px solid #e1c383;');
    expect(stylesheet).toContain('.economy-ledger-preview .economy-negative { color: #f0bd8b; }');
    expect(stylesheet).toContain('.economy-shortage .economy-status { color: #ffd09a; }');
  });

  it('keeps the visible command launcher distinct and keyboard reachable', () => {
    expect(stylesheet).toContain('.topbar-buttons .command-trigger { display: flex; width: 64px; min-width: 64px; height: 44px;');
    expect(stylesheet).toContain('.topbar-buttons .command-trigger:focus-visible { outline: 2px solid #ead293;');
    expect(stylesheet).toContain('.topbar-buttons .command-trigger small { color: inherit; font: 10px var(--serif); }');
  });

  it('shows the next objective as a legible desktop-width city locator', () => {
    expect(stylesheet).toContain('.campaign-next-objective { display: none; }');
    expect(stylesheet).toMatch(/@media \(min-width: 971px\) and \(max-width: 1310px\) \{[\s\S]*?\.campaign-next-objective \{ display: inline-flex; min-width: 190px; min-height: 44px;/);
    expect(stylesheet).toContain('.campaign-next-objective:focus-visible { outline: 2px solid #ead293; outline-offset: 2px; }');
  });

  it('keeps desktop city orders visible and price guidance legible while scrolling', () => {
    expect(stylesheet).toContain('.game-shell .city-panel { position: sticky; top: 74px; max-height: calc(100dvh - 84px); overflow: auto;');
    expect(stylesheet).toContain('.city-actions .city-action small { font-size: 13px; line-height: 1.45; color: #d1d7c9; }');
    expect(stylesheet).toContain('.city-actions .city-action:disabled { opacity: .62; }');
  });

  it('keeps the desktop command palette searchable and keyboard-sized', () => {
    expect(stylesheet).toContain('.command-palette-search input { width: 100%; min-width: 0; height: 48px;');
    expect(stylesheet).toContain('.command-palette-option { display: flex; width: 100%; min-height: 52px;');
    expect(stylesheet).toContain('.command-palette-option:focus-visible { outline: 2px solid #d4b77a;');
    expect(stylesheet).toContain('.command-palette-option small { margin-top: 4px; color: #c2bbaa; font-size: 10px; }');
  });

  it('fits the wide desktop map to the available viewport height', () => {
    expect(stylesheet).toContain(
      '.game-shell { grid-template-columns: 72px minmax(960px, min(1560px, max(960px, min(calc(130.77dvh - 98px), calc(100vw - 366px))))) 294px; justify-content: center; }',
    );
    expect(stylesheet).toContain(
      '.game-main { max-width: min(1560px, max(960px, calc(130.77dvh - 98px)));',
    );
  });

  it('preserves the large-text preference in narrow campaign effects', () => {
    expect(stylesheet).toMatch(/html\.large-text\s*\{\s*--small-screen-text-floor:\s*12px;/);
    expect(stylesheet).toContain(
      '.game-shell .campaign-effects :is(.eyebrow, b, small, p) { font-size: max(11px, .75em); }',
    );
    expect(stylesheet).toContain(
      'html.large-text .game-shell .campaign-effects :is(.eyebrow, b, small, p) { font-size: max(12px, 1em); }',
    );
  });

  it('keeps disabled city-order guidance legible in high-contrast and large-text modes', () => {
    expect(stylesheet).toContain('.high-contrast .city-action-status { border-color: #f2d58f; color: #fff1bd; }');
    expect(stylesheet).toContain('html.large-text .city-action-status { font-size: max(12px, 1em); }');
  });

  it('keeps the cheat toggle hint visible in contrast and large-text modes', () => {
    expect(stylesheet).toContain('.cheat-intro { display: flex; align-items: center; justify-content: space-between;');
    expect(stylesheet).toContain('.cheat-hotkey kbd { min-width: 24px; border: 1px solid rgba(204,176,119,.52);');
    expect(stylesheet).toContain('.high-contrast .cheat-hotkey kbd { border-color: #f2d58f; color: #fff1bd; }');
    expect(stylesheet).toContain('html.large-text .cheat-hotkey { font-size: max(12px,1em); }');
  });

  it('keeps strategic HUD labels and campaign reports readable at desktop scale', () => {
    for (const rule of [
      '.game-brand small { font-size: 9px; }',
      '.resource-item small { color: #8c8d82; font-size: 9px; }',
      '.rail-caption { color: var(--muted); font-size: 9px; letter-spacing: .2em; }',
      '.rail-button small { font-size: 9px; }',
      '.map-heading .eyebrow { color: #5f5644; font-size: 9px; }',
      '.strip-item small { color: var(--muted); font-size: 9px; }',
      '.city-panel-top .eyebrow { color: #a99c7d; font-size: 9px; }',
      '.city-stats span { color: var(--muted); font-size: 9px; }',
      '.city-stats small { margin-left: 2px; color: var(--muted); font: 9px sans-serif; }',
      '.city-action small { margin-top: 3px; color: var(--muted); font-size: 10px; }',
      '.troop-stepper { display: flex; align-items: center; gap: 7px; margin-top: 8px; color: var(--muted); font-size: 9px; }',
      '.intel-summary small { margin-top: 5px; color: var(--muted); font-size: 9px; }',
      '.log-entry small { color: var(--muted); font-size: 9px; }',
      '.log-entry p { margin: 4px 0 0; color: #aaa89c; font: 10px/1.65 var(--serif); }',
      '.objective-card p { margin: 7px 0; color: #c5b99f; font: 10px/1.65 var(--serif); }',
    ]) {
      expect(stylesheet).toContain(rule);
    }
  });

  it('keeps the campaign date on one line in large-text desktop layouts', () => {
    expect(stylesheet).toContain(
      'html.large-text .game-topbar { grid-template-columns: minmax(130px, 175px) 190px minmax(230px, 1fr) auto; }',
    );
    expect(stylesheet).toContain(
      'html.large-text .campaign-date { gap: clamp(4px, .5vw, 9px); padding-left: 10px; }',
    );
    expect(stylesheet).toContain('html.large-text .campaign-date > span { white-space: nowrap; }');
  });

  it('fits the complete strategic map and animated selection marker on desktop', () => {
    expect(stylesheet).toContain(
      '.map-canvas-wrap { position: relative; width: 100%; aspect-ratio: 136/104; min-height: 310px; overflow: hidden; background: #e6dbbf; }',
    );
    expect(stylesheet).toMatch(
      /@media \(min-width: 701px\) \{\s*\/\*[^*]*\*\/[\s\S]*?\.map-canvas-wrap \{ max-height: max\(420px, calc\(100dvh - 390px\)\); \}\s*\}/,
    );
    expect(stylesheet).toContain(
      '@media (min-width: 971px) and (max-width: 1499px) and (max-height: 750px) {\n  .map-canvas-wrap { max-height: max(310px, calc(100dvh - 370px)); }\n}',
    );
    expect(stylesheet).toContain(
      '.selection-ring { pointer-events: none; animation: ring 3s linear infinite; transform-box: fill-box; transform-origin: center; }',
    );
  });

  it('keeps city details and attack controls legible and easy to click', () => {
    const cityButton = stylesheet.match(/^\.city-more\s*\{([^}]*)\}/m)?.[1];
    const attackButton = stylesheet.match(/^\.city-actions \.button-full\s*\{([^}]*)\}/m)?.[1];
    expect(cityButton).toMatch(/min-width:\s*112px;/);
    expect(cityButton).toMatch(/min-height:\s*44px;/);
    expect(cityButton).toMatch(/font-size:\s*10px;/);
    expect(attackButton).toMatch(/min-height:\s*44px;/);
    expect(attackButton).toMatch(/font-size:\s*10px;/);
    expect(stylesheet).toContain('.city-more:hover { border-color: rgba(224,194,139,.55); color: #e1ca92; background: rgba(217,198,160,.09); }');
    expect(stylesheet).toContain('.high-contrast .city-more,');

    for (const surface of ['#252a28', '#202423']) {
      expect(contrastRatio(colorForRule('.city-more'), surface)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps the announced troop amount readable in large-text mode', () => {
    expect(stylesheet).toContain('.troop-stepper output { min-width: 28px; color: #ddd2b9; font-size: 9px; text-align: center; }');
    expect(stylesheet).toMatch(/html\.large-text\s*:is\([^}]*\.campaign-date[^}]*\)\s*:is\([^}]*output[^}]*\)\s*\{\s*font-size:\s*max\(12px, 1em\);/);
    expect(stylesheet).toMatch(/\.game-shell\s*:is\([^}]*\.campaign-date[^}]*\)\s*:is\([^}]*output[^}]*\)\s*\{\s*font-size:\s*max\(var\(--small-screen-text-floor, 11px\), \.75em\);/);
  });

  it('keeps disabled construction and research reasons distinct in high-contrast mode', () => {
    expect(stylesheet).toContain(
      '.building-block-reason, .tech-block-reason { display: block; margin-top: 4px; color: #d1a18a; font-size: 9px; line-height: 1.5; }',
    );
    expect(stylesheet).toContain(
      '.high-contrast .building-copy .building-block-reason,\n.high-contrast .tech-copy .tech-block-reason { color: #ffb598; }',
    );
  });

  it('keeps maximum diplomacy relationship reasons visible in contrast and large-text modes', () => {
    expect(stylesheet).toContain('.diplomacy-main .diplomacy-cap-reason { color: #d1a18a; font-size: 12px; line-height: 1.4; }');
    expect(stylesheet).toContain('.high-contrast .diplomacy-main .diplomacy-cap-reason { color: #ffb598; }');
  });

  it('keeps general recruitment restrictions visible in contrast and large-text modes', () => {
    expect(stylesheet).toContain('.recruit-actions .recruit-block-reason');
    expect(stylesheet).toContain('.high-contrast .recruit-actions .recruit-block-reason { color: #f0d99f; }');
    expect(stylesheet).toContain(
      '.roster-empty-state, .prisoner-actions .recruit-block-reason, .recruit-actions .recruit-block-reason\n) { font-size: max(12px, 1em); }',
    );
  });

  it('keeps cheat controls easy to tap and readable with large text', () => {
    expect(stylesheet).toMatch(/\.cheat-action-row \.button,\s*\.cheat-tool-card>\.button\s*\{\s*min-height:\s*44px;/);
    expect(stylesheet).toContain('.cheat-city-select select,\n.cheat-amount input,\n.cheat-tool-card .form-field select {');
    expect(stylesheet).toMatch(/\.cheat-city-select select,[\s\S]*?min-height:\s*44px;[\s\S]*?background:\s*#232826;[\s\S]*?font-size:\s*12px;/);
    expect(contrastRatio(colorForRule('.cheat-amount small'), '#232826')).toBeGreaterThanOrEqual(4.5);
    expect(stylesheet).toMatch(/\.cheat-content\s*\{[^}]*min-height:\s*0;[^}]*overflow-y:\s*auto;/);
    expect(stylesheet).toMatch(/\.cheat-footer\s*\{[^}]*flex:\s*none;/);
    expect(stylesheet).toContain('.cheat-footer .button { min-height: 44px; }');
    expect(stylesheet).toContain('.cheat-footer .cheat-feedback:empty { flex: 0 0 0; border: 0; padding: 0; }');
    expect(stylesheet).toMatch(/html\.large-text\s*:is\([^\n]*cheat-tool-card[^\n]*\)\s*\{\s*font-size:\s*max\(12px,\s*1em\);/);
    expect(stylesheet).toContain('html.large-text :is(.cheat-city-select, .cheat-amount, .cheat-tool-card .form-field) :is(span, small, select, input) {');
    expect(stylesheet).toContain('font-size: max(14px, 1em);');
    expect(stylesheet).toContain('.high-contrast .cheat-block-reason { color: #f1e6cb; }');
  });

  it('keeps disabled battle-action reasons readable and visible in high-contrast mode', () => {
    expect(stylesheet).toContain('.battle-action-guidance { display: grid; align-content: start; gap: 4px; }');
    expect(stylesheet).toContain('.high-contrast .battle-action-guidance small,');
    expect(stylesheet).toMatch(/html\.large-text\s*:is\([^}]*\.battle-bottom[^}]*\)\s*:is\([^}]*small[^}]*\)\s*\{\s*font-size:\s*max\(12px,\s*1em\);/);
  });

  it('keeps small battle labels readable across the battlefield panel gradient', () => {
    const battleSurfaces = ['#242a28', '#1b201e'];

    for (const selector of [
      '.battle-status', '.battle-side-head small', '.battle-side>strong small', '.morale-line', '.battle-vs small',
      '.control-label', '.battle-report',
    ]) {
      const foreground = colorForRule(selector);
      expect(battleSurfaces.every((background) => contrastRatio(foreground, background) >= 4.5), selector)
        .toBe(true);
    }
  });

  it('gives desktop battle controls comfortable targets and readable status labels', () => {
    for (const rule of [
      '.battle-status { display: flex; align-items: center; gap: 7px; color: #c2baa8; font-size: 11px; }',
      '.battle-side-head small { margin-top: 2px; color: #bdb4a0; font-size: 10px; }',
      '.morale-line { display: flex; align-items: center; gap: 6px; margin-top: 4px; color: #aaa48f; font-size: 9px; }',
      '.battle-vs small { color: #bdb4a0; font-size: 10px; }',
      '.control-label { margin-right: 3px; color: #bdb4a0; font-size: 11px; }',
      '.battle-orders button { display: flex; min-height: 44px; align-items: center; gap: 6px; border: 1px solid var(--line); padding: 0 10px; color: #d0c7b6; font-size: 11px; background: rgba(255,255,255,.02); }',
      '.battle-actions .button { min-height: 44px; padding: 0 10px; font-size: 11px; }',
      '.battle-report { display: grid; grid-template-columns: minmax(0,1fr) auto; align-content: start; align-items: start; column-gap: 8px; color: #bdb4a0; font: 11px/1.6 var(--serif); }',
      '.battle-report-toggle { grid-column: 2; grid-row: 1; min-height: 44px; padding: 0 8px; white-space: nowrap; }',
      '.battle-report-copy { grid-column: 1; grid-row: 1; overflow-wrap: anywhere; }',
      '.battle-report-previous { margin: 2px 0 0; }',
    ]) {
      expect(stylesheet).toContain(rule);
    }
  });

  it('keeps strategic status labels readable on their dark panels', () => {
    const whitePanel = (surface: string, opacity: number) => composite('#ffffff', surface, opacity);
    const blackPanel = (surface: string, opacity: number) => composite('#000000', surface, opacity);
    const cityPanel = ['#252a28', '#202423'];
    const labels: Array<[string, string[]]> = [
      ['.date-turn', ['#202423']],
      ['.action-counter>b i', ['#202423']],
      ['.rail-caption', ['#202423']],
      ['.strip-item small', [whitePanel('#1a1e1d', .018)]],
      ['.strip-item b i', [whitePanel('#1a1e1d', .018)]],
      ['.city-stats span', ['#1e2221']],
      ['.city-stats small', ['#1e2221']],
      ['.city-progress>div:first-child', cityPanel],
      ['.governor-line, .building-mini-row', cityPanel],
      ['.city-action small', cityPanel.flatMap((background) => [
        whitePanel(background, .018),
        composite('#c5a462', background, .05),
        composite('#cdb071', background, .07),
      ])],
      ['.troop-stepper', cityPanel],
      ['.city-footer', cityPanel.map((background) => blackPanel(background, .08))],
      ['.foreign-city-note small', cityPanel],
      ['.siege-pressure>small', cityPanel],
      ['.faction-chip small', ['#222725']],
      ['.intel-summary small', [whitePanel('#202423', .02)]],
      ['.log-entry small', ['#202423']],
      ['.objective-card small', [composite('#c5a462', '#202423', .035)]],
    ];

    for (const [selector, backgrounds] of labels) {
      const foreground = colorForRule(selector);
      for (const background of backgrounds) {
        expect(contrastRatio(foreground, background), `${selector} (${foreground} on ${background})`)
          .toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('keeps desktop campaign controls easy to click', () => {
    expect(stylesheet).toContain('.button { min-height: 40px;');
    expect(stylesheet).toContain('.button-small { min-height: 36px;');
    expect(stylesheet).toContain('.text-button { min-height: 36px;');
    expect(stylesheet).toContain('.icon-button { display: grid; width: 44px; height: 44px;');
    expect(stylesheet).toContain('.brand-seal.small { width: 44px; height: 44px;');
    expect(stylesheet).toContain('.end-turn { min-width: 106px; min-height: 44px;');
    expect(stylesheet).toContain('.command-rail .rail-version { min-height: 40px;');
    expect(stylesheet).toContain('.troop-stepper button { width: 36px; height: 36px;');
    expect(stylesheet).toContain('.faction-chip { display: flex; min-width: 105px; min-height: 36px;');
    expect(stylesheet).toContain('.intel-footer button { min-width: 44px; min-height: 36px;');
    expect(stylesheet).toContain('.objective-city-link { display: inline-flex; min-width: 44px; min-height: 32px;');
  });

  it('keeps the desktop strategy columns and top bar usable in narrow desktop windows', () => {
    expect(stylesheet).toContain('@media (min-width: 701px) and (max-width: 1050px) {');
    expect(stylesheet).toContain('.game-topbar { grid-template-columns: minmax(112px, .8fr) minmax(120px, .8fr) minmax(220px, 1fr) auto; }');
    expect(stylesheet).toContain('.game-brand small { letter-spacing: .04em; white-space: nowrap; }');
    expect(stylesheet).toContain('.game-brand .brand-seal.small { flex: 0 0 44px; }');
    expect(stylesheet).toContain('.play-area { grid-template-columns: minmax(0, 1.3fr) minmax(0, .9fr); }');
    expect(stylesheet).toContain('.city-panel { min-width: 0; }');
    expect(stylesheet).toContain('.objective-card { display: block; }');
  });

  it('keeps automation settings and previews readable in their normal and selected states', () => {
    const modalSurfaces = ['#272c29', '#1c201f'];
    const presetSurfaces = modalSurfaces.flatMap((surface) => [
      composite('#ffffff', surface, .014),
      composite('#caac6f', surface, .065),
    ]);
    const previewSurfaces = modalSurfaces.flatMap((surface) => [
      composite('#caac6f', surface, .055),
      composite('#ffffff', surface, .012),
    ]);
    const labels: Array<[string, string[]]> = [
      ['.automation-preset small', presetSurfaces],
      ['.automation-policy small', presetSurfaces],
      ['.automation-current small', modalSurfaces.map((surface) => composite('#ffffff', surface, .018))],
      ['.automation-preview-head>div:first-child small', previewSurfaces],
      ['.automation-metrics span', previewSurfaces],
      ['.automation-turn ul', ['#242724', '#1e211f']],
      ['.automation-progress-copy', ['#292a25', '#242723']],
      ['.campaign-effects small', [composite('#caac6f', '#202423', .035)]],
      ['.campaign-effects p', [composite('#caac6f', '#202423', .035)]],
    ];

    for (const [selector, backgrounds] of labels) {
      const foreground = colorForRule(selector);
      expect(backgrounds.every((background) => contrastRatio(foreground, background) >= 4.5), selector)
        .toBe(true);
    }

    expect(stylesheet).toContain('.automation-toolbar .form-field { font-size: 11px; }');
    expect(stylesheet).toContain('.automation-actions .button { min-height: 44px; }');
    expect(stylesheet).toContain('.automation-current small { color: #b5b2a8; font-size: 11px; }');
    expect(stylesheet).toContain('.automation-current b { color: #d8c89f; font: 500 12px var(--serif); }');
    expect(stylesheet).toContain('.automation-presets legend, .automation-policies legend { padding: 0 6px; color: #b8a77d; font: 11px var(--serif); }');
    expect(stylesheet).toContain('.automation-preset b, .automation-policy b { color: #d9cfb9; font: 500 11px var(--serif); }');
    expect(stylesheet).toContain('.automation-preset small, .automation-policy small { color: #b5b2a8; font: 11px/1.6 var(--serif); }');
    expect(stylesheet).toContain('.automation-preview-head>div:first-child b { color: #e0d2ad; font: 600 12px var(--serif); }');
    expect(stylesheet).toContain('.automation-preview-head>div:first-child small, .automation-more { color: #b5b2a8; font-size: 11px; }');
    expect(stylesheet).toContain('.automation-metrics span { border: 1px solid var(--line); padding: 5px 7px; color: #b5b2a8; font-size: 11px; }');
    expect(stylesheet).toContain('.automation-metrics b { color: #d4bd86; font: 600 11px var(--serif); }');
    expect(stylesheet).toContain('.automation-turn>b { color: #c6b58c; font: 11px var(--serif); }');
    expect(stylesheet).toContain('.automation-turn ul { display: grid; gap: 4px; margin: 6px 0 0; padding-left: 15px; color: #b5b2a8; font: 11px/1.6 var(--serif); }');
    expect(stylesheet).toContain('.campaign-effects p { margin: 4px 0 0; color: #b5b2a8; font: 10px/1.65 var(--serif); }');
    expect(stylesheet).toContain('html.large-text .campaign-effects :is(.eyebrow, b, small, p) { font-size: max(12px, 1em); }');
  });

  it('keeps neighboring city buttons easy to click and their intelligence readable during interaction', () => {
    const modalSurfaces = ['#272c29', '#1c201f'];
    const buttonSurfaces = modalSurfaces.flatMap((surface) => [
      composite('#ffffff', surface, 4 / 255),
      composite('#c4a46a', surface, .1),
      composite('#c4a46a', surface, .18),
    ]);
    const intelColor = colorForRule('.city-detail-road small');
    const cueColor = colorForRule('.city-detail-road-arrow');
    for (const surface of buttonSurfaces) {
      expect(contrastRatio(intelColor, surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(cueColor, surface)).toBeGreaterThanOrEqual(4.5);
    }
    const buttonRule = stylesheet.match(/^\.city-detail-road\s*\{([^}]*)\}/m)?.[1];
    expect(buttonRule).toMatch(/min-height:\s*44px;/);
  });

  it('provides consistent page and in-game controls with full-size close targets', () => {
    expect(stylesheet).toMatch(/:is\(\.game-shell, \.landing-page\)\s*:is\([\s\S]*?min-width:\s*44px;\s*min-height:\s*44px;/);
    expect(stylesheet).toContain('.game-shell .city-actions .button-full,');
    expect(stylesheet).toContain('.battle-modal :is(.battle-orders button, .battle-actions .button) { min-height: 44px; }');
    const closeButton = stylesheet.match(/^\.modal-close\s*\{([^}]*)\}/m)?.[1];
    expect(closeButton).toMatch(/width:\s*44px;/);
    expect(closeButton).toMatch(/height:\s*44px;/);
  });

  it('keeps map selectors and zoom controls easy to use at every viewport width', () => {
    expect(stylesheet).toContain('.map-city-picker { width: clamp(92px, 18vw, 160px); min-width: 0; height: 44px; min-height: 44px;');
    expect(stylesheet).toContain('.map-controls button { width: 44px; height: 44px; min-height: 44px;');
    expect(stylesheet).toContain('.map-controls .map-locate { padding: 0; font-size: 11px; font-weight: 600; }');
    expect(stylesheet).toContain('.map-controls { display: grid; width: 100%; grid-template-columns: minmax(0,1fr) 44px 44px auto 44px; gap: 6px; }');
    expect(stylesheet).toContain('.map-controls { gap: 4px; grid-template-columns: minmax(0,1fr) repeat(4,44px); }');
    expect(stylesheet).toContain('.map-legend { display: flex; min-height: 34px; flex-wrap: wrap;');
    expect(stylesheet).toContain('.map-legend>span:not(.map-tip) { display: flex; align-items: center; gap: 4px; white-space: nowrap; }');
    expect(stylesheet).toContain('.map-tip { min-width: 0; flex: 1 1 280px; margin-left: auto; color: #5f5644; font-size: 10px;');
    expect(stylesheet).toContain('.map-legend { display: flex; min-height: 48px; flex-wrap: wrap; align-content: center; gap: 8px 11px; border-top: 1px solid rgba(70,62,45,.12); padding: 8px 10px; font-size: 9px; }');
    expect(stylesheet).toContain('.map-tip { width: 100%; margin: 0; font-size: 9px; white-space: normal!important; }');
  });

  it('keeps selectable map data layers and their color legends available at all sizes', () => {
    expect(stylesheet).toContain('.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0,0,0,0); clip-path: inset(50%); white-space: nowrap; }');
    expect(stylesheet).toContain('.map-overlay-control { display: flex; min-height: 44px; align-items: center; gap: 6px;');
    expect(stylesheet).toContain('.map-overlay-control select { width: 104px; min-height: 44px;');
    expect(stylesheet).toContain('.legend-dot:is(.overlay-troops-low, .overlay-order-low, .overlay-fort-low) { width: 5px; height: 5px; }');
    expect(stylesheet).toContain('.legend-dot:is(.overlay-troops-high, .overlay-order-high, .overlay-fort-high) { width: 9px; height: 9px; }');
    expect(stylesheet).toContain('.legend-dot.overlay-prosperity-low { width: 5px; height: 5px; }');
    expect(stylesheet).toContain('.legend-dot.overlay-prosperity-high { width: 9px; height: 9px; }');
    expect(stylesheet).toContain('.specialty-ring');
    expect(stylesheet).toContain('.metropolis-ring');
    for (const mode of ['troops', 'order', 'fort', 'prosperity']) {
      for (const tier of ['low', 'medium', 'high']) {
        expect(stylesheet).toContain(`.legend-dot.overlay-${mode}-${tier}`);
        expect(stylesheet).toContain(`.map-city.map-overlay-${mode}-${tier} .city-dot`);
      }
    }
    expect(stylesheet).toContain('.high-contrast .map-overlay-control select { border-color: #514935; color: #27241d; background: #fff2d2; }');
    expect(contrastRatio(colorForRule('.map-legend'), '#e8dcc0')).toBeGreaterThanOrEqual(4.5);
    expect(stylesheet).toContain('.high-contrast .map-legend,');
    expect(contrastRatio('#48402f', '#e8dcc0')).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps city hover intelligence clear, noninteractive, and legible in accessibility modes', () => {
    expect(stylesheet).toContain('pointer-events: none;');
    expect(stylesheet).toContain('.map-city-tooltip { position: absolute; top: 0; left: 0; z-index: 1; width: min(220px, calc(100% - 16px));');
    expect(stylesheet).toContain('.map-city-tooltip dl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));');
    expect(stylesheet).toContain('.high-contrast .map-city-tooltip { border-color: #232017; color: #181610; background: #fff9e9; }');
    expect(stylesheet).toContain('html.large-text .map-city-tooltip { font-size: 16px; }');
    expect(stylesheet).toContain('html.large-text .map-city-tooltip-heading b { font-size: 22px; }');

    const parchment = '#f5ecd7';
    for (const selector of [
      '.map-city-tooltip',
      '.map-city-tooltip-heading small, .map-city-tooltip dt',
      '.map-city-tooltip p',
      '.map-city-tooltip-siege :is(dt,dd)',
    ]) {
      expect(contrastRatio(colorForRule(selector), parchment), selector).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps map order menus keyboard-accessible and readable in contrast and large-text modes', () => {
    expect(stylesheet).toContain('.map-city-menu { position: fixed; z-index: 24; width: min(228px,calc(100vw - 16px)); max-height: calc(100dvh - 16px); overflow: auto;');
    expect(stylesheet).toContain('.map-city-menu>button { display: grid; width: 100%; min-height: 48px;');
    expect(stylesheet).toContain('.map-city-menu>button:focus-visible { z-index: 1; outline: 2px solid #76291f;');
    expect(stylesheet).toContain('.high-contrast .map-city-menu { border: 2px solid #232017; color: #181610; background: #fff9e9; }');
    expect(stylesheet).toContain('html.large-text .map-city-menu { width: min(268px,calc(100vw - 16px)); font-size: max(14px,1em); }');
    expect(stylesheet).toContain('html.large-text .map-city-menu>button { min-height: 52px; }');

    const parchment = '#f5ecd7';
    for (const selector of [
      '.map-city-menu',
      '.map-city-menu-heading',
      '.map-city-menu>button',
      '.map-city-menu>button small',
      '.map-city-menu-arrow',
    ]) {
      expect(contrastRatio(colorForRule(selector), parchment), selector).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('enlarges mobile city labels while preserving the large-text preference', () => {
    expect(stylesheet).toContain('.map-city-name { font-size: 3.4px; stroke-width: .65px; }');
    expect(stylesheet).toContain('html.large-text .map-city-name { font-size: 3.8px; }');
  });

  it('wraps the map legend and keeps map labels directly clickable', () => {
    expect(stylesheet).toContain('.map-legend { display: flex; min-height: 34px; flex-wrap: wrap;');
    expect(stylesheet).toContain('.map-legend>span:not(.map-tip) { display: flex; align-items: center; gap: 4px; white-space: nowrap; }');
    expect(stylesheet).toContain('.map-legend { display: flex; min-height: 34px; flex-wrap: wrap; align-items: center; gap: 12px; border-top: 1px solid rgba(70,62,45,.12); padding: 0 12px; color: #655c4d; font-size: 10px;');
    expect(stylesheet).toContain('.map-tip { min-width: 0; flex: 1 1 280px; margin-left: auto; color: #5f5644; font-size: 10px;');
    expect(stylesheet).toContain('.map-city-name { fill: #38372f; font: 2px var(--serif);');
    expect(stylesheet).toContain('.map-city-troops { fill: #575244; font: 1.45px \'DM Sans\',sans-serif;');
    expect(stylesheet).toMatch(/\.map-city-name\s*\{[^}]*cursor:\s*pointer;/);
    expect(stylesheet).toMatch(/\.map-city-troops\s*\{[^}]*cursor:\s*pointer;/);
  });

  it('keeps scenario descriptions readable in contrast and mobile layouts', () => {
    expect(stylesheet).toContain('.scenario-description { display: block; margin-top: 8px;');
    expect(stylesheet).toContain('.high-contrast .scenario-description,');
    expect(stylesheet).toContain('.scenario-description { font-size: 7px; }');
  });

  it('raises scenario and faction subtitles in high-contrast mode', () => {
    const start = stylesheet.indexOf('.high-contrast .scenario-copy small,');
    const end = stylesheet.indexOf('\n}', start);
    const highContrastTextStyles = stylesheet.slice(start, end);

    expect(start).toBeGreaterThanOrEqual(0);
    expect(highContrastTextStyles).toContain('.high-contrast .faction-card-copy small,');
    expect(highContrastTextStyles).toContain('color: #d7d1c2;');
  });

  it('keeps setup information legible on default, selected, and faction-tinted cards', () => {
    const brightestLandingBackdrop = '#222522';
    const scenarioSurfaces = [
      composite('#363b35', brightestLandingBackdrop, .68),
      composite('#1d211f', brightestLandingBackdrop, .8),
      composite('#4b4231', brightestLandingBackdrop, .75),
      composite('#23241f', brightestLandingBackdrop, .92),
    ];
    const scenarioLabels = ['.scenario-year', '.scenario-copy small', '.scenario-description'];

    for (const selector of scenarioLabels) {
      const foreground = colorForRule(selector);
      expect(scenarioSurfaces.every((background) => contrastRatio(foreground, background) >= 4.5), selector)
        .toBe(true);
    }

    const factionSurfaces = [
      composite('#ffffff', brightestLandingBackdrop, .018),
      ...FACTIONS.map((faction) => composite(faction.color, brightestLandingBackdrop, .08)),
    ];
    const factionLabels = ['.faction-card-copy small', '.faction-card-copy i'];

    for (const selector of factionLabels) {
      const foreground = colorForRule(selector);
      expect(factionSurfaces.every((background) => contrastRatio(foreground, background) >= 4.5), selector)
        .toBe(true);
    }

    const introSurface = composite('#ffffff', brightestLandingBackdrop, .018);
    const difficultyRow = composite('#ffffff', brightestLandingBackdrop, .015);
    const defaultDifficultyButton = composite('#ffffff', difficultyRow, .02);
    const selectedDifficultyButton = composite('#c19f5e', difficultyRow, .09);
    const textSurfaces = [
      ['.intro-features small', [introSurface]],
      ['.intro-callout p', [introSurface]],
      ['.difficulty-row>div:first-child small', [difficultyRow]],
      ['.difficulty-options button small', [defaultDifficultyButton, selectedDifficultyButton]],
      ['.landing-footer', [brightestLandingBackdrop]],
    ] as const;

    for (const [selector, backgrounds] of textSurfaces) {
      const foreground = colorForRule(selector);
      expect(backgrounds.every((background) => contrastRatio(foreground, background) >= 4.5), selector)
        .toBe(true);
    }
  });
});
