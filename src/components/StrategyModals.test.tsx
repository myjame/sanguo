import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGameState, executeCommand, getAvailableCommanders, getAvailableGenerals, getGeneral } from '../engine/engine';
import { BUILDING_COSTS, type GameCommand } from '../engine/types';
import { AttackModal, BuildModal, DiplomacyModal, GeneralRosterModal, MoveModal, RecruitModal, StratagemModal, TechnologyModal } from './StrategyModals';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('army amount controls', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    root = undefined;
    host = undefined;
  });

  function mount() {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  }

  async function selectAmount(range: HTMLInputElement, amount: number) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(range, String(amount));
      range.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  it.each([0, 100, 199])('disables troop transfers from a city with %i soldiers', async (troops) => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 941);
    state.selectedCityId = 'beiping';
    state.cities.beiping.troops = troops;
    const dispatch = vi.fn(() => true);
    mount();
    await act(async () => root!.render(createElement(MoveModal, { state, close: vi.fn(), dispatch })));
    const range = host!.querySelector<HTMLInputElement>('[aria-label="调动兵力"]')!;
    const submit = host!.querySelector<HTMLButtonElement>('.modal-actions .button-gold')!;
    expect(range.disabled).toBe(true);
    expect(range.value).toBe('0');
    expect(host!.querySelector('.range-field b')?.textContent).toBe('0');
    expect(host!.textContent).toContain('当前驻军不足 200 人，无法调兵');
    expect(submit.disabled).toBe(true);
    expect(document.getElementById(submit.getAttribute('aria-describedby') ?? '')?.textContent)
      .toContain('当前驻军不足 200 人，无法调兵');
    await act(async () => submit.click());
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('keeps non-hundred transfer amounts consistent between the slider, label and engine command', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 941);
    state.selectedCityId = 'beiping';
    state.cities.beiping.troops = 333;
    const close = vi.fn();
    const dispatch = vi.fn((command: GameCommand) => {
      const result = executeCommand(state, command);
      expect(result.error).toBeUndefined();
      expect(result.state.cities.beiping.troops).toBe(156);
      expect(result.state.cities.ji.troops).toBe(state.cities.ji.troops + 177);
      return !result.error;
    });
    mount();
    await act(async () => root!.render(createElement(MoveModal, { state, close, dispatch })));
    const range = host!.querySelector<HTMLInputElement>('[aria-label="调动兵力"]')!;
    expect(range.max).toBe('233');
    expect(range.step).toBe('1');
    expect(range.value).toBe('233');
    expect(range.validity.stepMismatch).toBe(false);
    expect(host!.querySelector('.range-field b')?.textContent).toBe('233');
    await selectAmount(range, 177);
    expect(range.value).toBe('177');
    expect(host!.querySelector('.range-field b')?.textContent).toBe('177');
    expect(host!.querySelector('.range-field small')?.textContent).toContain('留守 156 人');
    await act(async () => host!.querySelector<HTMLButtonElement>('.modal-actions .button-gold')!.click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'MOVE_TROOPS', fromId: 'beiping', toId: 'ji', amount: 177 });
    expect(close).toHaveBeenCalledOnce();
  });

  it('recalculates transfer capacity and explains when the destination cannot accept troops', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 941);
    state.selectedCityId = 'beiping';
    state.cities.beiping.troops = 400;
    state.cities.ji.troops = Number.MAX_SAFE_INTEGER - 50;
    state.cities.xiangping.owner = state.playerFaction;
    state.cities.xiangping.troops = Number.MAX_SAFE_INTEGER - 177;
    const dispatch = vi.fn(() => true);
    mount();
    await act(async () => root!.render(createElement(MoveModal, { state, close: vi.fn(), dispatch })));
    const range = host!.querySelector<HTMLInputElement>('[aria-label="调动兵力"]')!;
    const submit = host!.querySelector<HTMLButtonElement>('.modal-actions .button-gold')!;

    expect(range.disabled).toBe(true);
    const noteId = range.getAttribute('aria-describedby');
    expect(noteId).toBeTruthy();
    expect(document.getElementById(noteId!)?.textContent).toContain('目标城池可接收的兵力不足 100 人');
    expect(submit.disabled).toBe(true);
    expect(submit.getAttribute('aria-describedby')).toBe(noteId);
    await act(async () => submit.click());
    expect(dispatch).not.toHaveBeenCalled();

    const initialTargets = [...host!.querySelectorAll<HTMLButtonElement>('.target-option')];
    const initialDestination = initialTargets.find((button) => button.textContent?.includes('蓟'))!;
    const alternate = [...host!.querySelectorAll<HTMLButtonElement>('.target-option')]
      .find((button) => button.textContent?.includes('襄平'))!;
    expect(initialDestination.getAttribute('aria-pressed')).toBe('true');
    expect(alternate.getAttribute('aria-pressed')).toBe('false');
    await act(async () => alternate.click());
    expect(initialDestination.getAttribute('aria-pressed')).toBe('false');
    expect(alternate.getAttribute('aria-pressed')).toBe('true');
    expect(range.disabled).toBe(false);
    expect(range.max).toBe('177');
    expect(range.value).toBe('177');
    await act(async () => submit.click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'MOVE_TROOPS', fromId: 'beiping', toId: 'xiangping', amount: 177 });
  });

  it('explains when a valid troop transfer is blocked by exhausted orders', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 941);
    state.selectedCityId = 'beiping';
    state.cities.beiping.troops = 3000;
    state.factions[state.playerFaction].actionPoints = 0;
    mount();
    const dispatch = vi.fn();
    await act(async () => root!.render(createElement(MoveModal, { state, close: vi.fn(), dispatch })));

    const submit = host!.querySelector<HTMLButtonElement>('.modal-actions .button-gold')!;
    const note = host!.querySelector<HTMLElement>('#move-troops-note');
    expect(submit.disabled).toBe(true);
    expect(note?.textContent).toBe('本回合军令已用完。');
    expect(submit.getAttribute('aria-describedby')).toBe('move-troops-note');
    await act(async () => submit.click());
    expect(dispatch).not.toHaveBeenCalled();
  });

  it.each([0, 100, 499])('disables attacks from a city with %i soldiers', async (troops) => {
    const state = createGameState('three-kingdoms-214', 'sun-wu', 1);
    state.selectedCityId = 'lujiang';
    state.cities.lujiang.troops = troops;
    const dispatch = vi.fn(() => true);
    mount();
    await act(async () => root!.render(createElement(AttackModal, { state, close: vi.fn(), dispatch })));
    const range = host!.querySelector<HTMLInputElement>('[aria-label="出征兵力"]')!;
    const submit = host!.querySelector<HTMLButtonElement>('.modal-actions .button-danger')!;
    expect(range.disabled).toBe(true);
    expect(range.value).toBe('0');
    expect(host!.querySelector('.range-field b')?.textContent).toBe('0');
    const forceNote = host!.querySelector<HTMLElement>('#attack-force-note');
    const preset = host!.querySelector<HTMLButtonElement>('.attack-force-presets button');
    expect(forceNote?.textContent).toBe('当前驻军不足 500 人，无法出征。');
    expect(range.getAttribute('aria-describedby')).toBe('attack-force-note');
    expect(preset?.disabled).toBe(true);
    expect(preset?.getAttribute('aria-describedby')).toBe('attack-force-note');
    expect(submit.disabled).toBe(true);
    expect(submit.getAttribute('aria-describedby')).toBe('attack-force-note');
    await act(async () => submit.click());
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('explains when an otherwise valid attack is blocked by exhausted orders', async () => {
    const state = createGameState('three-kingdoms-214', 'sun-wu', 1);
    state.selectedCityId = 'lujiang';
    state.cities.lujiang.troops = 3000;
    state.factions[state.playerFaction].actionPoints = 0;
    const dispatch = vi.fn();
    mount();
    await act(async () => root!.render(createElement(AttackModal, { state, close: vi.fn(), dispatch })));

    const submit = host!.querySelector<HTMLButtonElement>('.modal-actions .button-danger')!;
    const note = host!.querySelector<HTMLElement>('#attack-unavailable-note');
    expect(submit.disabled).toBe(true);
    expect(note?.textContent).toBe('本回合军令已用完。');
    expect(submit.getAttribute('aria-describedby')).toBe('attack-unavailable-note');
    await act(async () => submit.click());
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('sends an exact non-hundred attack force while reserving 200 soldiers', async () => {
    const state = createGameState('three-kingdoms-214', 'sun-wu', 1);
    state.selectedCityId = 'lujiang';
    state.cities.lujiang.troops = 533;
    const close = vi.fn();
    const dispatch = vi.fn((command: GameCommand) => {
      const result = executeCommand(state, command);
      expect(result.error).toBeUndefined();
      expect(result.state.cities.lujiang.troops).toBe(200);
      expect(result.state.battle?.attacker.troops).toBe(333);
      return !result.error;
    });
    mount();
    await act(async () => root!.render(createElement(AttackModal, { state, close, dispatch })));
    const range = host!.querySelector<HTMLInputElement>('[aria-label="出征兵力"]')!;
    expect(range.max).toBe('333');
    expect(range.step).toBe('1');
    await selectAmount(range, 333);
    expect(range.validity.stepMismatch).toBe(false);
    expect(range.value).toBe('333');
    expect(host!.querySelector('.range-field b')?.textContent).toBe('333');
    expect(host!.querySelector('.range-field small')?.textContent).toBe('留守 200 人');
    await act(async () => host!.querySelector<HTMLButtonElement>('.modal-actions .button-danger')!.click());
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'START_ATTACK', amount: 333 }));
    expect(close).toHaveBeenCalledOnce();
  });
});

