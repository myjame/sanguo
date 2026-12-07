import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as automation from '../engine/automation';
import { createGameState, executeCommand } from '../engine/engine';
import type { GameCommand } from '../engine/types';
import { AutomationModal } from './AutomationModal';
import { AUTOMATION_LIBRARY_KEY, writeAutomationLibrary } from '../engine/automation-preferences';

const PREFERENCES_KEY = 'qunxiong-zhi:automation';
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('multi-season automation dialog', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    localStorage.removeItem(PREFERENCES_KEY);
    localStorage.removeItem(AUTOMATION_LIBRARY_KEY);
    vi.restoreAllMocks();
    vi.useRealTimers();
    root = undefined;
    host = undefined;
  });

  it('reports progress and can stop a running plan while retaining completed work', async () => {
    vi.useFakeTimers();
    const state = createGameState('three-kingdoms-214', 'cao-wei', 915);
    let reportProgress: (applied: number) => void;
    const execute = vi.fn((commands: GameCommand[], onProgress: (applied: number, total: number) => void, signal: AbortSignal) => {
      let applied = 0;
      reportProgress = (next) => {
        applied = next;
        onProgress(applied, commands.length);
      };
      return new Promise<{ applied: number; error?: string }>((resolve) => {
        signal.addEventListener('abort', () => resolve({ applied, error: '自动推演已停止，进度已保留。' }), { once: true });
      });
    });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(AutomationModal, { state, close: vi.fn(), onExecute: execute })));
    const status = host.querySelector('.automation-footer [role="status"]')!;
    const preview = [...host.querySelectorAll('button')].find((button) => button.textContent?.includes('生成执行预览'));
    await act(async () => preview!.click());
    await act(async () => vi.runAllTimersAsync());
    expect(status.textContent).toContain('预览已生成');
    const run = [...host.querySelectorAll('button')].find((button) => button.textContent?.includes('执行 4 季方案'));
    await act(async () => run!.click());

    expect(execute).toHaveBeenCalledOnce();
    const total = execute.mock.calls[0][0].length;
    const quarter = Math.ceil(total / 4);
    const half = Math.ceil(total / 2);
    const progress = host.querySelector('.automation-footer [aria-label="自动推演进度"]')!;
    expect(status.textContent).toBe('正在执行方案。');
    expect(progress.getAttribute('aria-valuetext')).toBe(`已执行 0 步，共 ${total} 步`);

    await act(async () => reportProgress(quarter - 1));
    expect(status.textContent).toBe('正在执行方案。');
    expect(progress.getAttribute('aria-valuenow')).toBe(String(quarter - 1));
    await act(async () => reportProgress(quarter));
    expect(status.textContent).toBe(`已执行 ${quarter} 步，共 ${total} 步。`);
    await act(async () => reportProgress(half - 1));
    expect(progress.getAttribute('aria-valuetext')).toBe(`已执行 ${half - 1} 步，共 ${total} 步`);
    expect(status.textContent).toBe(`已执行 ${quarter} 步，共 ${total} 步。`);
    await act(async () => reportProgress(half));
    expect(status.textContent).toBe(`已执行 ${half} 步，共 ${total} 步。`);
    const stop = [...host.querySelectorAll('button')].find((button) => button.textContent?.includes('停止推演'));
    await act(async () => stop!.click());

    expect(status.textContent).toBe(`已执行 ${half} 步，共 ${total} 步。自动推演已停止，进度已保留。`);
    expect(host.querySelector('[role="progressbar"]')).toBeNull();
  });

  it('returns focus to the execution action after preview generation', async () => {
    vi.useFakeTimers();
    const state = createGameState('three-kingdoms-214', 'cao-wei', 917);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(AutomationModal, { state, close: vi.fn(), onExecute: vi.fn() })));
    const preview = host.querySelector<HTMLButtonElement>('.automation-actions .button-gold')!;
    preview.focus();
    expect(document.activeElement).toBe(preview);

    await act(async () => preview.click());
    await act(async () => vi.runAllTimersAsync());

    const execute = host.querySelector<HTMLButtonElement>('.automation-actions .button-gold')!;
    expect(execute.textContent).toBe('执行 4 季方案');
    expect(document.activeElement).toBe(execute);

    const repreview = host.querySelector<HTMLButtonElement>('.automation-actions .button-ghost')!;
    await act(async () => repreview.click());
    await act(async () => vi.runAllTimersAsync());
    expect(document.activeElement).toBe(host.querySelector('.automation-actions .button-gold'));
  });

  it('announces preview milestones and cancels the preview without closing the dialog', async () => {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ ...automation.DEFAULT_AUTOMATION_OPTIONS, turns: 12 }));
    const state = createGameState('three-kingdoms-214', 'cao-wei', 917);
    const close = vi.fn();
    let reportPreviewProgress: ((progress: automation.AutomationPlanningProgress) => void) | undefined;
    vi.spyOn(automation, 'buildAutomationPlanAsync').mockImplementation((_state, options, signal, onProgress) => {
      reportPreviewProgress = onProgress;
      onProgress({ completedTurns: 1, totalTurns: options.turns });
      return new Promise((resolve) => signal.addEventListener('abort', () => resolve(undefined), { once: true }));
    });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(AutomationModal, { state, close, onExecute: vi.fn() })));
    const status = host.querySelector('.automation-footer [role="status"]')!;
    expect(status.textContent).toBe('');
    expect(status.getAttribute('aria-atomic')).toBe('true');
    const preview = [...host.querySelectorAll('button')].find((button) => button.textContent?.includes('生成执行预览'))!;
    await act(async () => preview.click());

    const progress = host.querySelector('.automation-footer [aria-label="方案预览进度"]')!;
    expect(progress.getAttribute('aria-valuenow')).toBe('1');
    expect(progress.getAttribute('aria-valuetext')).toBe('已模拟 1 季，共 12 季');
    expect(status.textContent).toBe('正在模拟方案。');
    await act(async () => reportPreviewProgress!({ completedTurns: 2, totalTurns: 12 }));
    expect(status.textContent).toBe('正在模拟方案。');
    await act(async () => reportPreviewProgress!({ completedTurns: 3, totalTurns: 12 }));
    expect(progress.getAttribute('aria-valuetext')).toBe('已模拟 3 季，共 12 季');
    expect(status.textContent).toBe('已模拟 3 季，共 12 季。');
    await act(async () => reportPreviewProgress!({ completedTurns: 4, totalTurns: 12 }));
    expect(progress.getAttribute('aria-valuenow')).toBe('4');
    expect(status.textContent).toBe('已模拟 3 季，共 12 季。');
    const cancel = [...host.querySelectorAll('button')].find((button) => button.textContent?.includes('取消预览'))!;
    await act(async () => cancel.click());

    expect(close).not.toHaveBeenCalled();
    expect(status.textContent).toBe('方案预览已取消。');
    expect(host.querySelector('[aria-label="方案预览进度"]')).toBeNull();
    expect(host.querySelector('.automation-preview')).toBeNull();
    expect(preview.disabled).toBe(false);

    await act(async () => preview.click());
    expect(status.textContent).toBe('正在模拟方案。');
    await act(async () => host!.querySelector<HTMLButtonElement>('button[aria-label="关闭"]')!.click());
    expect(close).toHaveBeenCalledOnce();
    expect(host.querySelector('[aria-label="方案预览进度"]')).toBeNull();
  });

  it('tracks the campaign by identity without serializing it', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 916);
    const stringify = vi.spyOn(JSON, 'stringify');
    const serializedCampaign = () => stringify.mock.calls.some(([value]) => value === state);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(AutomationModal, { state, close: vi.fn(), onExecute: vi.fn() })));
    expect(serializedCampaign()).toBe(false);

    const preview = [...host.querySelectorAll('button')].find((button) => button.textContent?.includes('生成执行预览'))!;
    await act(async () => preview.click());

    expect(serializedCampaign()).toBe(false);
  });

  it('invalidates the preview when an immutable campaign update arrives', async () => {
    vi.useFakeTimers();
    const state = createGameState('three-kingdoms-214', 'cao-wei', 922);
    const close = vi.fn();
    const execute = vi.fn();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(AutomationModal, { state, close, onExecute: execute })));
    const generate = [...host.querySelectorAll('button')].find((button) => button.textContent?.includes('生成执行预览'))!;
    await act(async () => generate.click());
    await act(async () => vi.runAllTimersAsync());
    expect(host.querySelector('.automation-preview')).not.toBeNull();

    const updatedState = executeCommand(state, { type: 'SELECT_CITY', cityId: 'lujiang' }).state;
    await act(async () => root!.render(createElement(AutomationModal, { state: updatedState, close, onExecute: execute })));

    expect(host.querySelector('.automation-preview')).toBeNull();
    expect([...host.querySelectorAll('button')].some((button) => button.textContent?.includes('生成执行预览'))).toBe(true);
    expect(execute).not.toHaveBeenCalled();
  });

  it('loads older preferences with automatic history handling and saves the selected policy', async () => {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ preset: 'balanced', turns: 4 }));
    const state = createGameState('three-kingdoms-214', 'cao-wei', 918);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(AutomationModal, { state, close: vi.fn(), onExecute: vi.fn() })));
    const policy = host.querySelector<HTMLSelectElement>('[aria-label="自动推演的年度史事处理方式"]')!;

    expect(policy.value).toBe('automatic');
    const troopCap = host.querySelector<HTMLSelectElement>('[aria-label="自动方案单城集结上限"]')!;
    expect(troopCap.value).toBe('30000');
    await act(async () => {
      troopCap.value = '60000';
      troopCap.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(JSON.parse(localStorage.getItem(PREFERENCES_KEY)!).troopCap).toBe(60000);
    const reinforcement = [...host.querySelectorAll<HTMLLabelElement>('.automation-policy')]
      .find((label) => label.textContent?.includes('调兵支援'))!.querySelector<HTMLInputElement>('input')!;
    expect(reinforcement.checked).toBe(true);
    await act(async () => reinforcement.click());
    expect(JSON.parse(localStorage.getItem(PREFERENCES_KEY)!).reinforceFronts).toBe(false);
    const diplomacy = [...host.querySelectorAll<HTMLLabelElement>('.automation-policy')]
      .find((label) => label.textContent?.includes('经营外交'))!;
    expect(diplomacy.textContent).toContain('60%');
    const treatyPolicy = [...host.querySelectorAll<HTMLLabelElement>('.automation-policy')]
      .find((label) => label.textContent?.includes('为关键城池解约'))!.querySelector<HTMLInputElement>('input')!;
    expect(treatyPolicy.checked).toBe(false);
    await act(async () => treatyPolicy.click());
    expect(JSON.parse(localStorage.getItem(PREFERENCES_KEY)!).breakTreatiesForObjectives).toBe(true);
    expect([...policy.options].map((option) => option.value)).toEqual(['automatic', 'relief', 'mobilize', 'diplomacy', 'pause']);
    await act(async () => {
      policy.value = 'pause';
      policy.dispatchEvent(new Event('change', { bubbles: true }));
    });

    expect(JSON.parse(localStorage.getItem(PREFERENCES_KEY)!).historicalEventPolicy).toBe('pause');
  });

  it('persists a 96-season horizon and lets every planned turn be inspected with bounded rendering', async () => {
    vi.useFakeTimers();
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({
      ...automation.DEFAULT_AUTOMATION_OPTIONS,
      turns: 48,
      governors: false, construction: false, research: false, recruitGenerals: false,
      recruitTroops: false, reinforceFronts: false, diplomacy: false, expansion: false,
    }));
    const state = createGameState('three-kingdoms-214', 'cao-wei', 941);
    const execute = vi.fn();
    let commandIterationLookups = 0;
    let plannedActionCount = 0;
    const buildAutomationPlan = automation.buildAutomationPlanAsync;
    vi.spyOn(automation, 'buildAutomationPlanAsync').mockImplementation(async (...args) => {
      const plan = await buildAutomationPlan(...args);
      if (plan) {
        plannedActionCount = plan.commands.reduce((count, command) => count + Number(command.type !== 'END_TURN'), 0);
        plan.commands = new Proxy(plan.commands, {
          get(target, property, receiver) {
            if (property === Symbol.iterator) commandIterationLookups += 1;
            return Reflect.get(target, property, receiver);
          },
        });
      }
      return plan;
    });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(AutomationModal, { state, close: vi.fn(), onExecute: execute })));
    const horizon = host.querySelector<HTMLSelectElement>('.automation-toolbar select')!;
    expect(horizon.value).toBe('48');
    await act(async () => {
      horizon.value = '96';
      horizon.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(JSON.parse(localStorage.getItem(PREFERENCES_KEY)!).turns).toBe(96);

    const generate = [...host.querySelectorAll('button')].find((button) => button.textContent?.includes('生成执行预览'))!;
    await act(async () => generate.click());
    await act(async () => vi.runAllTimersAsync());
    const firstPage = [...host.querySelectorAll('.automation-turn>b')].map((heading) => heading.textContent);
    expect(firstPage).toHaveLength(6);
    expect(firstPage[0]).toBe('第 1 回合');
    expect(host.textContent).toContain('推进 96 季');
    expect(host.querySelector('.automation-preview-head')?.textContent).toContain(`${plannedActionCount} 项行动`);
    expect(host.querySelector('.automation-preview-end')?.textContent).toContain('238 年春');
    expect(commandIterationLookups).toBe(1);
    const previous = host.querySelector<HTMLButtonElement>('[aria-label="上一页预览"]')!;
    const next = host.querySelector<HTMLButtonElement>('[aria-label="下一页预览"]')!;
    const pages = host.querySelector<HTMLSelectElement>('[aria-label="选择预览回合范围"]')!;
    expect(previous.disabled).toBe(true);
    await act(async () => next.click());
    expect(host.querySelector('.automation-turn>b')?.textContent).toBe('第 7 回合');
    expect(host.querySelector('.automation-pagination [role="status"]')?.textContent).toContain('第 7–12 回合');

    const seenTurns: number[] = [];
    for (let page = 0; page < pages.options.length; page += 1) {
      await act(async () => {
        pages.value = String(page);
        pages.dispatchEvent(new Event('change', { bubbles: true }));
      });
      const headings = [...host!.querySelectorAll('.automation-turn>b')];
      expect(headings.length).toBeLessThanOrEqual(6);
      for (const heading of headings) seenTurns.push(Number(heading.textContent!.match(/\d+/)![0]));
    }
    expect(seenTurns).toEqual(Array.from({ length: 96 }, (_, index) => index + 1));
    expect(commandIterationLookups).toBe(1);
    expect(next.disabled).toBe(true);
    expect(previous.disabled).toBe(false);
    expect(execute).not.toHaveBeenCalled();
  });

  it('lets a campaign target be saved and disables destinations already under the player banner', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 954);
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ ...automation.DEFAULT_AUTOMATION_OPTIONS, expansionTargetCityId: 'beihai' }));
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(AutomationModal, { state, close: vi.fn(), onExecute: vi.fn() })));
    const target = host!.querySelector<HTMLSelectElement>('[aria-label="自动扩张的指定目标城池"]')!;
    expect(target.value).toBe('beihai');
    expect(target.querySelector<HTMLOptionElement>('option[value="beihai"]')!.textContent).toContain('北海');
    expect(target.querySelector<HTMLOptionElement>('option[value="luoyang"]')!.disabled).toBe(true);
    expect(target.querySelector<HTMLOptionElement>('option[value=""]')!.textContent).toContain('按当前方略择城');
    const alternative = [...target.options].find((option) => option.value && option.value !== 'beihai' && !option.disabled)!;
    await act(async () => {
      target.value = alternative.value;
      target.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(JSON.parse(localStorage.getItem('qunxiong-zhi:automation')!).expansionTargetCityId).toBe(alternative.value);
    const expansion = [...host!.querySelectorAll<HTMLLabelElement>('.automation-policy')]
      .find((label) => label.textContent?.includes('自动扩张'))!
      .querySelector<HTMLInputElement>('input')!;
    await act(async () => expansion.click());
    expect(target.disabled).toBe(true);
  });

  it('keeps a saved attack target while stewardship can still preview domestic orders', async () => {
    vi.useFakeTimers();
    const state = createGameState('three-kingdoms-214', 'cao-wei', 941);
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({
      ...automation.DEFAULT_AUTOMATION_OPTIONS, turns: 1, expansionTargetCityId: 'luoyang', breakTreatiesForObjectives: true,
      governors: false, research: false, recruitGenerals: false, recruitTroops: false, reinforceFronts: false,
    }));
    const execute = vi.fn();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(AutomationModal, { state, close: vi.fn(), onExecute: execute })));

    const target = host.querySelector<HTMLSelectElement>('[aria-label="自动扩张的指定目标城池"]')!;
    const targetHint = () => document.getElementById(target.getAttribute('aria-describedby') ?? '')?.textContent;
    const risk = host.querySelector<HTMLInputElement>('input[name="automation-expansion-risk"]')!;
    const treaty = [...host.querySelectorAll<HTMLLabelElement>('.automation-policy')]
      .find((label) => label.textContent?.includes('为关键城池解约'))!.querySelector('input')!;
    expect(target.value).toBe('luoyang');
    expect(targetHint()).toContain('洛阳」已占领');
    await act(async () => host!.querySelector<HTMLInputElement>('input[value="stewardship"]')!.click());

    expect(target.disabled).toBe(true);
    expect(targetHint()).toContain('休养生息');
    expect(risk.matches(':disabled')).toBe(true);
    expect(treaty.disabled).toBe(true);
    expect(JSON.parse(localStorage.getItem(PREFERENCES_KEY)!)).toMatchObject({
      expansion: true, expansionTargetCityId: 'luoyang', breakTreatiesForObjectives: true,
    });
    await act(async () => host!.querySelector<HTMLButtonElement>('.automation-actions .button-gold')!.click());
    await act(async () => vi.runAllTimersAsync());
    expect(host.querySelector('.automation-preview-head')?.textContent).toContain('推进 1 季');
    expect(host.querySelector('.automation-turn-list')?.textContent).toContain('建设');
    expect(host.querySelector<HTMLButtonElement>('.automation-actions .button-gold')?.disabled).toBe(false);
    expect(execute).not.toHaveBeenCalled();

    await act(async () => host!.querySelector<HTMLInputElement>('input[value="balanced"]')!.click());
    expect(target.disabled).toBe(false);
    expect(target.value).toBe('luoyang');
    expect(risk.matches(':disabled')).toBe(false);
    expect(treaty.disabled).toBe(false);
    expect(treaty.checked).toBe(true);
    expect(host.querySelector('.automation-preview')).toBeNull();
  });

  it('shows reinforcement routes and executes the same movement and battle that were previewed', async () => {
    vi.useFakeTimers();
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({
      ...automation.DEFAULT_AUTOMATION_OPTIONS,
      turns: 1, preset: 'unification',
      governors: false, construction: false, research: false, recruitGenerals: false,
      recruitTroops: false, diplomacy: false, reinforceFronts: true, expansion: true,
    }));
    const state = createGameState('three-kingdoms-214', 'cao-wei', 941);
    for (const city of Object.values(state.cities)) {
      city.owner = state.playerFaction;
      city.troops = 100;
      city.morale = 100;
      city.fort = 0;
    }
    state.cities.hanzhong.owner = 'zhang-lu';
    state.cities.changan.troops = 20000;
    const close = vi.fn();
    let finalState = state;
    const execute = vi.fn(async (commands: GameCommand[], onProgress: (applied: number, total: number) => void, signal: AbortSignal) => {
      const result = await automation.executeAutomationCommands(state, commands, signal,
        (checkpoint, applied, total) => { finalState = checkpoint; onProgress(applied, total); }, async () => undefined);
      return { applied: result.applied, error: result.error };
    });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(AutomationModal, { state, close, onExecute: execute })));
    const generate = [...host.querySelectorAll('button')].find((button) => button.textContent?.includes('生成执行预览'))!;
    await act(async () => generate.click());
    await act(async () => vi.runAllTimersAsync());
    expect(host.querySelector('.automation-metrics')?.textContent).toContain('1 次调兵支援');
    expect(host.querySelector('.automation-turn-list')?.textContent).toMatch(/调兵支援：长安 → 天水.*人/);
    expect(host.querySelector('.automation-actions .button-gold')?.textContent).toBe('执行本季方案');
    expect(execute).not.toHaveBeenCalled();
    await act(async () => host!.querySelector<HTMLButtonElement>('.automation-actions .button-gold')!.click());
    expect(execute).toHaveBeenCalledOnce();
    expect(finalState.cities.hanzhong.owner).toBe(state.playerFaction);
    expect(finalState.outcome).toBe('victory');
    expect(close).toHaveBeenCalledOnce();
  });

  it('keeps the resource comparison baseline fixed while execution updates the current campaign', async () => {
    vi.useFakeTimers();
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({
      ...automation.DEFAULT_AUTOMATION_OPTIONS, turns: 1,
      governors: false, research: false, recruitGenerals: false, construction: false,
      recruitTroops: false, reinforceFronts: false, diplomacy: false, expansion: false,
    }));
    const state = createGameState('three-kingdoms-214', 'cao-wei', 919);
    const close = vi.fn();
    const execute = vi.fn((commands: GameCommand[], onProgress: (applied: number, total: number) => void, signal: AbortSignal) => {
      const current = commands.reduce((previous, command) => executeCommand(previous, command).state, state);
      root!.render(createElement(AutomationModal, { state: current, close, onExecute: execute }));
      onProgress(commands.length, commands.length);
      return new Promise<{ applied: number; error?: string }>((resolve) => {
        signal.addEventListener('abort', () => resolve({ applied: commands.length, error: '停止' }), { once: true });
      });
    });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(AutomationModal, { state, close, onExecute: execute })));
    const generate = [...host.querySelectorAll('button')].find((button) => button.textContent?.includes('生成执行预览'))!;
    await act(async () => generate.click());
    await act(async () => vi.runAllTimersAsync());
    const comparison = host.querySelector('.automation-impact')!.textContent;
    expect(comparison).toContain('1,650');
    expect(host.querySelector('.automation-advice')?.textContent).toContain('关闭自动扩张');
    await act(async () => host!.querySelector<HTMLButtonElement>('.automation-actions .button-gold')!.click());
    expect(execute).toHaveBeenCalledOnce();
    expect(host.querySelector('.automation-impact')!.textContent).toBe(comparison);
    expect(host.querySelector('.automation-current')?.textContent).toContain('214 年夏');
    const stop = [...host.querySelectorAll('button')].find((button) => button.textContent?.includes('停止推演'))!;
    await act(async () => stop.click());
  });

  it('invalidates a previous preview when a named scheme is applied without running any commands', async () => {
    vi.useFakeTimers();
    const state = createGameState('three-kingdoms-214', 'cao-wei', 921);
    const execute = vi.fn();
    writeAutomationLibrary([{ id: 'defense', name: '三年守边', options: {
      ...automation.DEFAULT_AUTOMATION_OPTIONS, preset: 'defense', turns: 12, foodReserve: 1800,
      troopCap: 60000, expansion: false, historicalEventPolicy: 'pause',
    } }]);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(AutomationModal, { state, close: vi.fn(), onExecute: execute })));
    const generate = [...host.querySelectorAll('button')].find((button) => button.textContent?.includes('生成执行预览'))!;
    await act(async () => generate.click());
    await act(async () => vi.runAllTimersAsync());
    expect(host.querySelector('.automation-preview')).not.toBeNull();
    const picker = host.querySelector<HTMLSelectElement>('[aria-label="选择已存方略"]')!;
    await act(async () => {
      picker.value = 'defense';
      picker.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => [...host!.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent === '套用方略')!.click());
    expect(host.querySelector('.automation-preview')).toBeNull();
    expect(host.querySelector('.automation-library [role="status"]')?.textContent).toContain('已套用');
    expect(host.querySelector('.automation-footer [role="status"]')?.textContent).toBe('');
    expect(host.querySelector<HTMLSelectElement>('.automation-toolbar select')!.value).toBe('12');
    expect(host.querySelector<HTMLSelectElement>('[aria-label="自动方案单城集结上限"]')!.value).toBe('60000');
    expect(host.querySelector<HTMLSelectElement>('[aria-label="自动推演的年度史事处理方式"]')!.value).toBe('pause');
    expect(host.querySelector<HTMLInputElement>('[name="automation-preset"][value="defense"]')!.checked).toBe(true);
    expect(execute).not.toHaveBeenCalled();
  });

  it('applies one-click classic automation templates cleanly', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 922);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(AutomationModal, { state, close: vi.fn(), onExecute: vi.fn() })));

    const templateBtn = [...host.querySelectorAll<HTMLButtonElement>('.automation-templates button')]
      .find((button) => button.textContent === '火攻破城流')!;
    await act(async () => templateBtn.click());

    expect(host.querySelector('.automation-footer [role="status"]')?.textContent).toContain('火攻破城流');
    expect(host.querySelector<HTMLSelectElement>('.automation-toolbar select')!.value).toBe('24');
    expect(host.querySelector<HTMLSelectElement>('[aria-label="自动方案单城集结上限"]')!.value).toBe('60000');

    const pukBtn = [...host.querySelectorAll<HTMLButtonElement>('.automation-templates button')]
      .find((button) => button.textContent === '威力加强霸业流')!;
    await act(async () => pukBtn.click());
    expect(host.querySelector('.automation-footer [role="status"]')?.textContent).toContain('威力加强霸业流');
  });
});
