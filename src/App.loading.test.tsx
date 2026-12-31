import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_AUTOMATION_OPTIONS, type AutomationOptions } from './engine/automation';
import { createGameState, executeCommand } from './engine/engine';
import * as engine from './engine/engine';
import { SCENARIOS } from './data/content';
import * as storage from './engine/storage';
import type { GameState } from './engine/types';
import App from './App';

vi.mock('./engine/storage', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  loadGame: vi.fn(),
  listSaves: vi.fn(),
  saveGame: vi.fn(async () => undefined),
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((fulfilled, rejected) => { resolve = fulfilled; reject = rejected; });
  return { promise, resolve, reject };
}

describe('campaign loading concurrency', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    localStorage.clear();
    root = undefined;
    host = undefined;
  });

  const savedCampaign = (turn: number) => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 941);
    state.turn = turn;
    state.year = 214 + Math.floor((turn - 1) / 4);
    return state;
  };

  function savedBattle() {
    const state = createGameState('three-kingdoms-214', 'sun-wu', 941);
    state.cities.lujiang.troops = 6000;
    state.cities.shouchun.troops = 5000;
    const started = executeCommand(state, {
      type: 'START_ATTACK', fromId: 'lujiang', toId: 'shouchun', amount: 3000,
      commanderId: state.factions['sun-wu'].roster[0],
    });
    if (started.error) throw new Error(started.error);
    const battle = executeCommand(started.state, { type: 'BATTLE_PAUSE' });
    if (battle.error) throw new Error(battle.error);
    battle.state.battle!.paused = false;
    return battle.state;
  }

  async function mount(saved: GameState | null = null) {
    vi.mocked(storage.loadGame).mockResolvedValueOnce(saved);
    vi.mocked(storage.listSaves).mockResolvedValue([
      { slot: 'slot-1', updatedAt: 1, turn: 33, year: 222, faction: 'cao-wei', scenario: '三分天下' },
      { slot: 'slot-2', updatedAt: 2, turn: 49, year: 226, faction: 'cao-wei', scenario: '三分天下' },
    ]);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(App)));
  }

  function button(label: string) {
    return [...host!.querySelectorAll<HTMLButtonElement>('button')].find((item) => item.textContent?.trim() === label)!;
  }

  async function beginCampaign() {
    await act(async () => host!.querySelector<HTMLButtonElement>('[aria-label="开始新战役"]')!.click());
    await act(async () => button('开始征途 →').click());
  }

  async function previewAutomation(options: Partial<AutomationOptions> = {}) {
    localStorage.setItem('qunxiong-zhi:automation', JSON.stringify({ ...DEFAULT_AUTOMATION_OPTIONS, ...options }));
    await act(async () => host!.querySelector<HTMLButtonElement>('[aria-label="自动方案"]')!.click());
    await act(async () => button('生成执行预览').click());
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    const execute = host!.querySelector<HTMLButtonElement>('.automation-actions .button-gold')!;
    expect(execute.disabled).toBe(false);
    return execute;
  }

  it('discards a delayed slot load after its dialog is closed and a new campaign starts', async () => {
    await mount();
    const pending = deferred<GameState | null>();
    vi.mocked(storage.loadGame).mockImplementationOnce(() => pending.promise);
    await act(async () => button('存档管理').click());
    await act(async () => host!.querySelector<HTMLButtonElement>('.save-slot button')!.click());
    expect(storage.loadGame).toHaveBeenLastCalledWith('slot-1');
    await act(async () => host!.querySelector<HTMLButtonElement>('.modal-close')!.click());
    await beginCampaign();
    expect(host!.querySelector('.date-turn')?.textContent).toBe('第 1 回合');
    const writesBefore = vi.mocked(storage.saveGame).mock.calls.length;

    await act(async () => pending.resolve(savedCampaign(33)));

    expect(host!.querySelector('.date-turn')?.textContent).toBe('第 1 回合');
    expect(storage.saveGame).toHaveBeenCalledTimes(writesBefore);
    expect(vi.mocked(storage.saveGame).mock.calls.at(-1)?.[0].turn).toBe(1);
  });

  it('keeps scenario selection cards within the button content model', async () => {
    await mount();
    await act(async () => host!.querySelector<HTMLButtonElement>('.top-actions [aria-label="开始新战役"]')!.click());

    const cards = [...host!.querySelectorAll<HTMLButtonElement>('.scenario-card')];
    expect(cards).toHaveLength(SCENARIOS.length);
    for (const card of cards) {
      expect(card.querySelectorAll('div, p, button, section, article')).toHaveLength(0);
      expect(card.querySelector('.scenario-copy')?.tagName).toBe('SPAN');
      expect(card.querySelector('.scenario-description')?.tagName).toBe('SPAN');
      expect(card.querySelector('.scenario-copy b')?.textContent).toBeTruthy();
    }
  });

  it.each([
    { save: null, label: '开始新战役', context: 'without a saved campaign' },
    { save: savedCampaign(1), label: '继续上次战局', context: 'with a saved campaign' },
  ])('names the primary home action $context', async ({ save, label }) => {
    await mount(save);

    expect(host!.querySelector<HTMLButtonElement>('.hero-actions .button-gold')?.getAttribute('aria-label'))
      .toBe(label);
  });

  it('selects a map city without cloning the campaign or recalculating the economy', async () => {
    const state = savedCampaign(1);
    const originalCityId = state.selectedCityId;
    await mount(state);
    await act(async () => host!.querySelector<HTMLButtonElement>('.hero-actions .button')!.click());

    const clone = vi.spyOn(globalThis, 'structuredClone');
    const economy = vi.spyOn(engine, 'getFactionEconomy');
    const countAvailable = vi.spyOn(engine, 'getAvailableGeneralCount');
    const mapCity = host!.querySelector<SVGGElement>('#map-city-changan')!;

    await act(async () => mapCity.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    expect(mapCity.getAttribute('aria-pressed')).toBe('true');
    expect(state.selectedCityId).toBe(originalCityId);
    expect(clone).not.toHaveBeenCalled();
    expect(economy).not.toHaveBeenCalled();
    expect(countAvailable).not.toHaveBeenCalled();

    await act(async () => mapCity.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(clone).not.toHaveBeenCalled();
    expect(economy).not.toHaveBeenCalled();
    expect(countAvailable).not.toHaveBeenCalled();
  });

  it('reports each successful cheat in the dialog without an extra toast', async () => {
    const state = savedCampaign(1);
    const startingGold = state.factions[state.playerFaction].gold;
    const amount = 10_000;
    const message = `增加 ${amount.toLocaleString()} 金。`;
    await mount(state);
    await act(async () => host!.querySelector<HTMLButtonElement>('.hero-actions .button')!.click());
    await act(async () => host!.querySelector<HTMLButtonElement>('[aria-label="秘籍工具"]')!.click());

    const dialog = host!.querySelector<HTMLElement>('[role="dialog"]')!;
    const initialStatus = dialog.querySelector<HTMLElement>('[role="status"]')!;
    expect(initialStatus.textContent).toBe('');

    const addGold = button('增加金钱');
    await act(async () => addGold.click());
    const status = dialog.querySelector<HTMLElement>('[role="status"]')!;
    expect(status.textContent).toBe(message);
    expect(dialog.querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(host!.querySelector('.toast-notice')).toBeNull();
    const firstMessage = status.firstElementChild;

    await act(async () => addGold.click());
    expect([...dialog.querySelectorAll('[role="status"]')]).toEqual([status]);
    expect(status.textContent).toBe(message);
    expect(status.firstElementChild).not.toBe(firstMessage);
    expect(host!.querySelector('.toast-notice')).toBeNull();
    expect(host!.querySelector('.resource-item b')?.textContent).toBe((startingGold + amount * 2).toLocaleString());
  });

  it('keeps accessibility settings in sync across the landing page, campaign, and reload', async () => {
    await mount();
    await act(async () => button('设置').click());

    const setting = (label: string) =>
      host!.querySelector<HTMLButtonElement>(`[role="switch"][aria-label="${label}"]`)!;

    await act(async () => {
      setting('界面音效').click();
      setting('始终减少动效').click();
      setting('高对比度').click();
      setting('大字模式').click();
    });

    expect(setting('界面音效').getAttribute('aria-checked')).toBe('false');
    expect(setting('始终减少动效').getAttribute('aria-checked')).toBe('true');
    expect(setting('高对比度').getAttribute('aria-checked')).toBe('true');
    expect(setting('大字模式').getAttribute('aria-checked')).toBe('true');
    expect(document.documentElement.classList.contains('reduced-motion')).toBe(true);
    expect(document.documentElement.classList.contains('high-contrast')).toBe(true);
    expect(document.documentElement.classList.contains('large-text')).toBe(true);
    expect(JSON.parse(localStorage.getItem('qunxiong-zhi:settings')!)).toEqual({
      sound: false, reducedMotion: true, highContrast: true, largeText: true,
    });

    await act(async () => host!.querySelector<HTMLButtonElement>('.modal-close')!.click());
    await beginCampaign();
    await act(async () => host!.querySelector<HTMLButtonElement>('.topbar-buttons [aria-label="设置"]')!.click());

    expect(setting('界面音效').getAttribute('aria-checked')).toBe('false');
    expect(setting('始终减少动效').getAttribute('aria-checked')).toBe('true');
    expect(setting('高对比度').getAttribute('aria-checked')).toBe('true');
    expect(setting('大字模式').getAttribute('aria-checked')).toBe('true');

    await act(async () => {
      setting('界面音效').click();
      setting('始终减少动效').click();
      setting('高对比度').click();
    });

    expect(document.documentElement.classList.contains('reduced-motion')).toBe(false);
    expect(document.documentElement.classList.contains('high-contrast')).toBe(false);
    expect(document.documentElement.classList.contains('large-text')).toBe(true);
    await act(async () => host!.querySelector<HTMLButtonElement>('.modal-close')!.click());
    await act(async () => host!.querySelector<HTMLButtonElement>('[aria-label="返回主菜单"]')!.click());
    await act(async () => button('设置').click());

    expect(setting('界面音效').getAttribute('aria-checked')).toBe('true');
    expect(setting('始终减少动效').getAttribute('aria-checked')).toBe('false');
    expect(setting('高对比度').getAttribute('aria-checked')).toBe('false');
    expect(setting('大字模式').getAttribute('aria-checked')).toBe('true');
    expect(JSON.parse(localStorage.getItem('qunxiong-zhi:settings')!)).toEqual({
      sound: true, reducedMotion: false, highContrast: false, largeText: true,
    });

    await act(async () => { root!.unmount(); });
    vi.mocked(storage.loadGame).mockResolvedValueOnce(null);
    root = createRoot(host!);
    await act(async () => root!.render(createElement(App)));
    expect(document.documentElement.classList.contains('large-text')).toBe(true);
    await act(async () => button('设置').click());

    expect(setting('界面音效').getAttribute('aria-checked')).toBe('true');
    expect(setting('始终减少动效').getAttribute('aria-checked')).toBe('false');
    expect(setting('高对比度').getAttribute('aria-checked')).toBe('false');
    expect(setting('大字模式').getAttribute('aria-checked')).toBe('true');
  });

  it('keeps the most recent slot request when an older response arrives later', async () => {
    await mount();
    const older = deferred<GameState | null>();
    const latest = deferred<GameState | null>();
    vi.mocked(storage.loadGame).mockImplementationOnce(() => older.promise).mockImplementationOnce(() => latest.promise);
    await act(async () => button('存档管理').click());
    const loads = [...host!.querySelectorAll<HTMLButtonElement>('.save-slot button')];
    await act(async () => loads[0].click());
    await act(async () => loads[1].click());
    await act(async () => latest.resolve(savedCampaign(49)));
    expect(host!.querySelector('.date-turn')?.textContent).toBe('第 49 回合');
    const writesBefore = vi.mocked(storage.saveGame).mock.calls.length;

    await act(async () => older.resolve(savedCampaign(33)));

    expect(host!.querySelector('.date-turn')?.textContent).toBe('第 49 回合');
    expect(storage.saveGame).toHaveBeenCalledTimes(writesBefore);
  });

  it('ignores errors from a superseded load request', async () => {
    await mount();
    const older = deferred<GameState | null>();
    vi.mocked(storage.loadGame).mockImplementationOnce(() => older.promise).mockResolvedValueOnce(savedCampaign(49));
    await act(async () => button('存档管理').click());
    const loads = [...host!.querySelectorAll<HTMLButtonElement>('.save-slot button')];
    await act(async () => loads[0].click());
    await act(async () => loads[1].click());
    await act(async () => older.reject(new Error('过期的读档错误')));

    expect(host!.querySelector('.date-turn')?.textContent).toBe('第 49 回合');
    expect(host!.textContent).not.toContain('过期的读档错误');
  });

  it('ignores a delayed imported file after a new campaign activates', async () => {
    await mount();
    const pending = deferred<string>();
    const file = { name: 'old-save.json', text: () => pending.promise } as File;
    const input = host!.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));
    await beginCampaign();
    const writesBefore = vi.mocked(storage.saveGame).mock.calls.length;

    await act(async () => pending.resolve(storage.exportSave(savedCampaign(33))));

    expect(host!.querySelector('.date-turn')?.textContent).toBe('第 1 回合');
    expect(storage.saveGame).toHaveBeenCalledTimes(writesBefore);
    expect(window.confirm).not.toHaveBeenCalled();
    expect(host!.textContent).not.toContain('存档已导入');
  });

  it('shows a clear import error for malformed JSON without replacing the campaign', async () => {
    await mount(savedCampaign(12));
    await act(async () => host!.querySelector<HTMLButtonElement>('.hero-actions .button')!.click());
    await act(async () => host!.querySelector<HTMLButtonElement>('[aria-label="存档"]')!.click());
    const file = { name: 'broken.json', size: 9, text: async () => '{bad json' } as File;
    const input = host!.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });

    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));

    expect(host!.querySelector('.date-turn')?.textContent).toBe('第 12 回合');
    expect(host!.textContent).toContain('文件不是有效的 JSON 存档');
  });

  it('rejects an oversized import before reading it', async () => {
    await mount();
    const text = vi.fn(async () => storage.exportSave(savedCampaign(1)));
    const file = { name: 'large.json', size: 8 * 1024 * 1024 + 1, text } as unknown as File;
    const input = host!.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });

    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));

    expect(text).not.toHaveBeenCalled();
    expect(host!.textContent).toContain('不能超过 8 MB');
  });

  it('shows an accessible save-list error and clears it after a successful retry', async () => {
    await mount();
    vi.mocked(storage.listSaves).mockRejectedValueOnce(new Error('存储不可用'));
    await act(async () => button('存档管理').click());
    expect(host!.querySelector('[role="alert"]')?.textContent).toContain('存档读取失败');
    expect(host!.textContent).not.toContain('尚无存档');

    await act(async () => button('刷新').click());

    expect(host!.querySelector('[role="alert"]')).toBeNull();
    expect(host!.textContent).toContain('已刷新存档列表');
  });

  it('prevents saving over unknown slots until the in-game list can be refreshed', async () => {
    await mount(savedCampaign(12));
    await act(async () => host!.querySelector<HTMLButtonElement>('.hero-actions .button')!.click());
    vi.mocked(storage.listSaves).mockRejectedValue(new Error('存储不可用'));
    await act(async () => host!.querySelector<HTMLButtonElement>('[aria-label="存档"]')!.click());

    const saveButton = host!.querySelector<HTMLButtonElement>('[aria-label="保存至自动存档"]')!;
    expect(host!.querySelector('[role="alert"]')?.textContent).toContain('存档读取失败');
    expect(saveButton.disabled).toBe(true);

    vi.mocked(storage.listSaves).mockResolvedValue([
      { slot: 'slot-1', updatedAt: 1, turn: 33, year: 222, faction: 'cao-wei', scenario: '三分天下' },
    ]);
    await act(async () => button('重试读取').click());

    expect(host!.querySelector('[role="alert"]')).toBeNull();
    expect(saveButton.disabled).toBe(false);
  });

  it('shows only the save dialog while saving an ended campaign and restores the endgame afterward', async () => {
    const ended = savedCampaign(12);
    ended.phase = 'ended';
    ended.outcome = 'victory';
    await mount(ended);
    await act(async () => host!.querySelector<HTMLButtonElement>('.hero-actions .button')!.click());

    expect(host!.querySelector('.endgame-card')).not.toBeNull();
    expect(host!.querySelectorAll('[aria-modal="true"]')).toHaveLength(1);
    await act(async () => button('保存终局').click());

    expect(host!.querySelector('.endgame-card')).toBeNull();
    expect(host!.querySelector('.strategy-modal[aria-modal="true"]')).not.toBeNull();
    expect(host!.querySelectorAll('[aria-modal="true"]')).toHaveLength(1);
    const savesBefore = vi.mocked(storage.saveGame).mock.calls.length;
    await act(async () => host!.querySelector<HTMLButtonElement>('[aria-label="保存至自动存档"]')!.click());
    expect(vi.mocked(storage.saveGame).mock.calls.length).toBeGreaterThan(savesBefore);
    expect(vi.mocked(storage.saveGame).mock.calls.at(-1)).toEqual([ended, 'autosave']);
    await act(async () => host!.querySelector<HTMLButtonElement>('.modal-close')!.click());

    expect(host!.querySelector('.endgame-card')).not.toBeNull();
    expect(document.activeElement).toBe(host!.querySelector('.endgame-card'));
    expect(host!.querySelectorAll('[aria-modal="true"]')).toHaveLength(1);
  });

  it('hands a winning automation run off to the endgame dialog after execution finishes', async () => {
    vi.useFakeTimers();
    const state = savedCampaign(1);
    for (const city of Object.values(state.cities)) {
      city.owner = state.playerFaction;
      city.troops = 100;
      city.morale = 100;
      city.fort = 0;
    }
    state.cities.hanzhong.owner = 'zhang-lu';
    state.cities.changan.troops = 20000;
    await mount(state);
    await act(async () => host!.querySelector<HTMLButtonElement>('.hero-actions .button')!.click());
    const execute = await previewAutomation({
      turns: 1, governors: false, research: false, recruitGenerals: false, construction: false,
      recruitTroops: false,
    });
    expect(execute.textContent).toBe('执行本季方案');

    await act(async () => execute.click());

    expect(host!.querySelector('[aria-label="自动推演进度"]')).not.toBeNull();
    expect(host!.querySelector('.endgame-card')).toBeNull();
    expect(host!.querySelectorAll('[aria-modal="true"]')).toHaveLength(1);

    await act(async () => { await vi.advanceTimersByTimeAsync(50); });

    const endgame = host!.querySelector('.endgame-card');
    expect(endgame?.textContent).toContain('天下归一');
    expect(document.activeElement).toBe(endgame);
    expect(host!.querySelectorAll('[aria-modal="true"]')).toHaveLength(1);
    expect(vi.mocked(storage.saveGame).mock.calls.at(-1)?.[0]).toMatchObject({ phase: 'ended', outcome: 'victory' });
  });

  it('does not restore or save an obsolete automation checkpoint after a new campaign starts', async () => {
    vi.useFakeTimers();
    await mount(savedCampaign(1));
    await act(async () => host!.querySelector<HTMLButtonElement>('.hero-actions .button')!.click());
    const execute = await previewAutomation();
    await act(async () => execute.click());
    expect(host!.querySelector('.date-turn')?.textContent).toBe('第 2 回合');

    // Deliver navigation while the executor is waiting to continue from its checkpoint.
    await act(async () => button('新战役').click());
    await act(async () => button('开始征途 →').click());
    expect(host!.querySelector('.date-turn')?.textContent).toBe('第 1 回合');
    const writesBefore = vi.mocked(storage.saveGame).mock.calls.length;

    await act(async () => { await vi.advanceTimersByTimeAsync(50); });

    expect(host!.querySelector('.date-turn')?.textContent).toBe('第 1 回合');
    expect(storage.saveGame).toHaveBeenCalledTimes(writesBefore);
    expect(vi.mocked(storage.saveGame).mock.calls.at(-1)?.[0].turn).toBe(1);
  });

  it('keeps and saves the completed checkpoint when the player stops automation', async () => {
    vi.useFakeTimers();
    await mount(savedCampaign(1));
    await act(async () => host!.querySelector<HTMLButtonElement>('.hero-actions .button')!.click());
    const execute = await previewAutomation();
    await act(async () => execute.click());
    await act(async () => button('停止推演').click());

    await act(async () => { await vi.advanceTimersByTimeAsync(50); });

    expect(host!.querySelector('.date-turn')?.textContent).toBe('第 2 回合');
    expect(host!.querySelector('.automation-actions')?.parentElement?.textContent).toContain('自动推演已停止');
    expect(vi.mocked(storage.saveGame).mock.calls.at(-1)?.[0].turn).toBe(2);
  });

  it('coalesces queued auto-saves and keeps later writes moving during a slow save-list refresh', async () => {
    await mount();
    const firstSave = deferred<void>();
    const pendingList = deferred<Awaited<ReturnType<typeof storage.listSaves>>>();
    vi.mocked(storage.saveGame).mockImplementationOnce(() => firstSave.promise);

    await beginCampaign();
    const flushBackgroundWork = () => act(async () => {
      for (let step = 0; step < 8; step += 1) await Promise.resolve();
    });
    await flushBackgroundWork();
    expect(storage.saveGame).toHaveBeenCalledTimes(1);

    const finishTurn = async () => {
      await act(async () => host!.querySelector<HTMLButtonElement>('.end-turn')!.click());
      await act(async () => host!.querySelector<HTMLButtonElement>('#end-turn-confirmation button:last-child')!.click());
    };
    await finishTurn();
    await finishTurn();
    vi.mocked(storage.listSaves).mockImplementationOnce(() => pendingList.promise);

    await act(async () => {
      firstSave.resolve(undefined);
      await firstSave.promise;
      for (let step = 0; step < 12; step += 1) await Promise.resolve();
    });

    expect(vi.mocked(storage.saveGame).mock.calls.map(([state]) => state.turn)).toEqual([1, 3]);
    expect(storage.listSaves).toHaveBeenCalledTimes(2);

    await finishTurn();
    await flushBackgroundWork();

    expect(vi.mocked(storage.saveGame).mock.calls.map(([state]) => state.turn)).toEqual([1, 3, 4]);

    await act(async () => {
      pendingList.resolve([]);
      await pendingList.promise;
      for (let step = 0; step < 8; step += 1) await Promise.resolve();
    });
  });

  it('reports a failed auto-save once until a later save succeeds', async () => {
    vi.useFakeTimers();
    await mount();
    vi.mocked(storage.saveGame).mockRejectedValue(new Error('存储空间已满'));
    await beginCampaign();
    expect(host!.textContent).toContain('自动存档失败，请检查浏览器存储空间');
    await act(async () => { await vi.advanceTimersByTimeAsync(5400); });

    expect(host!.querySelector('.toast-notice')).toBeNull();
    expect(host!.querySelector('.save-indicator')?.textContent).toContain('自动存档失败');
  });

  it('honors and tracks the device motion preference during a saved battle', async () => {
    vi.useFakeTimers();
    const preference = new EventTarget() as MediaQueryList;
    Object.defineProperty(preference, 'matches', { configurable: true, value: true, writable: true });
    vi.stubGlobal('matchMedia', vi.fn(() => preference));
    const gradient = { addColorStop: vi.fn() };
    const canvasContext = {
      setTransform: vi.fn(),
      createLinearGradient: vi.fn(() => gradient),
      createRadialGradient: vi.fn(() => gradient),
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      drawImage: vi.fn(),
      stroke: vi.fn(),
      ellipse: vi.fn(),
      fill: vi.fn(),
      arc: vi.fn(),
      fillText: vi.fn(),
      setLineDash: vi.fn(),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(canvasContext as unknown as CanvasRenderingContext2D);

    await mount(savedBattle());
    await act(async () => host!.querySelector<HTMLButtonElement>('.hero-actions .button')!.click());
    expect(canvasContext.createLinearGradient).toHaveBeenCalledOnce();

    await act(async () => { await vi.advanceTimersByTimeAsync(620); });
    expect(canvasContext.createLinearGradient).toHaveBeenCalledOnce();
    expect(host!.querySelector('.battle-status')?.textContent).toContain('2 刻');

    Object.defineProperty(preference, 'matches', { configurable: true, value: false, writable: true });
    await act(async () => { preference.dispatchEvent(new Event('change')); });
    expect(canvasContext.createLinearGradient).toHaveBeenCalledOnce();
    expect(canvasContext.drawImage).toHaveBeenCalledTimes(2);

    await act(async () => { await vi.advanceTimersByTimeAsync(310); });
    expect(canvasContext.createLinearGradient).toHaveBeenCalledOnce();
    expect(canvasContext.drawImage).toHaveBeenCalledTimes(3);
    expect(host!.querySelector('.battle-status')?.textContent).toContain('3 刻');
  });

  it('opens cheat tools with F2 hotkey and exposes window.__SANGUO_CHEAT__ console bridge', async () => {
    const initial = savedCampaign(5);
    const goldBefore = initial.factions['cao-wei'].gold;
    await mount(initial);
    await act(async () => host!.querySelector<HTMLButtonElement>('.hero-actions .button')!.click());

    expect(window.__SANGUO_CHEAT__).toBeDefined();
    expect(window.__SANGUO_CHEAT__!.help().length).toBeGreaterThan(10);
    expect(window.__SANGUO_CHEAT__!.shareCode()).toMatch(/^QXZ1:/);

    for (const key of ['F2', '`']) {
      await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })));
      expect(host!.querySelector('[aria-label="秘籍增量"]')).not.toBeNull();
      expect(host!.querySelector('.cheat-hotkey')?.textContent).toContain('再按一次关闭');

      await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key, repeat: true, bubbles: true })));
      expect(host!.querySelector('[aria-label="秘籍增量"]')).not.toBeNull();

      await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })));
      expect(host!.querySelector('[aria-label="秘籍增量"]')).toBeNull();
    }

    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true })));
    expect(host!.querySelector('[aria-label="秘籍增量"]')).not.toBeNull();

    await act(async () => {
      expect(window.__SANGUO_CHEAT__!.gold(8888)).toBe(true);
    });
    expect((window.__SANGUO_CHEAT__!.state() as GameState).factions['cao-wei'].gold).toBe(goldBefore + 8888);

    await act(async () => root!.unmount());
    root = undefined;
    expect(window.__SANGUO_CHEAT__).toBeUndefined();
  });
});