describe('city construction feedback', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    root = undefined;
    host = undefined;
  });

  it.each([true, false])('closes the construction dialog only when the order is accepted', async (accepted) => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 943);
    const faction = state.factions[state.playerFaction];
    faction.gold = 100000;
    faction.food = 100000;
    faction.actionPoints = 3;
    const close = vi.fn();
    const dispatch = vi.fn(() => accepted);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(BuildModal, { state, close, dispatch })));
    const buildButton = host.querySelector<HTMLButtonElement>('.building-list button:not(:disabled)')!;
    await act(async () => buildButton.click());

    expect(dispatch).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      type: 'DEVELOP_CITY',
      cityId: state.selectedCityId,
    }));
    expect(close).toHaveBeenCalledTimes(accepted ? 1 : 0);
    expect(host.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it.each([
    ['军令', 0, 100000, '本回合军令已用完。'],
    ['金钱', 2, 0, `金钱不足，需 ${BUILDING_COSTS.farm.gold} 金。`],
  ])('explains when building is disabled by a shortage of %s', async (_cause, actionPoints, gold, expectedReason) => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 943);
    state.factions[state.playerFaction].actionPoints = actionPoints;
    state.factions[state.playerFaction].gold = gold;
    state.factions[state.playerFaction].food = 100000;
    const dispatch = vi.fn(() => true);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(BuildModal, { state, close: vi.fn(), dispatch })));

    const farmCard = [...host.querySelectorAll<HTMLElement>('.building-card')]
      .find((card) => card.textContent?.includes(BUILDING_COSTS.farm.name))!;
    const buildButton = farmCard.querySelector<HTMLButtonElement>('button')!;
    const reason = farmCard.querySelector<HTMLElement>('.building-block-reason');
    expect(buildButton.disabled).toBe(true);
    expect(buildButton.title).toBe(expectedReason);
    expect(reason?.textContent).toBe(expectedReason);
    expect(reason?.id).toBe(buildButton.getAttribute('aria-describedby'));
    await act(async () => buildButton.click());
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('explains food and maximum-level restrictions on construction', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 943);
    const city = state.cities[state.selectedCityId];
    city.buildings.barracks = 0;
    city.buildings.farm = 3;
    const faction = state.factions[state.playerFaction];
    faction.gold = 100000;
    faction.food = 0;
    faction.actionPoints = 2;
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(BuildModal, { state, close: vi.fn(), dispatch: vi.fn() })));

    const barracksCard = [...host.querySelectorAll<HTMLElement>('.building-card')]
      .find((card) => card.textContent?.includes(BUILDING_COSTS.barracks.name))!;
    const barracksButton = barracksCard.querySelector<HTMLButtonElement>('button')!;
    expect(barracksCard.querySelector('.building-block-reason')?.textContent)
      .toBe(`粮草不足，需 ${BUILDING_COSTS.barracks.food} 粮。`);
    expect(barracksButton.getAttribute('aria-describedby'))
      .toBe(barracksCard.querySelector('.building-block-reason')?.id);

    const farmCard = [...host.querySelectorAll<HTMLElement>('.building-card')]
      .find((card) => card.textContent?.includes(BUILDING_COSTS.farm.name))!;
    const farmButton = farmCard.querySelector<HTMLButtonElement>('button')!;
    expect(farmButton.disabled).toBe(true);
    expect(farmCard.querySelector('.building-block-reason')?.textContent).toBe('设施已达最高等级。');
    expect(farmButton.getAttribute('aria-describedby')).toBe(farmCard.querySelector('.building-block-reason')?.id);
  });
});

