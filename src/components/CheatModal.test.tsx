import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CITIES } from '../data/content';
import { createGameState, getOwnedCities } from '../engine/engine';
import * as engine from '../engine/engine';
import type { GameCommand, GameState } from '../engine/types';
import { CheatModal } from './CheatModal';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('cheat amount feedback', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    vi.restoreAllMocks();
    root = undefined;
    host = undefined;
  });

  async function renderCheatModal(state: GameState, dispatch: (command: GameCommand) => boolean) {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(CheatModal, { state, dispatch, close: vi.fn() })));
  }

  it('reports the actual resource increase when the gold cap truncates the request', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 421);
    state.factions[state.playerFaction].gold = 9_998_999;
    const dispatch = vi.fn((_command: GameCommand) => true);
    await renderCheatModal(state, dispatch);

    const footer = host!.querySelector('.cheat-footer');
    const feedback = footer?.querySelector('[role="status"]');
    expect(footer?.closest('.cheat-content')).toBeNull();
    expect(feedback?.getAttribute('aria-live')).toBe('polite');
    expect(feedback?.textContent).toBe('');

    const amount = host!.querySelector<HTMLInputElement>('[aria-label="秘籍增量"]')!;
    expect(amount.validity.stepMismatch).toBe(false);
    expect(amount.step).toBe('1');

    const button = [...host!.querySelectorAll('button')].find((item) => item.textContent === '增加金钱');
    await act(async () => button!.click());

    expect(dispatch).toHaveBeenCalledWith({
      type: 'CHEAT', effect: 'supplies', resource: 'gold', amount: 10_000,
    });
    expect(host!.querySelector('[role="status"]')).toBe(feedback);
    expect(feedback?.textContent).toBe('增加 1,000 金。');
    expect(host!.querySelectorAll('[role="status"]')).toHaveLength(1);
  });

  it('reports the actual troop increase when the city cap truncates the request', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 422);
    const city = getOwnedCities(state)[0];
    const cityName = CITIES.find((definition) => definition.id === city.id)!.name;
    state.selectedCityId = city.id;
    city.troops = 9_998_999;
    const dispatch = vi.fn((_command: GameCommand) => true);
    await renderCheatModal(state, dispatch);

    const button = [...host!.querySelectorAll('button')].find((item) => item.textContent === '添加兵力');
    await act(async () => button!.click());

    expect(dispatch).toHaveBeenCalledWith({
      type: 'CHEAT', effect: 'troops', cityId: city.id, amount: 10_000,
    });
    expect(host!.querySelector('[role="status"]')?.textContent).toBe(`为${cityName}添加 1,000 名士卒。`);
    expect(host!.querySelectorAll('[role="status"]')).toHaveLength(1);
  });

  it('describes every city value raised by the development cheat', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 429);
    const city = getOwnedCities(state)[0];
    const cityName = CITIES.find((definition) => definition.id === city.id)!.name;
    state.selectedCityId = city.id;
    const dispatch = vi.fn((_command: GameCommand) => true);
    await renderCheatModal(state, dispatch);

    const description = host!.querySelectorAll('.cheat-tool-card')[1].querySelector('p');
    expect(description?.textContent).toContain('设施、城防、民心、士气、繁荣度和发展值');
    const button = [...host!.querySelectorAll('button')].find((item) => item.textContent === '强化此城');
    await act(async () => button!.click());

    const message = `已将${cityName}的设施、城防、民心、士气、繁荣度和发展值升至上限。`;
    expect(dispatch).toHaveBeenCalledWith({ type: 'CHEAT', effect: 'develop-city', cityId: city.id });
    expect(host!.querySelector('[role="status"]')?.textContent).toBe(message);
    expect(host!.querySelectorAll('[role="status"]')).toHaveLength(1);
  });

  it('does not show a success message when dispatch rejects a cheat', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 423);
    const dispatch = vi.fn((_command: GameCommand) => false);
    await renderCheatModal(state, dispatch);

    const button = [...host!.querySelectorAll('button')].find((item) => item.textContent === '增加金钱');
    await act(async () => button!.click());

    expect(host!.querySelector('[role="status"]')?.textContent).toBe('');
    expect(host!.querySelectorAll('[role="status"]')).toHaveLength(1);
  });

  it('reuses city and general options while editing the cheat amount', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 428);
    const cityLookup = vi.spyOn(engine, 'getOwnedCities');
    const generalLookup = vi.spyOn(engine, 'getAvailableGenerals');
    await renderCheatModal(state, vi.fn((_command: GameCommand) => true));

    const cityPicker = host!.querySelector<HTMLSelectElement>('[aria-label="秘籍工具目标城池"]')!;
    const generalPicker = host!.querySelector<HTMLSelectElement>('[aria-label="秘籍招募武将"]')!;
    const firstCityOption = cityPicker.options[0];
    const firstGeneralOption = generalPicker.options[0];
    expect(cityLookup).toHaveBeenCalledTimes(1);
    expect(generalLookup).toHaveBeenCalledTimes(1);

    const amount = host!.querySelector<HTMLInputElement>('[aria-label="秘籍增量"]')!;
    const setInputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setInputValue.call(amount, '25000');
      amount.dispatchEvent(new Event('input', { bubbles: true }));
    });

    expect(cityLookup).toHaveBeenCalledTimes(1);
    expect(generalLookup).toHaveBeenCalledTimes(1);
    expect(cityPicker.options[0]).toBe(firstCityOption);
    expect(generalPicker.options[0]).toBe(firstGeneralOption);
  });

  it.each(['', '0', '1.5', '5000001'])('disables resource and troop adjustments for invalid amount %s', async (value) => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 424);
    const dispatch = vi.fn((_command: GameCommand) => true);
    await renderCheatModal(state, dispatch);

    const amount = host!.querySelector<HTMLInputElement>('[aria-label="秘籍增量"]')!;
    const setInputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setInputValue.call(amount, value);
      amount.dispatchEvent(new Event('input', { bubbles: true }));
    });

    expect(amount.getAttribute('aria-invalid')).toBe('true');
    expect(host!.querySelector('small[id$="-amount"]')?.textContent).toContain('整数');
    expect([...host!.querySelectorAll<HTMLButtonElement>('.cheat-action-row button')]
      .filter((button) => ['增加金钱', '增加粮草', '添加兵力'].includes(button.textContent ?? '')).every((button) => button.disabled)).toBe(true);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('explains full resource and garrison caps before use', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 425);
    const city = getOwnedCities(state)[0];
    state.factions[state.playerFaction].gold = 9_999_999;
    state.cities[city.id].troops = 9_999_999;
    const dispatch = vi.fn((_command: GameCommand) => true);
    await renderCheatModal(state, dispatch);

    expect([...host!.querySelectorAll<HTMLButtonElement>('.cheat-action-row button')]
      .find((button) => button.textContent === '增加金钱')?.disabled).toBe(true);
    expect([...host!.querySelectorAll<HTMLButtonElement>('.cheat-action-row button')]
      .find((button) => button.textContent === '添加兵力')?.disabled).toBe(true);
    expect(host!.querySelector('.cheat-block-reason')?.textContent).toContain('秘籍上限');
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('disables city, technology and action-point cheats that would make no change', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 431);
    const city = getOwnedCities(state)[0];
    city.buildings = { farm: 3, market: 3, barracks: 3, wall: 3, academy: 3 };
    city.fort = 7;
    city.order = 100;
    city.morale = 100;
    city.prosperity = 100;
    city.development = 6;
    state.factions[state.playerFaction].actionPoints = 2;
    state.factions[state.playerFaction].technology = { logistics: 3, warfare: 3, administration: 3 };
    const dispatch = vi.fn((_command: GameCommand) => true);
    await renderCheatModal(state, dispatch);

    const unavailableActions = [
      ['强化此城', '各项已达秘籍上限'],
      ['恢复行动点', '军令已满'],
      ['全科技满级', '科技已达秘籍上限'],
    ] as const;
    for (const [label, reason] of unavailableActions) {
      const button = [...host!.querySelectorAll<HTMLButtonElement>('button')]
        .find((item) => item.textContent === label)!;
      expect(button.disabled).toBe(true);
      expect(document.getElementById(button.getAttribute('aria-describedby')!)?.textContent).toContain(reason);
      await act(async () => button.click());
    }
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('keeps city development available while any capped value still needs improvement', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 432);
    const city = getOwnedCities(state)[0];
    city.buildings = { farm: 3, market: 3, barracks: 3, wall: 2, academy: 3 };
    city.fort = 7;
    city.order = 100;
    city.morale = 100;
    city.prosperity = 100;
    city.development = 6;
    await renderCheatModal(state, vi.fn((_command: GameCommand) => true));

    const button = [...host!.querySelectorAll<HTMLButtonElement>('button')]
      .find((item) => item.textContent === '强化此城')!;
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-describedby')).toBeNull();
  });

  it('asks for a valid target when a selected city changes ownership', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 426);
    const city = getOwnedCities(state)[0];
    state.selectedCityId = city.id;
    const otherFaction = Object.values(state.factions).find((faction) => faction.id !== state.playerFaction)!;
    const updatedState = structuredClone(state);
    updatedState.cities[city.id].owner = otherFaction.id;
    const dispatch = vi.fn((_command: GameCommand) => true);
    await renderCheatModal(state, dispatch);

    await act(async () => root!.render(createElement(CheatModal, {
      state: updatedState, dispatch, close: vi.fn(),
    })));

    const picker = host!.querySelector<HTMLSelectElement>('[aria-label="秘籍工具目标城池"]')!;
    expect(picker.value).toBe('');
    expect(picker.disabled).toBe(false);
    for (const label of ['添加兵力', '强化此城', '立即招募']) {
      expect([...host!.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent === label)?.disabled)
        .toBe(true);
    }
    expect(host!.querySelector(`#${picker.getAttribute('aria-describedby')}`)?.textContent)
      .toContain('重选一座己方城池');

    const replacement = getOwnedCities(updatedState)[0];
    await act(async () => {
      picker.value = replacement.id;
      picker.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect([...host!.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent === '添加兵力')?.disabled).toBe(false);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('selects another eligible general when the previous choice becomes unavailable', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 427);
    await renderCheatModal(state, vi.fn((_command: GameCommand) => true));

    const picker = host!.querySelector<HTMLSelectElement>('[aria-label="秘籍招募武将"]')!;
    const unavailableId = picker.value;
    const unavailable = state.generals[unavailableId];
    unavailable.faction = state.playerFaction;
    state.factions[state.playerFaction].roster.push(unavailableId);
    const updatedState = structuredClone(state);
    await act(async () => root!.render(createElement(CheatModal, {
      state: updatedState, dispatch: vi.fn((_command: GameCommand) => true), close: vi.fn(),
    })));

    const updatedPicker = host!.querySelector<HTMLSelectElement>('[aria-label="秘籍招募武将"]')!;
    expect(updatedPicker.disabled).toBe(false);
    expect(updatedPicker.value).not.toBe('');
    expect(updatedPicker.value).not.toBe(unavailableId);
    expect([...updatedPicker.options].some((option) => option.value === unavailableId)).toBe(false);
    expect([...host!.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent === '立即招募')?.disabled).toBe(false);
  });

  it('supports increment preset buttons and global kingdom, roster, diplomacy, and capture cheats', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 433);
    state.generals[state.factions['cao-wei'].roster[0]].loyalty = 60;
    const dispatch = vi.fn((_command: GameCommand) => true);
    await renderCheatModal(state, dispatch);

    const presetBtn = [...host!.querySelectorAll<HTMLButtonElement>('.cheat-presets button')]
      .find((btn) => btn.textContent === '+10万')!;
    await act(async () => presetBtn.click());
    expect(host!.querySelector<HTMLInputElement>('[aria-label="秘籍增量"]')!.value).toBe('100000');

    const findBtn = (label: string) => [...host!.querySelectorAll<HTMLButtonElement>('button')]
      .find((btn) => btn.textContent === label)!;

    await act(async () => findBtn('全部城池满级').click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'CHEAT', effect: 'develop-all-cities' });

    await act(async () => findBtn('武将满忠痊愈').click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'CHEAT', effect: 'heal-roster' });

    await act(async () => findBtn('诸侯好感拉满').click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'CHEAT', effect: 'max-relations' });

    const captureSelect = host!.querySelector<HTMLSelectElement>('[aria-label="秘籍夺取目标城池"]')!;
    const expectedCityId = captureSelect.value;
    await act(async () => findBtn('立即占领').click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'CHEAT', effect: 'capture-city', cityId: expectedCityId });

    await act(async () => findBtn('削弱此城').click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'CHEAT', effect: 'weaken-city', cityId: expectedCityId });

    await act(async () => findBtn('声望 +100').click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'CHEAT', effect: 'add-renown', amount: 100 });

    const buffSelect = host!.querySelector<HTMLSelectElement>('[aria-label="秘籍强化武将"]')!;
    const expectedOfficerId = buffSelect.value;
    await act(async () => findBtn('神将锻造').click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'CHEAT', effect: 'buff-general', generalId: expectedOfficerId });

    await act(async () => findBtn('秘传督府全开').click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'CHEAT', effect: 'unlock-all-puk' });

    await act(async () => findBtn('名宝帝爵全开').click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'CHEAT', effect: 'grant-all-treasures' });

    await act(async () => findBtn('桃园结义配对').click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'CHEAT', effect: 'swear-top-generals' });

    await act(async () => findBtn('四海盟好').click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'CHEAT', effect: 'pacify-all' });

    await act(async () => findBtn('一键一统天下').click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'CHEAT', effect: 'instant-victory' });
    expect(host!.querySelectorAll('[role="status"]')).toHaveLength(1);
  });
});
