import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGameState, getCityIncome, getFactionEconomy } from '../engine/engine';
import type { GameState } from '../engine/types';
import { EconomyOverview } from './EconomyOverview';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const number = (value: number) => Math.round(value).toLocaleString('zh-CN');

describe('seasonal economy overview', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    root = undefined;
    host = undefined;
    vi.restoreAllMocks();
  });

  function campaign() {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    for (const city of Object.values(state.cities)) city.owner = null;
    Object.assign(state.cities.tianshui, {
      owner: state.playerFaction, troops: 1000, prosperity: 60, order: 72,
      development: 0, governorId: null,
      buildings: { farm: 0, market: 0, barracks: 0, wall: 0, academy: 0 },
    });
    Object.assign(state.factions[state.playerFaction], { gold: 1000, food: 2000 });
    state.factions[state.playerFaction].technology = { administration: 0, logistics: 0, warfare: 0 };
    state.campaignEffects = [];
    return state;
  }

  async function mount(state: GameState) {
    const callbacks = { onOpenCities: vi.fn(), onOpenAutomation: vi.fn() };
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(EconomyOverview, { economy: getFactionEconomy(state), ...callbacks })));
    return callbacks;
  }

  function stat(label: string) {
    const term = [...host!.querySelectorAll('dt')].find((candidate) => candidate.textContent === label);
    if (!term) throw new Error(`Missing economy term ${label}`);
    return term.nextElementSibling!.textContent;
  }

  it('shows seasonal income, army upkeep and the projected stock without changing the campaign', async () => {
    const state = campaign();
    const original = structuredClone(state);
    const cityIncome = getCityIncome(state, 'tianshui');
    const goldIncome = Math.round(cityIncome.gold);
    const foodIncome = Math.round(cityIncome.food);
    const upkeep = Math.ceil(state.cities.tianshui.troops * 0.024);
    await mount(state);

    expect(host!.querySelector('[aria-label="本季收支预估"]')).not.toBeNull();
    expect(host!.querySelector('.economy-status')?.textContent).toBe('本季收支充足');
    expect(host!.querySelector('.economy-stocks')?.textContent).toBe('现有库藏 1,000 金 · 2,000 粮');
    const ledger = host!.querySelector<HTMLDetailsElement>('.economy-ledger')!;
    expect(ledger.open).toBe(false);
    expect(ledger.querySelector('summary')?.textContent).toContain(`净粮 +${number(foodIncome - upkeep)}`);
    expect(ledger.querySelector('summary')?.textContent).toContain(`预计余 ${number(2000 + foodIncome - upkeep)} 粮`);
    expect(stat('金钱收入')).toBe(`+${number(goldIncome)} 金`);
    expect(stat('粮草收入')).toBe(`+${number(foodIncome)} 粮`);
    expect(stat('全军养兵')).toBe(`${number(upkeep)} 粮 / 季`);
    expect(stat('粮草净余')).toBe(`+${number(foodIncome - upkeep)} 粮 / 季`);
    expect(host!.querySelector('.economy-projection')?.textContent).toBe(`本次结算后预计余 ${number(1000 + goldIncome)} 金 · ${number(2000 + foodIncome - upkeep)} 粮`);
    expect(host!.querySelector('.economy-warning')).toBeNull();
    await act(async () => ledger.querySelector('summary')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(ledger.open).toBe(true);
    expect(state).toEqual(original);
  });

  it('distinguishes a sustainable current deficit from a shortage and explains the static reserve horizon', async () => {
    const state = campaign();
    state.cities.tianshui.troops = 60_000;
    const deficit = -getFactionEconomy(state).netFood;
    state.factions[state.playerFaction].food = deficit * 3 + 5;
    const original = structuredClone(state);
    await mount(state);

    expect(host!.querySelector('.economy-status')?.textContent).toBe('正在消耗储粮');
    expect(host!.querySelector('.economy-deficit')).not.toBeNull();
    expect(stat('粮草净余')).toBe(`−${number(deficit)} 粮 / 季`);
    expect(host!.querySelector('.economy-warning')?.textContent).toContain('储粮可完整支付 3 季净支出');
    expect(host!.querySelector('[role="status"]')).toBeNull();
    expect(host!.textContent).toContain('未计繁荣增长和史事增益到期');
    expect(state).toEqual(original);
  });

  it('announces a real seasonal shortage with its morale and order consequences', async () => {
    const state = campaign();
    state.cities.tianshui.troops = 60_000;
    state.factions[state.playerFaction].food = 0;
    const original = structuredClone(state);
    await mount(state);

    expect(host!.querySelector('.economy-status')?.textContent).toBe('本季将缺粮');
    expect(host!.querySelector('.economy-shortage')).not.toBeNull();
    expect(host!.querySelector('[role="status"]')?.textContent).toContain('军心 −12、民心 −7');
    expect(host!.querySelector('.economy-ledger')?.hasAttribute('open')).toBe(false);
    expect(host!.querySelector('.economy-ledger summary')?.textContent).toContain('净粮 −');
    expect(host!.querySelector('[role="status"]')?.textContent).toContain('建设农田、研究后勤');
    expect(host!.querySelector('.economy-projection')?.textContent).toContain('0 粮');
    expect(host!.textContent).not.toContain('储粮可完整支付');
    expect(state).toEqual(original);
  });

  it('includes remaining historical food income and explains the scope of its estimate', async () => {
    const state = campaign();
    state.campaignEffects = [{
      id: 'food-convoy', sourceEventId: 'convoy', title: '粮道转运', description: '粮草转运中。',
      factionId: state.playerFaction, remainingSeasons: 1, kind: 'food-income', amount: 120, cityIds: [],
    }];
    const original = structuredClone(state);
    const income = getCityIncome(state, 'tianshui').food;
    await mount(state);

    expect(stat('城池粮草产出')).toBe(`${number(income)} 粮`);
    expect(stat('史事粮道增益')).toBe('120 粮');
    expect(stat('粮草收入')).toBe(`+${number(income + 120)} 粮`);
    expect(stat('计入养兵')).toBe('1,000 人 · 1 城');
    expect(host!.querySelector('.economy-details summary')?.textContent).toBe('查看收支明细与估算口径');
    expect(host!.textContent).toContain('后续军令、史事抉择与 AI 战事会改变结果');
    expect(state).toEqual(original);
  });

  it('opens city production and automation through their respective actions', async () => {
    const state = campaign();
    const original = structuredClone(state);
    const callbacks = await mount(state);
    const buttons = [...host!.querySelectorAll<HTMLButtonElement>('.economy-actions button')];
    await act(async () => buttons.find((button) => button.textContent === '查看城池产出')!.click());
    expect(callbacks.onOpenCities).toHaveBeenCalledTimes(1);
    expect(callbacks.onOpenAutomation).not.toHaveBeenCalled();
    await act(async () => buttons.find((button) => button.textContent === '配置自动方案')!.click());
    expect(callbacks.onOpenAutomation).toHaveBeenCalledTimes(1);
    expect(callbacks.onOpenCities).toHaveBeenCalledTimes(1);
    expect(state).toEqual(original);
  });

  it('replaces a previous shortage warning when an updated economy can fund its army', async () => {
    const state = campaign();
    state.cities.tianshui.troops = 60_000;
    state.factions[state.playerFaction].food = 0;
    const callbacks = await mount(state);
    expect(host!.querySelector('[role="status"]')).not.toBeNull();

    const updated = structuredClone(state);
    updated.cities.tianshui.troops = 1000;
    updated.factions[updated.playerFaction].food = 100;
    const originalUpdated = structuredClone(updated);
    await act(async () => root!.render(createElement(EconomyOverview, { economy: getFactionEconomy(updated), ...callbacks })));

    expect(host!.querySelector('.economy-status')?.textContent).toBe('本季收支充足');
    expect(host!.querySelector('[role="status"]')).toBeNull();
    expect(host!.querySelector('.economy-shortage')).toBeNull();
    expect(host!.querySelector('.economy-warning')).toBeNull();
    expect(host!.querySelector('.economy-projection')?.textContent).toContain(`${number(getFactionEconomy(updated).projectedFood)} 粮`);
    expect(updated).toEqual(originalUpdated);
  });
});