describe('technology research feedback', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    root = undefined;
    host = undefined;
  });

  it.each([
    ['军令', 0, 100000, 0, '本回合军令已用完。'],
    ['金钱', 2, 0, 0, '金钱不足，需 480 金。'],
    ['最高等级', 2, 100000, 3, '科技已达最高等级。'],
  ])('explains why research is unavailable because of %s', async (_cause, actionPoints, gold, level, expectedReason) => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 943);
    state.factions[state.playerFaction].actionPoints = actionPoints;
    state.factions[state.playerFaction].gold = gold;
    state.factions[state.playerFaction].technology.logistics = level;
    const dispatch = vi.fn();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(TechnologyModal, { state, close: vi.fn(), dispatch })));

    const logisticsCard = [...host.querySelectorAll<HTMLElement>('.tech-card')]
      .find((card) => card.textContent?.includes('军需调度'))!;
    const researchButton = logisticsCard.querySelector<HTMLButtonElement>('button')!;
    const reason = logisticsCard.querySelector<HTMLElement>('.tech-block-reason');
    expect(researchButton.disabled).toBe(true);
    expect(researchButton.title).toBe(expectedReason);
    expect(reason?.textContent).toBe(expectedReason);
    expect(reason?.id).toBe(researchButton.getAttribute('aria-describedby'));
    await act(async () => researchButton.click());
    expect(dispatch).not.toHaveBeenCalled();
  });
});

