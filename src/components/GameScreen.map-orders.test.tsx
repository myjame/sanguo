import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CITY_BY_ID } from '../data/content';
import { createGameState } from '../engine/engine';
import type { GameCommand, GameState } from '../engine/types';
import { GameScreen } from './GameScreen';
import type { ModalKind } from './StrategyModals';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function CampaignHarness({ initialState, dispatch }: { initialState: GameState; dispatch: (command: GameCommand) => boolean }) {
  const [modal, setModal] = useState<ModalKind>(null);
  return createElement(GameScreen, {
    state: initialState,
    dispatch,
    openModal: setModal,
    setModal,
    toast: '',
    saveStatus: '自动存档已开启',
    saveListError: '',
    onRefreshSaves: async () => true,
    onHome: vi.fn(),
    onNewGame: vi.fn(),
    onSave: vi.fn(),
    onSettings: vi.fn(),
    modal,
    saves: [],
    saveToSlot: vi.fn(),
    loadSlot: vi.fn(),
    exportCurrent: vi.fn(),
    importSaveFile: vi.fn(),
    isSaving: false,
    settings: { sound: false, reducedMotion: false, highContrast: false, largeText: false },
    setSettings: vi.fn(),
    systemReducedMotion: false,
    setToast: vi.fn(),
    cheatOpen: false,
    setCheatOpen: vi.fn(),
    automationOpen: false,
    setAutomationOpen: vi.fn(),
    executeAutomation: vi.fn(async () => ({ applied: 0 })),
  });
}

function campaignForOrder(order: 'attack' | 'move') {
  const state = createGameState('three-kingdoms-214', 'sun-wu', 974);
  const source = state.cities.lujiang;
  source.owner = state.playerFaction;
  source.troops = 6_000;
  state.selectedCityId = source.id;
  state.factions[state.playerFaction].actionPoints = 2;

  const targetId = CITY_BY_ID.lujiang.neighbors[0];
  state.cities[targetId].owner = order === 'attack' ? null : state.playerFaction;
  return { state, targetId };
}

