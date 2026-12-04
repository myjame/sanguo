import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CITY_BY_ID } from '../data/content';
import { createGameState } from '../engine/engine';
import { getMapCityOrders, getMapPopupOffset, getMapSecondaryOrders, MapCityMenu, type MapCityMenuAnchor } from './MapCityMenu';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('map city orders', () => {
  it('offers only orders that the selected friendly city can perform', () => {
    const state = createGameState('three-kingdoms-214', 'sun-wu', 971);
    const source = state.cities.lujiang;
    source.owner = state.playerFaction;
    source.troops = 500;
    state.selectedCityId = source.id;
    const [attackCityId, moveCityId] = CITY_BY_ID.lujiang.neighbors;
    state.cities[attackCityId].owner = null;
    state.cities[moveCityId].owner = state.playerFaction;
    state.factions[state.playerFaction].treaties['cao-wei'] = ['ceasefire'];
    for (const cityId of CITY_BY_ID.lujiang.neighbors.slice(2)) state.cities[cityId].owner = 'cao-wei';

    expect([...getMapCityOrders(state)]).toEqual([
      [attackCityId, 'attack'],
      [moveCityId, 'move'],
    ]);

    state.cities[attackCityId].owner = 'cao-wei';
    state.factions[state.playerFaction].treaties['cao-wei'] = ['ceasefire'];
    expect(getMapCityOrders(state).has(attackCityId)).toBe(false);
    expect(getMapCityOrders(state).get(moveCityId)).toBe('move');

    state.phase = 'ended';
    expect(getMapCityOrders(state).size).toBe(0);
  });

  it('requires a valid garrison and a remaining order before offering an attack', () => {
    const state = createGameState('three-kingdoms-214', 'sun-wu', 972);
    state.selectedCityId = 'lujiang';
    state.cities.lujiang.owner = state.playerFaction;
    state.cities.lujiang.troops = 499;
    state.cities.shouchun.owner = null;
    expect(getMapCityOrders(state).has('shouchun')).toBe(false);

    state.cities.lujiang.troops = 500;
    state.factions[state.playerFaction].actionPoints = 0;
    expect(getMapCityOrders(state).size).toBe(0);
  });

  it.each([
    { anchor: 4, area: 500, popup: 160, expected: 16 },
    { anchor: 490, area: 500, popup: 160, expected: 318 },
    { anchor: 250, area: 260, popup: 300, expected: 8 },
  ])('keeps a map popup in the available screen area', ({ anchor, area, popup, expected }) => {
    expect(getMapPopupOffset(anchor, area, popup)).toBe(expected);
  });
});

describe('map city context menu', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;
  let trigger: SVGGElement | undefined;
  let nextStop: HTMLButtonElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    trigger?.remove();
    nextStop?.remove();
    root = undefined;
    host = undefined;
    trigger = undefined;
    nextStop = undefined;
  });

  async function mount(order: 'attack' | 'move' | undefined) {
    trigger = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    trigger.setAttribute('tabindex', '-1');
    document.body.append(trigger);
    const anchor: MapCityMenuAnchor = { marker: trigger, cityId: 'shouchun', clientX: 420, clientY: 300 };
    const onClose = vi.fn();
    const onAction = vi.fn();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(MapCityMenu, {
      id: 'map-menu-test', anchor, cityName: '寿春', sourceName: '庐江', order, onClose, onAction,
    })));
    return { marker: trigger, onClose, onAction };
  }

  it('offers attack and details actions and returns focus to the city marker', async () => {
    const { marker, onAction } = await mount('attack');
    const menu = document.getElementById('map-menu-test')!;
    expect(menu.getAttribute('role')).toBe('menu');
    expect(menu.textContent).toContain('从庐江出发');
    const actions = [...menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
    expect(actions).toHaveLength(2);

    marker.focus();
    await act(async () => actions[0].dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(onAction).toHaveBeenCalledExactlyOnceWith('attack', 'shouchun');
    expect(document.activeElement).toBe(marker);
  });

  it('closes on Escape and opens a details-only menu when no order is valid', async () => {
    const { marker, onAction, onClose } = await mount(undefined);
    const menu = document.getElementById('map-menu-test')!;
    const actions = [...menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
    expect(actions).toHaveLength(1);
    expect(actions[0].textContent).toContain('城池详情');
    await act(async () => actions[0].dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Escape', bubbles: true, cancelable: true,
    })));
    expect(onClose).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(marker);
    expect(onAction).not.toHaveBeenCalled();
  });

  it('supports arrow-key navigation between available map orders', async () => {
    await mount('move');
    const menu = document.getElementById('map-menu-test')!;
    const actions = [...menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
    expect(actions).toHaveLength(2);
    await act(async () => actions[0].dispatchEvent(new KeyboardEvent('keydown', {
      key: 'ArrowDown', bubbles: true, cancelable: true,
    })));
    expect(document.activeElement).toBe(actions[1]);
  });

  it('moves focus to the next page control when Tab leaves a map order menu', async () => {
    const { marker, onClose } = await mount('attack');
    nextStop = document.createElement('button');
    nextStop.textContent = '下一个地图控件';
    nextStop.tabIndex = 0;
    Object.defineProperty(nextStop, 'getClientRects', { configurable: true, value: () => [new DOMRect()] });
    document.body.append(nextStop);
    const menu = document.getElementById('map-menu-test')!;
    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });

    await act(async () => menu.querySelector('button')!.dispatchEvent(event));

    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(nextStop);
    expect(document.activeElement).not.toBe(marker);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('computes secondary patrol and stratagem orders without changing primary orders', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 979);
    state.selectedCityId = 'xuchang';
    state.cities.xuchang.owner = 'cao-wei';
    state.cities.xuchang.order = 60;
    state.cities.wan.owner = 'shu-han';
    state.factions['cao-wei'].treaties['shu-han'] = [];
    state.factions['shu-han'].treaties['cao-wei'] = [];
    const secondary = getMapSecondaryOrders(state, 'xuchang');
    expect(secondary.get('xuchang')).toBe('patrol');
    expect(secondary.get('wan')).toBe('stratagem');
  });
});