describe('attack commander selection', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    root = undefined;
    host = undefined;
  });

  it('offers available officers and starts a battle with the selected commander', async () => {
    const state = createGameState('three-kingdoms-214', 'sun-wu', 1);
    state.selectedCityId = 'lujiang';
    state.cities.lujiang.troops = 3000;
    const commanders = getAvailableCommanders(state);
    const close = vi.fn();
    const dispatch = vi.fn((command: GameCommand) => {
      const result = executeCommand(state, command);
      expect(result.error).toBeUndefined();
      expect(result.state.battle?.attacker.commanderId).toBe(commanders[1].id);
      return !result.error;
    });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(AttackModal, { state, close, dispatch })));
    const picker = host.querySelector<HTMLSelectElement>('.form-field select')!;
    expect([...picker.options].map((option) => option.value)).toEqual(commanders.map((general) => general.id));
    await act(async () => {
      picker.value = commanders[1].id;
      picker.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => host!.querySelector<HTMLButtonElement>('.modal-actions .button-danger')!.click());

    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'START_ATTACK', commanderId: commanders[1].id, mode: 'manual' }));
    expect(close).toHaveBeenCalledOnce();
  });

  it('keeps deputy-led automatic attacks available when no officers can command', async () => {
    const state = createGameState('three-kingdoms-214', 'sun-wu', 1);
    state.selectedCityId = 'lujiang';
    state.cities.lujiang.troops = 3000;
    for (const generalId of state.factions[state.playerFaction].roster) {
      state.generals[generalId].alive = false;
      state.generals[generalId].governorCityId = null;
    }
    state.factions[state.playerFaction].roster = [];
    for (const city of Object.values(state.cities)) if (city.owner === state.playerFaction) city.governorId = null;
    const close = vi.fn();
    const dispatch = vi.fn((command: GameCommand) => {
      const result = executeCommand(state, command);
      expect(result.error).toBeUndefined();
      expect(result.state.phase).toBe('planning');
      expect(result.state.battle).toBeNull();
      return !result.error;
    });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(AttackModal, { state, close, dispatch })));
    const picker = host.querySelector<HTMLSelectElement>('.form-field select')!;
    expect([...picker.options].map((option) => ({ value: option.value, text: option.textContent }))).toEqual([{ value: '', text: '偏将代行' }]);
    expect(host.textContent).toContain('当前没有可用武将，由偏将代行，无法发动主将技');
    await act(async () => [...host!.querySelectorAll<HTMLButtonElement>('.battle-mode-choices button')].find((button) => button.textContent === '军师速决')!.click());
    await act(async () => host!.querySelector<HTMLButtonElement>('.modal-actions .button-danger')!.click());

    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'START_ATTACK', commanderId: '', mode: 'auto' }));
    expect(close).toHaveBeenCalledOnce();
  });
});