describe('map city orders in the campaign', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    root = undefined;
    host = undefined;
  });

  it.each([
    { order: 'attack' as const, button: '出征迎敌' },
    { order: 'move' as const, button: '下达调令' },
  ])('opens the selected neighboring $order target from its map shortcut', async ({ order, button }) => {
    const { state, targetId } = campaignForOrder(order);
    const dispatch = vi.fn((_command: GameCommand) => true);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(CampaignHarness, { initialState: state, dispatch })));

    const target = host.querySelector<SVGGElement>(`#map-city-${targetId}`)!;
    const contextMenu = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 420,
      clientY: 300,
    });
    await act(async () => target.dispatchEvent(contextMenu));
    expect(contextMenu.defaultPrevented).toBe(true);

    const routeAction = document.querySelector<HTMLButtonElement>('.map-city-menu [role="menuitem"]')!;
    expect(routeAction.textContent).toContain(order === 'attack' ? '出征' : '调兵转运');
    await act(async () => routeAction.click());

    const modal = host.querySelector('.strategy-modal')!;
    const expectedSource = CITY_BY_ID[state.selectedCityId].name;
    const expectedTarget = CITY_BY_ID[targetId].name;
    expect(modal.textContent).toContain(order === 'attack'
      ? `自 ${expectedSource} 发兵`
      : `从 ${expectedSource} 调兵至相邻据点`);
    expect(modal.querySelector('.target-option.chosen')?.textContent).toContain(expectedTarget);

    const submit = [...modal.querySelectorAll<HTMLButtonElement>('.modal-actions button')]
      .find((candidate) => candidate.textContent?.includes(button));
    expect(submit).toBeTruthy();
    await act(async () => submit!.click());

    expect(dispatch).toHaveBeenCalledOnce();
    expect(dispatch.mock.calls[0][0]).toMatchObject(order === 'attack'
      ? { type: 'START_ATTACK', fromId: 'lujiang', toId: targetId }
      : { type: 'MOVE_TROOPS', fromId: 'lujiang', toId: targetId });
    expect(document.activeElement).toBe(host.querySelector(`#map-city-${targetId}`));
  });

  it.each([
    { actionPoints: 0, troops: 6000, order: 'attack' as const },
    { actionPoints: 2, troops: 499, order: 'attack' as const },
  ])('does not offer an attack shortcut with $actionPoints actions and $troops soldiers', async ({ actionPoints, troops }) => {
    const { state, targetId } = campaignForOrder('attack');
    state.factions[state.playerFaction].actionPoints = actionPoints;
    state.cities.lujiang.troops = troops;
    const dispatch = vi.fn((_command: GameCommand) => true);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(CampaignHarness, { initialState: state, dispatch })));
    await act(async () => host!.querySelector(`#map-city-${targetId}`)!.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 420,
      clientY: 300,
    })));

    const actions = [...document.querySelectorAll<HTMLButtonElement>('.map-city-menu [role="menuitem"]')];
    expect(actions).toHaveLength(1);
    expect(actions[0].textContent).toContain('城池详情');
    expect(actions[0].textContent).not.toContain('出征');
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('dispatches patrol from the city panel and opens stratagem modal from enemy map menu', async () => {
    const { state, targetId } = campaignForOrder('attack');
    state.cities[targetId].owner = 'cao-wei';
    state.cities[state.selectedCityId].order = 50;
    state.factions[state.playerFaction].treaties['cao-wei'] = [];
    state.factions['cao-wei'].treaties[state.playerFaction] = [];
    const dispatch = vi.fn((_command: GameCommand) => true);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(CampaignHarness, { initialState: state, dispatch })));

    const patrolButton = [...host.querySelectorAll<HTMLButtonElement>('.city-action')]
      .find((button) => button.textContent?.includes('巡查安民'))!;
    await act(async () => patrolButton.click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'PATROL_CITY', cityId: state.selectedCityId });

    const target = host.querySelector<SVGGElement>(`#map-city-${targetId}`)!;
    await act(async () => target.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true, cancelable: true, clientX: 420, clientY: 300,
    })));
    const stratagemMenuBtn = [...document.querySelectorAll<HTMLButtonElement>('.map-city-menu [role="menuitem"]')]
      .find((button) => button.textContent?.includes('计略谋攻'))!;
    await act(async () => stratagemMenuBtn.click());
    expect(host.querySelector('.strategy-modal')?.textContent).toContain('计略 · 谋攻制敌');
  });

  it('dispatches troop training from the city panel and opens modals with desktop hotkeys', async () => {
    const { state } = campaignForOrder('attack');
    state.cities[state.selectedCityId].morale = 60;
    const dispatch = vi.fn((_command: GameCommand) => true);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(CampaignHarness, { initialState: state, dispatch })));

    const training = [...host.querySelectorAll<HTMLButtonElement>('.order-switch button')].find(button => button.textContent === '操练')!;
    await act(async () => training.click());
    expect(training.getAttribute('aria-pressed')).toBe('true');
    expect(dispatch).not.toHaveBeenCalled();
    const trainBtn = [...host.querySelectorAll<HTMLButtonElement>('.city-action')]
      .find((button) => button.textContent?.includes('练兵整训'))!;
    await act(async () => trainBtn.click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'TRAIN_TROOPS', cityId: state.selectedCityId });

    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true })));
    expect(host.querySelector('.strategy-modal')?.textContent).toContain('城池 · 天下总览');
  });

  it('keeps the chosen category across cities and updates terrain orders without spending actions', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const dispatch = vi.fn((_command: GameCommand) => true);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    const select = async (terrain: 'plain' | 'river') => {
      const city = Object.values(state.cities).find(c => c.owner === state.playerFaction && CITY_BY_ID[c.id].terrain === terrain)!;
      await act(async () => root!.render(createElement(CampaignHarness, { initialState: { ...state, selectedCityId: city.id }, dispatch })));
      return city.id;
    };
    await select('plain');
    expect(host.querySelector('.common-orders .troop-stepper')).toBeTruthy();
    expect(host.querySelectorAll('.city-actions .city-action')).toHaveLength(6);
    const groups = [...host.querySelectorAll<HTMLButtonElement>('.order-switch button')];
    expect(groups.map(b => b.textContent)).toEqual(['常用', '兵备', '操练', '民政', '钱粮']);
    for (const button of groups) {
      await act(async () => button.click());
      expect(host.querySelectorAll('.order-switch [aria-pressed="true"]')).toHaveLength(1);
      expect(host.querySelector(`[aria-label="${button.textContent}军令"] .city-action`)).toBeTruthy();
    }
    expect(host.querySelector('.order-grid')?.textContent).toContain('屯田');
    const cityId = await select('river');
    expect(host.querySelector('.order-grid')?.textContent).not.toContain('屯田');
    expect(dispatch).not.toHaveBeenCalled();
    await act(async () => host!.querySelector<HTMLButtonElement>('.order-grid [aria-label$="网鱼"]')!.click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'CAST_NET', cityId });
  });
});
