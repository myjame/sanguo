import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CITIES, FACTIONS } from '../data/content';
import { createGameState, getCityIncome } from '../engine/engine';
import * as cityOverviewEngine from '../engine/city-overview';
import type { GameState } from '../engine/types';
import { CityOverviewModal } from './CityOverviewModal';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('city overview modal', () => {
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
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1928);
    for (const city of Object.values(state.cities)) {
      if (city.owner === state.playerFaction) city.order = 80;
    }
    state.cities.beiping.order = 59;
    state.cities.ji.order = 60;
    state.cities.xiangyang.order = 10;
    state.cities.changan.owner = null;
    return state;
  }

  async function mount(state: GameState, onSelect = vi.fn(() => true), close = vi.fn()) {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(CityOverviewModal, { state, onSelect, close })));
    return { onSelect, close };
  }

  function ids() {
    return [...host!.querySelectorAll<HTMLElement>('[data-city-id]')].map((entry) => entry.dataset.cityId!);
  }

  async function select(label: string, value: string) {
    const input = host!.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
    await act(async () => {
      input.value = value;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }

  async function search(value: string) {
    const input = host!.querySelector<HTMLInputElement>('input[type="search"]')!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  function button(label: string) {
    const found = [...host!.querySelectorAll<HTMLButtonElement>('button')]
      .find((candidate) => candidate.textContent === label || candidate.getAttribute('aria-label') === label);
    if (!found) throw new Error(`Missing overview button ${label}`);
    return found;
  }

  function stat(scope: Element, label: string) {
    const term = [...scope.querySelectorAll('dt')].find((candidate) => candidate.textContent === label)!;
    return term.nextElementSibling!.textContent;
  }

  it('opens with owned cities and shows live city income and the complete faction income total', async () => {
    const state = campaign();
    state.cities.beiping.buildings.market = 3;
    state.cities.beiping.buildings.farm = 2;
    state.factions[state.playerFaction].technology.administration = 2;
    const original = structuredClone(state);
    const owned = Object.values(state.cities).filter((city) => city.owner === state.playerFaction);
    const income = getCityIncome(state, 'beiping');
    const total = owned.reduce((sum, city) => {
      const cityIncome = getCityIncome(state, city.id);
      return { gold: sum.gold + cityIncome.gold, food: sum.food + cityIncome.food };
    }, { gold: 0, food: 0 });
    await mount(state);

    expect([...ids()].sort()).toEqual(owned.map((city) => city.id).sort());
    const summary = host!.querySelector('[aria-label="己方城池概况"]')!;
    expect(stat(summary, '控制城池')).toBe(`${owned.length} 座`);
    expect(stat(summary, '低民心')).toBe('1 座');
    expect(stat(summary, '每季产出')).toBe(`${Math.round(total.gold).toLocaleString('zh-CN')} 金${Math.round(total.food).toLocaleString('zh-CN')} 粮`);
    const city = host!.querySelector('[data-city-id="beiping"]')!;
    expect(stat(city, '每季金钱')).toBe(`${Math.floor(income.gold).toLocaleString('zh-CN')} 金`);
    expect(stat(city, '每季粮草')).toBe(`${Math.floor(income.food).toLocaleString('zh-CN')} 粮`);
    expect(city.textContent).toContain('民心待安抚');
    expect(host!.textContent).toContain('军队养兵与史事增益另行结算');
    expect(state).toEqual(original);
  });

  it('reuses the city summary while search, filters, and sorting change', async () => {
    const state = campaign();
    const buildEntries = vi.spyOn(cityOverviewEngine, 'getCityOverview');
    await mount(state);

    const entries = buildEntries.mock.results[0].value;
    const filterEntries = vi.spyOn(entries, 'filter');
    const reduceEntries = vi.spyOn(entries, 'reduce');
    const summary = host!.querySelector('[aria-label="己方城池概况"]')!;
    const initialSummary = summary.textContent;

    await search('北平');
    await select('城池排序方式', 'troops-desc');
    await select('城池筛选范围', 'low-order');

    expect(buildEntries).toHaveBeenCalledOnce();
    expect(filterEntries).toHaveBeenCalledTimes(3);
    expect(reduceEntries).not.toHaveBeenCalled();
    expect(summary.textContent).toBe(initialSummary);
    expect(ids()).toEqual(['beiping']);
  });

  it('combines search with ownership and low-order filters without changing the campaign', async () => {
    const state = campaign();
    const original = structuredClone(state);
    await mount(state);

    await search('  北平 ');
    expect(ids()).toEqual(['beiping']);
    await search('幽州');
    expect(ids().sort()).toEqual(['beiping', 'ji']);
    await search('');
    await select('城池筛选范围', 'low-order');
    expect(ids()).toEqual(['beiping']);
    await select('城池筛选范围', 'foreign');
    expect(ids().every((id) => state.cities[id].owner !== state.playerFaction)).toBe(true);
    expect(ids()).toContain('changan');
    await search('中立');
    expect(ids()).toEqual(['changan']);
    expect(host!.querySelector('[data-city-id="changan"]')?.textContent).toContain('中立城池');
    await select('城池筛选范围', 'all');
    await search(FACTIONS.find((faction) => faction.id === state.playerFaction)!.name);
    expect(ids().length).toBeGreaterThan(0);
    expect(ids().every((id) => state.cities[id].owner === state.playerFaction)).toBe(true);
    expect(state).toEqual(original);
  });

  it('shows only hostile owned frontiers and updates the displayed order from sorting controls', async () => {
    const state = campaign();
    state.cities.wan.owner = state.playerFaction;
    state.cities.xiangyang.owner = 'shu-han';
    state.cities.shangyong.owner = 'zhang-lu';
    state.cities.runan.owner = null;
    state.cities.beiping.troops = 98000;
    state.cities.ji.troops = 65000;
    state.factions[state.playerFaction].treaties['zhang-lu'] = ['ceasefire'];
    state.factions['zhang-lu'].treaties[state.playerFaction] = ['ceasefire'];
    await mount(state);

    await select('城池排序方式', 'troops-desc');
    expect(ids().slice(0, 2)).toEqual(['beiping', 'ji']);
    await select('城池排序方式', 'order-asc');
    expect(ids()[0]).toBe('beiping');
    await select('城池筛选范围', 'frontier');
    expect(ids()).toContain('wan');
    expect(ids().every((id) => state.cities[id].owner === state.playerFaction)).toBe(true);
    expect(host!.querySelector('[data-city-id="wan"]')?.textContent).toContain('前线 · 1 处敌邻');
    expect(ids()).not.toContain('beiping');
    expect(ids()).not.toContain('xiangyang');
  });

  it('recovers from an empty search by clearing it and showing all cities', async () => {
    await mount(campaign());
    await select('城池筛选范围', 'low-order');
    await search('没有这座城');
    expect(ids()).toEqual([]);
    expect(host!.querySelector('[role="status"]')?.textContent).toBe(`找到 0 / ${CITIES.length} 座城池`);
    await act(async () => button('查看全部城池').click());

    expect(ids()).toHaveLength(CITIES.length);
    expect(host!.querySelector<HTMLInputElement>('input[type="search"]')?.value).toBe('');
    expect(host!.querySelector<HTMLSelectElement>('[aria-label="城池筛选范围"]')?.value).toBe('all');
    expect(host!.querySelector('[role="status"]')?.textContent).toBe(`找到 ${CITIES.length} / ${CITIES.length} 座城池`);
  });

  it('locates the requested city and closes only after the parent accepts the selection', async () => {
    const state = campaign();
    const original = structuredClone(state);
    const onSelect = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
    const close = vi.fn();
    await mount(state, onSelect, close);
    await select('城池筛选范围', 'foreign');
    await act(async () => button('在地图中定位襄阳').click());
    expect(onSelect).toHaveBeenNthCalledWith(1, 'xiangyang');
    expect(close).not.toHaveBeenCalled();
    await act(async () => button('在地图中定位襄阳').click());
    expect(onSelect).toHaveBeenNthCalledWith(2, 'xiangyang');
    expect(close).toHaveBeenCalledOnce();
    expect(state).toEqual(original);
  });

  it('switches to the kingdom almanac and executes seasonal grain trade', async () => {
    const state = campaign();
    state.season = 2;
    state.factions[state.playerFaction].gold = 2000;
    state.factions[state.playerFaction].food = 500;
    const dispatch = vi.fn(() => true);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(CityOverviewModal, {
      state, close: vi.fn(), onSelect: vi.fn(() => true), dispatch,
    })));

    const almanacTab = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
      .find((item) => item.textContent === '天下大势')!;
    await act(async () => almanacTab.click());
    expect(host.querySelector('.almanac-section')?.textContent).toContain('曹魏（我方）');

    const tradeTab = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
      .find((item) => item.textContent === '粮商贸易')!;
    await act(async () => tradeTab.click());
    expect(host.querySelector('.trade-panel')?.textContent).toContain('秋季粮价指数 0.85');
    const buyBtn = [...host.querySelectorAll<HTMLButtonElement>('.trade-card button')]
      .find((item) => item.textContent === '确认购粮')!;
    await act(async () => buyBtn.click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'TRADE_SUPPLIES', action: 'buy-food', amount: 1000 });
  });
});