describe('diplomacy proposal feedback', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    root = undefined;
    host = undefined;
  });

  it('displays both relationship directions and gates proposals on the other faction’s attitude', async () => {
    const state = createGameState('three-kingdoms-214', 'sun-wu', 927);
    state.factions['sun-wu'].relations['cao-wei'] = 50;
    state.factions['cao-wei'].relations['sun-wu'] = -10;
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    const render = () => root!.render(createElement(DiplomacyModal, {
      state,
      close: vi.fn(),
      dispatch: vi.fn(() => true),
    }));
    await act(async () => render());

    let caoWeiCard = [...host.querySelectorAll<HTMLElement>('.diplomacy-card')]
      .find((card) => card.textContent?.includes('曹魏'))!;
    expect(caoWeiCard.querySelector('.relation-tag')?.textContent).toContain('我方');
    expect(caoWeiCard.textContent).toContain('对方态度 -10');
    expect(caoWeiCard.querySelector<HTMLButtonElement>('button')?.disabled).toBe(false);
    const allianceButton = [...caoWeiCard.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent === '提议结盟')!;
    expect(allianceButton.disabled).toBe(true);
    expect(allianceButton.title).toBe('对方态度为 -10，提议结盟需达到 5。');
    expect(allianceButton.getAttribute('aria-label')).toBe('提议结盟，对方态度为 -10，提议结盟需达到 5。');

    state.factions['sun-wu'].relations['cao-wei'] = -20;
    state.factions['cao-wei'].relations['sun-wu'] = 10;
    await act(async () => render());
    caoWeiCard = [...host.querySelectorAll<HTMLElement>('.diplomacy-card')]
      .find((card) => card.textContent?.includes('曹魏'))!;

    expect(caoWeiCard.textContent).toContain('对方态度 10');
    expect([...caoWeiCard.querySelectorAll('button')].find((button) => button.textContent === '提议结盟')?.disabled).toBe(false);
  });

  it('hides landless active factions and counts cities in one pass', async () => {
    const state = createGameState('three-kingdoms-214', 'sun-wu', 927);
    let cityScans = 0;
    const monitorCities = (cities: typeof state.cities) => new Proxy(cities, {
      ownKeys(target) {
        cityScans += 1;
        return Reflect.ownKeys(target);
      },
    });
    const render = (campaign: typeof state) => root!.render(createElement(DiplomacyModal, {
      state: campaign,
      close: vi.fn(),
      dispatch: vi.fn(() => true),
    }));
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => render({ ...state, cities: monitorCities(state.cities) }));
    expect([...host.querySelectorAll('.diplomacy-title b')].some((title) => title.textContent === '曹魏')).toBe(true);
    expect(cityScans).toBe(1);

    const landlessState = structuredClone(state);
    landlessState.factions['cao-wei'].active = true;
    for (const city of Object.values(landlessState.cities)) {
      if (city.owner === 'cao-wei') city.owner = null;
    }
    await act(async () => render({ ...landlessState, cities: monitorCities(landlessState.cities) }));

    expect([...host.querySelectorAll('.diplomacy-title b')].some((title) => title.textContent === '曹魏')).toBe(false);
    expect(cityScans).toBe(2);
  });

  it('explains the capped relationship and enables the envoy if either side can still improve', async () => {
    const state = createGameState('three-kingdoms-214', 'sun-wu', 927);
    const dispatch = vi.fn(() => true);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    const render = async (actorRelation: number, targetRelation: number) => {
      state.factions['sun-wu'].relations['cao-wei'] = actorRelation;
      state.factions['cao-wei'].relations['sun-wu'] = targetRelation;
      await act(async () => root!.render(createElement(DiplomacyModal, { state, close: vi.fn(), dispatch })));
      const card = [...host!.querySelectorAll<HTMLElement>('.diplomacy-card')]
        .find((item) => item.querySelector('.diplomacy-title b')?.textContent === '曹魏')!;
      return [...card.querySelectorAll('button')].find((button) => button.textContent === '改善关系')!;
    };

    const cappedButton = await render(100, 100);
    expect(cappedButton.disabled).toBe(true);
    expect(cappedButton.title).toBe('双方关系已达上限。');
    const reasonId = cappedButton.getAttribute('aria-describedby');
    expect(reasonId).toBeTruthy();
    expect(document.getElementById(reasonId!)?.textContent).toBe('双方关系已达上限。');
    expect(document.getElementById(reasonId!)?.closest('.diplomacy-card')).toBe(cappedButton.closest('.diplomacy-card'));
    await act(async () => cappedButton.click());
    expect(dispatch).not.toHaveBeenCalled();

    for (const [actorRelation, targetRelation] of [[100, 90], [70, 100]]) {
      const availableButton = await render(actorRelation, targetRelation);
      expect(availableButton.disabled).toBe(false);
      expect(availableButton.hasAttribute('aria-describedby')).toBe(false);
      expect(document.getElementById(reasonId!)).toBeNull();
      await act(async () => availableButton.click());
      expect(dispatch).toHaveBeenLastCalledWith({ type: 'DIPLOMACY', target: 'cao-wei', offer: 'improve' });
      const result = executeCommand(state, { type: 'DIPLOMACY', target: 'cao-wei', offer: 'improve' });
      expect(result.error).toBeUndefined();
      expect(result.state.factions['sun-wu'].relations['cao-wei']).toBe(Math.min(100, actorRelation + 20));
      expect(result.state.factions['cao-wei'].relations['sun-wu']).toBe(Math.min(100, targetRelation + 14));
    }
    expect(dispatch).toHaveBeenCalledTimes(2);
  });
});

describe('prisoner recruitment controls', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    root = undefined;
    host = undefined;
  });

  it('explains why a same-name prisoner cannot be recruited and keeps release available', async () => {
    const state = createGameState('three-kingdoms-214', 'shu-han', 941);
    const duplicatePrisonerId = 'gongsun-08';
    const eligiblePrisonerId = state.factions['cao-wei'].roster[0];
    state.generals[duplicatePrisonerId].capturedBy = state.playerFaction;
    state.generals[eligiblePrisonerId].capturedBy = state.playerFaction;
    const close = vi.fn();
    const dispatch = vi.fn((command: GameCommand) => !executeCommand(state, command).error);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(RecruitModal, { state, close, dispatch })));
    const prisonerCard = [...host.querySelectorAll('.general-card')]
      .find((card) => card.querySelector('.general-name b')?.textContent === '赵云')!;
    const eligibleCard = [...host.querySelectorAll('.general-card')]
      .find((card) => card.querySelector('.general-name b')?.textContent === getGeneral(eligiblePrisonerId)?.name)!;
    const [recruit, release] = prisonerCard.querySelectorAll('button');
    const reason = prisonerCard.querySelector('.recruit-block-reason');
    expect(recruit.disabled).toBe(true);
    expect(reason?.textContent).toBe('同名武将已经在我方名册中。');
    expect(document.getElementById(recruit.getAttribute('aria-describedby') ?? '')).toBe(reason);
    expect(release.disabled).toBe(false);
    expect(eligibleCard.querySelector<HTMLButtonElement>('.button-gold')?.disabled).toBe(false);

    await act(async () => recruit.click());
    expect(dispatch).not.toHaveBeenCalled();
    await act(async () => release.click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'RELEASE_PRISONER', generalId: duplicatePrisonerId });
    expect(close).toHaveBeenCalledOnce();
  });

  it('explains recruitment costs and disabled prisoner release', async () => {
    const state = createGameState('three-kingdoms-214', 'shu-han', 941);
    const faction = state.factions[state.playerFaction];
    const freeGeneral = getAvailableGenerals(state)[0];
    const freeGeneralCard = () => [...host!.querySelectorAll<HTMLElement>('.general-card')]
      .find((card) => card.querySelector('.general-name b')?.textContent === freeGeneral.name)!;
    const dispatch = vi.fn();
    faction.gold = 0;
    faction.actionPoints = 2;
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(RecruitModal, { state, close: vi.fn(), dispatch })));

    let recruitButton = freeGeneralCard().querySelector<HTMLButtonElement>('.recruit-actions button')!;
    let recruitReason = freeGeneralCard().querySelector<HTMLElement>('.recruit-block-reason');
    expect(recruitButton.disabled).toBe(true);
    expect(recruitReason?.textContent).toBe('金钱不足，需要 360 金。');
    expect(document.getElementById(recruitButton.getAttribute('aria-describedby') ?? '')).toBe(recruitReason);
    await act(async () => recruitButton.click());
    expect(dispatch).not.toHaveBeenCalled();

    const prisonerId = state.factions['cao-wei'].roster.find((id) =>
      !faction.roster.some((ownId) => getGeneral(ownId)?.name === getGeneral(id)?.name),
    )!;
    state.generals[prisonerId].capturedBy = state.playerFaction;
    faction.gold = 100000;
    faction.actionPoints = 0;
    await act(async () => root!.render(createElement(RecruitModal, { state, close: vi.fn(), dispatch })));

    const prisonerCard = [...host.querySelectorAll<HTMLElement>('.general-card')]
      .find((card) => card.querySelector('.general-name b')?.textContent === getGeneral(prisonerId)?.name)!;
    const [recruitPrisonerButton, releaseButton] = prisonerCard.querySelectorAll<HTMLButtonElement>('button');
    recruitReason = prisonerCard.querySelector<HTMLElement>('.recruit-block-reason');
    expect(recruitPrisonerButton.disabled).toBe(true);
    expect(releaseButton.disabled).toBe(true);
    expect(recruitReason?.textContent).toBe('本回合军令已用完。');
    expect(recruitPrisonerButton.getAttribute('aria-describedby')).toBe(recruitReason?.id);
    expect(releaseButton.getAttribute('aria-describedby')).toBe(recruitReason?.id);
    expect(releaseButton.title).toBe('本回合军令已用完。');
    await act(async () => releaseButton.click());
    expect(dispatch).not.toHaveBeenCalled();
  });
});

describe('general roster search accessibility', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    root = undefined;
    host = undefined;
  });

  it('reuses the prisoner scan for unrelated orders and refreshes it when prisoner status changes', async () => {
    const state = createGameState('three-kingdoms-214', 'sun-wu', 928);
    let generalScans = 0;
    const trackedGenerals = new Proxy(state.generals, {
      ownKeys(target) {
        generalScans += 1;
        return Reflect.ownKeys(target);
      },
    });
    const campaign = { ...state, generals: trackedGenerals };
    const foreignOfficer = Object.values(state.generals).find((person) =>
      person.alive && person.faction !== null && person.faction !== state.playerFaction,
    )!;
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(GeneralRosterModal, { state: campaign, close: vi.fn() })));
    expect(generalScans).toBe(1);

    const troopOrder = executeCommand(campaign, {
      type: 'RAISE_TROOPS', cityId: 'jianye', amount: 100,
    });
    expect(troopOrder.error).toBeUndefined();
    expect(troopOrder.state.generals).toBe(trackedGenerals);
    await act(async () => root!.render(createElement(GeneralRosterModal, { state: troopOrder.state, close: vi.fn() })));
    expect(generalScans).toBe(1);

    const search = host!.querySelector<HTMLInputElement>('[aria-label="搜索武将姓名"]')!;
    const setInputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setInputValue.call(search, '绝无此人');
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(generalScans).toBe(1);
    await act(async () => {
      setInputValue.call(search, '');
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const capturedState = structuredClone(state);
    capturedState.generals[foreignOfficer.id].capturedBy = state.playerFaction;
    capturedState.generals = new Proxy(capturedState.generals, {
      ownKeys(target) {
        generalScans += 1;
        return Reflect.ownKeys(target);
      },
    });
    await act(async () => root!.render(createElement(GeneralRosterModal, { state: capturedState, close: vi.fn() })));

    expect(generalScans).toBe(2);
    expect([...host!.querySelectorAll('.prisoner-row .general-name b')]
      .map((name) => name.textContent)).toContain(getGeneral(foreignOfficer.id)?.name);
  });

  it('gives the general search field an explicit accessible name', async () => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(GeneralRosterModal, {
      state: createGameState('three-kingdoms-214', 'sun-wu', 928),
      close: vi.fn(),
    })));

    const search = host.querySelector<HTMLInputElement>('.search-field input');
    expect(search?.getAttribute('aria-label')).toBe('搜索武将姓名');
    expect(host.querySelector('.search-field span')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('filters officers and prisoners together while keeping the total roster count', async () => {
    const state = createGameState('three-kingdoms-214', 'sun-wu', 929);
    const playerRoster = state.factions[state.playerFaction].roster;
    const firstOfficer = getGeneral(playerRoster[0])!;
    const officerNames = new Set(playerRoster.map((id) => getGeneral(id)?.name));
    const prisoner = Object.values(state.generals).find((person) => {
      const general = getGeneral(person.id);
      return person.alive
        && person.faction !== null
        && person.faction !== state.playerFaction
        && general !== undefined
        && !officerNames.has(general.name);
    })!;
    const prisonerGeneral = getGeneral(prisoner.id)!;
    prisoner.capturedBy = state.playerFaction;
    const unavailablePrisonerId = 'gongsun-08';
    state.generals[unavailablePrisonerId].capturedBy = state.playerFaction;

    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(GeneralRosterModal, { state, close: vi.fn() })));

    expect([...host.querySelectorAll('.prisoner-row .general-name b')].map((name) => name.textContent)).toContain('赵云');
    const search = host.querySelector<HTMLInputElement>('[aria-label="搜索武将姓名"]')!;
    const setInputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    const searchFor = async (name: string) => act(async () => {
      setInputValue.call(search, name);
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });

    expect(host.textContent).toContain(`麾下 ${playerRoster.length} 位将领`);
    await searchFor(prisonerGeneral.name);
    expect(host.querySelector('.prisoner-row .general-name b')?.textContent).toBe(prisonerGeneral.name);
    expect(host.querySelector('.general-roster-list .roster-row:not(.prisoner-row)')).toBeNull();
    expect(host.textContent).toContain(`麾下 ${playerRoster.length} 位将领`);

    await searchFor(firstOfficer.name);
    expect(host.querySelector('.general-roster-list .roster-row:not(.prisoner-row) .general-name b')?.textContent)
      .toBe(firstOfficer.name);
    expect(host.querySelector('.prisoner-row')).toBeNull();
    expect(host.textContent).toContain(`麾下 ${playerRoster.length} 位将领`);

    await searchFor('绝无此人');
    expect(host.querySelector('[role="status"]')?.textContent).toBe('没有找到符合条件的武将。');
    expect(host.querySelectorAll('.roster-row')).toHaveLength(0);
    expect(host.textContent).toContain(`麾下 ${playerRoster.length} 位将领`);
  });

  it('supports stratagem execution and roster reward/persuade actions when dispatch is provided', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 930);
    state.selectedCityId = 'xuchang';
    state.cities.xuchang.owner = 'cao-wei';
    state.cities.wan.owner = 'shu-han';
    state.factions['cao-wei'].gold = 2000;
    state.factions['cao-wei'].treaties['shu-han'] = [];
    state.factions['shu-han'].treaties['cao-wei'] = [];
    const dispatch = vi.fn((_command: GameCommand) => true);
    const close = vi.fn();

    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(StratagemModal, { state, close, dispatch, initialTargetId: 'wan' })));

    const fireCard = [...host.querySelectorAll<HTMLButtonElement>('.stratagem-card')]
      .find((card) => card.textContent?.includes('火计焚营'))!;
    await act(async () => fireCard.click());
    const submitStratagem = host.querySelector<HTMLButtonElement>('.modal-actions .button-gold')!;
    await act(async () => submitStratagem.click());
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({
      type: 'STRATAGEM', fromId: 'xuchang', targetId: 'wan', kind: 'fire',
    }));

    const rosterState = structuredClone(state);
    const officerId = rosterState.factions['cao-wei'].roster[0];
    for (const id of rosterState.factions['cao-wei'].roster) {
      rosterState.generals[id].loyalty = id === officerId ? 70 : 100;
    }
    const prisonerId = rosterState.factions['shu-han'].roster[0];
    rosterState.generals[prisonerId].capturedBy = 'cao-wei';
    dispatch.mockClear();

    await act(async () => root!.render(createElement(GeneralRosterModal, { state: rosterState, close, dispatch })));
    const persuadeBtn = host.querySelector<HTMLButtonElement>('.prisoner-actions .button-gold')!;
    expect(persuadeBtn.textContent).toContain('劝降');
    await act(async () => persuadeBtn.click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'PERSUADE_PRISONER', generalId: prisonerId });

    const rewardBtn = host.querySelector<HTMLButtonElement>('.roster-reward-btn')!;
    await act(async () => rewardBtn.click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'REWARD_GENERAL', generalId: officerId });
  });

  it('supports SAN11 PUK facility absorption, secret trait research and officer cultivation UI', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 931);
    const cityId = state.selectedCityId;
    state.cities[cityId].buildings.farm = 3;
    state.factions['cao-wei'].gold = 10_000;
    state.factions['cao-wei'].renown = 50;
    state.factions['cao-wei'].unlockedTraits = ['神算'];
    const dispatch = vi.fn((_command: GameCommand) => true);
    const close = vi.fn();

    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(BuildModal, { state, close, dispatch })));
    const granaryButton = [...host.querySelectorAll<HTMLElement>('.specialty-card')]
      .find((card) => card.textContent?.includes('军屯大仓'))!
      .querySelector<HTMLButtonElement>('button')!;
    expect(granaryButton.disabled).toBe(false);
    await act(async () => granaryButton.click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'ABSORB_CITY_FACILITY', cityId, specialty: 'granary' });

    dispatch.mockClear();
    await act(async () => root!.render(createElement(TechnologyModal, { state, close, dispatch })));
    const traitTab = [...host.querySelectorAll<HTMLButtonElement>('.overview-tabs button')]
      .find((btn) => btn.textContent?.includes('秘传特技研究'))!;
    await act(async () => traitTab.click());
    const flyingCard = [...host.querySelectorAll<HTMLElement>('.puk-trait-card')]
      .find((card) => card.textContent?.includes('飞将'))!;
    await act(async () => flyingCard.querySelector<HTMLButtonElement>('button')!.click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'RESEARCH_PUK_TRAIT', trait: '飞将' });

    dispatch.mockClear();
    await act(async () => root!.render(createElement(GeneralRosterModal, { state, close, dispatch })));
    await act(async () => host!.querySelector<HTMLButtonElement>('.roster-train-btn')!.click());
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'TRAIN_GENERAL', stat: 'warfare' }));
    await act(async () => host!.querySelector<HTMLButtonElement>('.roster-grant-btn')!.click());
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'GRANT_GENERAL_TRAIT', trait: '神算' }));
  });

  it('supports opening diplomatic exchange and 3-round debate panels in DiplomacyModal', async () => {
    const state = createGameState('three-kingdoms-214', 'sun-wu', 932);
    state.factions['sun-wu'].gold = 2000;
    state.factions['sun-wu'].food = 2000;
    const weiOfficer = state.factions['cao-wei'].roster[0];
    const wuOfficer = state.factions['sun-wu'].roster[1];
    state.generals[wuOfficer].capturedBy = 'cao-wei';
    state.generals[weiOfficer].capturedBy = 'sun-wu';
    const dispatch = vi.fn((_command: GameCommand) => true);

    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(DiplomacyModal, { state, close: vi.fn(), dispatch })));

    const weiCard = [...host.querySelectorAll<HTMLElement>('.diplomacy-card')]
      .find((card) => card.querySelector('.diplomacy-title b')?.textContent === '曹魏')!;
    const exchangeToggle = [...weiCard.querySelectorAll('button')].find((btn) => btn.textContent === '军资换俘')!;
    await act(async () => exchangeToggle.click());

    const giftBtn = [...weiCard.querySelectorAll('button')].find((btn) => btn.textContent?.includes('赠金'))!;
    await act(async () => giftBtn.click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'DIPLOMACY_EXCHANGE', target: 'cao-wei', action: 'gift-gold' });

    const debateToggle = [...weiCard.querySelectorAll('button')].find((btn) => btn.textContent === '遣使舌战')!;
    await act(async () => debateToggle.click());
    const submitDebate = [...weiCard.querySelectorAll('button')].find((btn) => btn.textContent?.includes('舌战 ·'))!;
    await act(async () => submitDebate.click());
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({
      type: 'DIPLOMACY_DEBATE', target: 'cao-wei', goal: 'ceasefire',
    }));
  });

  it('supports v1.1.0 treasure searching, bestowing, and sworn brotherhood interactions', async () => {
    const state = createGameState('three-kingdoms-214', 'shu-han', 1105);
    state.factions['shu-han'].gold = 2000;
    state.factions['shu-han'].treasury = ['qinglong'];
    const dispatch = vi.fn((_command: GameCommand) => true);

    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(TechnologyModal, { state, close: vi.fn(), dispatch })));

    const treasureTab = [...host.querySelectorAll<HTMLButtonElement>('.overview-tabs button')]
      .find((btn) => btn.textContent?.includes('名宝寻访与国库'))!;
    await act(async () => treasureTab.click());
    expect(host.textContent).toContain('青龙偃月刀');

    await act(async () => host!.querySelector<HTMLButtonElement>('.treasure-search-btn')!.click());
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'SEARCH_TREASURE' }));

    dispatch.mockClear();
    await act(async () => root!.render(createElement(GeneralRosterModal, { state, close: vi.fn(), dispatch })));
    await act(async () => host!.querySelector<HTMLButtonElement>('.roster-bestow-btn')!.click());
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'BESTOW_TREASURE', treasureId: 'qinglong' }));

    await act(async () => host!.querySelector<HTMLButtonElement>('.roster-sworn-btn')!.click());
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'SWORN_BROTHERHOOD' }));
  });
});
