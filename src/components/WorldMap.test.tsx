import { act, createElement, Profiler } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CITIES, FACTIONS } from '../data/content';
import { createGameState, executeCommand } from '../engine/engine';
import type { GameState } from '../engine/types';
import { MAP_HEIGHT, MAP_WIDTH, projectCity } from './map-camera';
import { WorldMap } from './WorldMap';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function trackCityReads(state: GameState, onRead: () => void): GameState {
  return {
    ...state,
    cities: new Proxy(state.cities, {
      get(target, property, receiver) {
        if (typeof property === 'string' && Object.hasOwn(target, property)) onRead();
        return Reflect.get(target, property, receiver);
      },
    }),
  };
}

function mockMapAnimationFrame() {
  let pending: FrameRequestCallback | undefined;
  const requestFrame = vi.fn((callback: FrameRequestCallback) => {
    pending = callback;
    return 1;
  });
  vi.stubGlobal('requestAnimationFrame', requestFrame);
  vi.stubGlobal('cancelAnimationFrame', () => { pending = undefined; });
  return {
    requestFrame,
    runFrame() {
      const callback = pending;
      pending = undefined;
      callback?.(0);
    },
  };
}

describe('world map interactions', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    root = undefined;
    host = undefined;
  });

  it.each(['pointerup', 'pointercancel', 'lostpointercapture'])(
    'coalesces map drag updates and handles %s without selecting a city',
    async (endEvent) => {
      vi.useFakeTimers();
      const { requestFrame, runFrame } = mockMapAnimationFrame();
      const onSelect = vi.fn();
      const readCity = vi.fn();
      const state = createGameState('three-kingdoms-214', 'cao-wei', 953);
      state.selectedCityId = 'luoyang';
      host = document.createElement('div');
      document.body.append(host);
      root = createRoot(host);

      await act(async () => root!.render(createElement(WorldMap, { state: trackCityReads(state, readCity), onSelect })));
      const map = host.querySelector<SVGSVGElement>('.world-map')!;
      Object.defineProperty(map, 'getBoundingClientRect', {
        configurable: true,
        value: () => new DOMRect(0, 0, 680, 520),
      });
      const capturePointer = vi.fn();
      Object.defineProperty(map, 'setPointerCapture', { configurable: true, value: capturePointer });
      const city = host.querySelector<SVGGElement>('#map-city-xuchang')!;
      await act(async () => host!.querySelector<HTMLButtonElement>('[aria-label="放大地图"]')!.click());
      const initialView = map.getAttribute('viewBox')!.split(' ').map(Number);
      readCity.mockClear();
      const dispatchPointer = (target: SVGElement, type: string, clientX: number, clientY: number) => {
        const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY });
        Object.defineProperties(event, {
          pointerId: { value: 7 },
          isPrimary: { value: true },
        });
        target.dispatchEvent(event);
      };
      const clickCity = () => city.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));

      await act(async () => {
        dispatchPointer(city, 'pointerdown', 100, 100);
        dispatchPointer(city, 'pointermove', 102, 102);
      });
      expect(requestFrame).not.toHaveBeenCalled();
      expect(capturePointer).not.toHaveBeenCalled();

      await act(async () => {
        dispatchPointer(city, 'pointermove', 112, 114);
        dispatchPointer(map, 'pointermove', 124, 126);
      });
      expect(requestFrame).toHaveBeenCalledOnce();
      expect(capturePointer).toHaveBeenCalledExactlyOnceWith(7);
      expect(map.hasAttribute('data-dragging')).toBe(true);
      expect(map.getAttribute('viewBox')!.split(' ').map(Number)).toEqual(initialView);

      await act(async () => runFrame());
      const movedView = map.getAttribute('viewBox')!.split(' ').map(Number);
      expect(movedView[0]).toBeCloseTo(initialView[0] - 24 * initialView[2] / 680);
      expect(movedView[1]).toBeCloseTo(initialView[1] - 26 * initialView[3] / 520);
      expect(readCity).not.toHaveBeenCalled();

      await act(async () => {
        dispatchPointer(map, endEvent, 124, 126);
        clickCity();
      });
      expect(onSelect).not.toHaveBeenCalled();
      expect(map.hasAttribute('data-dragging')).toBe(false);
      expect(readCity).not.toHaveBeenCalled();

      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      await act(async () => {
        dispatchPointer(city, 'pointerdown', 108, 105);
        dispatchPointer(city, 'pointerup', 108, 105);
        clickCity();
      });
      expect(onSelect).toHaveBeenCalledExactlyOnceWith('xuchang');
    },
  );

  it('skips React commits while a drag continues past the map edge', async () => {
    const { runFrame } = mockMapAnimationFrame();
    const onRender = vi.fn();
    const onSelect = vi.fn();
    const state = createGameState('three-kingdoms-214', 'cao-wei', 955);
    state.selectedCityId = 'luoyang';
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(Profiler, { id: 'world-map', onRender },
      createElement(WorldMap, { state, onSelect }),
    )));

    const map = host.querySelector<SVGSVGElement>('.world-map')!;
    Object.defineProperty(map, 'getBoundingClientRect', { value: () => new DOMRect(0, 0, 680, 520) });
    Object.defineProperty(map, 'setPointerCapture', { value: vi.fn() });
    const zoomIn = host.querySelector<HTMLButtonElement>('[aria-label="放大地图"]')!;
    for (let step = 0; step < 3; step += 1) await act(async () => zoomIn.click());

    const dispatchPointer = (type: string, clientX: number) => {
      const event = new MouseEvent(type, { bubbles: true, clientX, clientY: 200 });
      Object.defineProperties(event, { pointerId: { value: 12 }, isPrimary: { value: true } });
      map.dispatchEvent(event);
    };
    const moveTo = (clientX: number) => act(async () => {
      dispatchPointer('pointermove', clientX);
      runFrame();
    });
    await act(async () => dispatchPointer('pointerdown', 100));
    onRender.mockClear();
    const initialView = map.getAttribute('viewBox');
    await moveTo(500);
    const edgeView = map.getAttribute('viewBox');
    expect(edgeView).not.toBe(initialView);
    expect(onRender).toHaveBeenCalledOnce();

    onRender.mockClear();
    await moveTo(550);
    await moveTo(600);
    expect(map.getAttribute('viewBox')).toBe(edgeView);
    expect(onRender).not.toHaveBeenCalled();

    await moveTo(140);
    expect(map.getAttribute('viewBox')).not.toBe(edgeView);
    expect(onRender).toHaveBeenCalledOnce();
    await act(async () => dispatchPointer('pointerup', 140));
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('hides decorative map artwork while retaining accessible city controls', async () => {
    const onSelect = vi.fn();
    const state = createGameState('three-kingdoms-214', 'cao-wei', 954);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(WorldMap, { state, onSelect })));

    const map = host.querySelector<SVGSVGElement>('.world-map')!;
    const background = map.querySelector(':scope > image');
    const roads = map.querySelector<SVGGElement>(':scope > g[transform="scale(1.36 1)"]');
    const cityControls = map.querySelectorAll<SVGGElement>('.map-city[role="button"][aria-label]');

    expect(background?.getAttribute('aria-hidden')).toBe('true');
    expect(roads?.getAttribute('aria-hidden')).toBe('true');
    expect(roads?.querySelectorAll('.map-road').length).toBeGreaterThan(0);
    expect(cityControls).toHaveLength(CITIES.length);
    expect([...cityControls].every((city) => !city.hasAttribute('aria-hidden'))).toBe(true);
  });

  it.each([
    { timing: 'before the final frame', frameRan: false },
    { timing: 'after the final frame but before React commits', frameRan: true },
  ])('moves keyboard focus to a visible city when the drag ends $timing', async ({ frameRan }) => {
    const { runFrame } = mockMapAnimationFrame();
    const state = createGameState('three-kingdoms-214', 'cao-wei', 955);
    state.selectedCityId = 'luoyang';
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(WorldMap, { state, onSelect: vi.fn() })));

    const map = host.querySelector<SVGSVGElement>('.world-map')!;
    Object.defineProperty(map, 'getBoundingClientRect', {
      configurable: true,
      value: () => new DOMRect(0, 0, 680, 520),
    });
    const zoomIn = host.querySelector<HTMLButtonElement>('[aria-label="放大地图"]')!;
    for (let step = 0; step < 7; step += 1) await act(async () => zoomIn.click());
    const oldFocus = host.querySelector<SVGGElement>('#map-city-luoyang')!;
    oldFocus.focus();

    const dispatchPointer = (type: string, clientX: number) => {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY: 120 });
      Object.defineProperties(event, { pointerId: { value: 11 }, isPrimary: { value: true } });
      map.dispatchEvent(event);
    };
    const capturePointer = vi.fn();
    Object.defineProperty(map, 'setPointerCapture', { configurable: true, value: capturePointer });
    await act(async () => {
      dispatchPointer('pointerdown', 100);
      dispatchPointer('pointermove', 500);
      if (frameRan) runFrame();
      dispatchPointer('pointerup', 500);
    });

    const view = map.getAttribute('viewBox')!.split(' ').map(Number);
    const focusedCity = host.querySelector<SVGGElement>('.map-city[tabindex="0"]')!;
    const point = projectCity(CITIES.find((city) => `map-city-${city.id}` === focusedCity.id)!);
    expect(capturePointer).toHaveBeenCalledOnce();
    expect(view[0]).toBeLessThan(point.x - 5);
    expect(view[0] + view[2]).toBeGreaterThan(point.x + 5);
    expect(view[1]).toBeLessThan(point.y - 5);
    expect(view[1] + view[3]).toBeGreaterThan(point.y + 5);
    expect(document.activeElement).toBe(focusedCity);
    expect(focusedCity.id).not.toBe(oldFocus.id);
  });

  it('skips city comparisons during battle ticks and refreshes when the battle resolves', async () => {
    let cityReads = 0;
    const campaign = createGameState('three-kingdoms-214', 'sun-wu', 932);
    campaign.selectedCityId = 'lujiang';
    campaign.cities.lujiang.troops = 5000;
    campaign.cities.shouchun.troops = 3000;
    campaign.cities.shouchun.fort = 3;
    const started = executeCommand(campaign, {
      type: 'START_ATTACK', fromId: 'lujiang', toId: 'shouchun', amount: 3000,
      commanderId: campaign.factions['sun-wu'].roster[0],
    });
    expect(started.error).toBeUndefined();
    const running = executeCommand(started.state, { type: 'BATTLE_PAUSE' });
    expect(running.state.phase).toBe('battle');

    const onSelect = vi.fn();
    const render = (state: GameState) => root!.render(createElement(WorldMap, {
      state: trackCityReads(state, () => { cityReads += 1; }), onSelect,
    }));
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    let state = running.state;
    await act(async () => render(state));
    cityReads = 0;

    for (let tick = 0; tick < 3; tick += 1) {
      state = executeCommand(state, { type: 'BATTLE_TICK' }).state;
      expect(state.phase).toBe('battle');
      cityReads = 0;
      await act(async () => render(state));
      expect(cityReads).toBe(0);
    }

    const troopsBeforeResolution = [...host!.querySelectorAll<HTMLOptionElement>('.map-city-picker option')]
      .find((option) => option.value === 'lujiang')!.textContent;
    state = executeCommand(state, { type: 'BATTLE_RETREAT' }).state;
    expect(state.phase).toBe('planning');
    cityReads = 0;
    await act(async () => render(state));

    expect(cityReads).toBeGreaterThan(0);
    const sourceCityOption = [...host!.querySelectorAll<HTMLOptionElement>('.map-city-picker option')]
      .find((option) => option.value === 'lujiang')!;
    expect(sourceCityOption.textContent).toContain(state.cities.lujiang.troops.toLocaleString());
    expect(sourceCityOption.textContent).not.toBe(troopsBeforeResolution);
  });

  it('moves focus and selection to the first or last city with Home and End', async () => {
    const onSelect = vi.fn();
    const state = createGameState('three-kingdoms-214', 'cao-wei', 915);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(WorldMap, { state, onSelect })));
    const focusedCity = host.querySelector<SVGGElement>('.map-city[tabindex="0"]')!;
    const lastCityId = CITIES[CITIES.length - 1].id;

    await act(async () => {
      focusedCity.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    });

    expect(onSelect).toHaveBeenLastCalledWith(lastCityId);
    expect(document.activeElement?.id).toBe(`map-city-${lastCityId}`);
    expect(host.querySelector(`#map-city-${lastCityId}`)?.getAttribute('tabindex')).toBe('0');

    const lastCity = host.querySelector<SVGGElement>(`#map-city-${lastCityId}`)!;
    const firstCityId = CITIES[0].id;
    await act(async () => {
      lastCity.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
    });

    expect(onSelect).toHaveBeenLastCalledWith(firstCityId);
    expect(document.activeElement?.id).toBe(`map-city-${firstCityId}`);
    expect(host.querySelector(`#map-city-${firstCityId}`)?.getAttribute('tabindex')).toBe('0');
  });

  it('keeps keyboard focus synchronized when a city is selected by pointer', async () => {
    const onSelect = vi.fn();
    const state = createGameState('three-kingdoms-214', 'cao-wei', 915);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(WorldMap, { state, onSelect })));
    expect(host.querySelectorAll('.map-city[aria-pressed="true"]')).toHaveLength(1);
    expect(host.querySelector(`#map-city-${state.selectedCityId}`)?.getAttribute('aria-pressed')).toBe('true');
    const selectedId = CITIES.find((city) => city.id !== state.selectedCityId)!.id;
    await act(async () => {
      host!.querySelector(`#map-city-${selectedId}`)!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(onSelect).toHaveBeenCalledWith(selectedId);
    expect(document.activeElement?.id).toBe(`map-city-${selectedId}`);
    expect(host.querySelector(`#map-city-${selectedId}`)?.getAttribute('tabindex')).toBe('0');

    const nextState = { ...state, selectedCityId: selectedId };
    await act(async () => root!.render(createElement(WorldMap, { state: nextState, onSelect })));
    expect(host.querySelectorAll('.map-city[aria-pressed="true"]')).toHaveLength(1);
    expect(host.querySelector(`#map-city-${state.selectedCityId}`)?.getAttribute('aria-pressed')).toBe('false');
    expect(host.querySelector(`#map-city-${selectedId}`)?.getAttribute('aria-pressed')).toBe('true');
  });

  it('selects a city when its map label or troop count is clicked', async () => {
    const onSelect = vi.fn();
    const state = createGameState('three-kingdoms-214', 'cao-wei', 915);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(WorldMap, { state, onSelect })));
    const selectedCityId = CITIES.find((city) => city.id !== state.selectedCityId)!.id;
    const city = host.querySelector<SVGGElement>(`#map-city-${selectedCityId}`)!;
    await act(async () => host!.querySelector<HTMLButtonElement>('[aria-label="放大地图"]')!.click());
    await act(async () => host!.querySelector<HTMLButtonElement>('[aria-label="放大地图"]')!.click());

    await act(async () => city.querySelector('.map-city-name')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(onSelect).toHaveBeenLastCalledWith(selectedCityId);
    expect(document.activeElement?.id).toBe(`map-city-${selectedCityId}`);

    await act(async () => city.querySelector('.map-city-troops')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(onSelect).toHaveBeenCalledTimes(2);
    expect(onSelect).toHaveBeenLastCalledWith(selectedCityId);
    expect(document.activeElement?.id).toBe(`map-city-${selectedCityId}`);
  });

  it('precomputes the nearest city for each map direction', async () => {
    const onSelect = vi.fn();
    const state = createGameState('three-kingdoms-214', 'cao-wei', 915);
    state.selectedCityId = 'luoyang';
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(WorldMap, { state, onSelect })));
    const origin = host.querySelector<SVGGElement>('#map-city-luoyang')!;
    const destinations = new Map([
      ['ArrowUp', 'pingyuan'],
      ['ArrowRight', 'xuchang'],
      ['ArrowDown', 'wan'],
      ['ArrowLeft', 'hongnong'],
    ]);

    for (const [key, cityId] of destinations) {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      await act(async () => origin.dispatchEvent(event));
      expect(event.defaultPrevented).toBe(true);
      expect(onSelect).toHaveBeenLastCalledWith(cityId);
      expect(document.activeElement?.id).toBe(`map-city-${cityId}`);
    }
  });

  it('keeps focus on an edge city when no city lies in the pressed direction', async () => {
    const onSelect = vi.fn();
    const state = createGameState('three-kingdoms-214', 'cao-wei', 915);
    state.selectedCityId = 'kuaiji';
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(WorldMap, { state, onSelect })));
    const edgeCity = host.querySelector<SVGGElement>('#map-city-kuaiji')!;
    edgeCity.focus();
    const event = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
    await act(async () => edgeCity.dispatchEvent(event));

    expect(event.defaultPrevented).toBe(true);
    expect(onSelect).not.toHaveBeenCalled();
    expect(document.activeElement?.id).toBe('map-city-kuaiji');
  });

  it('provides a native picker for all cities with ownership and troop details', async () => {
    const onSelect = vi.fn();
    const state = createGameState('three-kingdoms-214', 'cao-wei', 915);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(WorldMap, { state, onSelect })));
    const picker = host.querySelector<HTMLSelectElement>('.map-city-picker')!;
    const options = [...picker.options];
    const selectedDefinition = CITIES.find((city) => city.id === state.selectedCityId)!;
    const selectedCity = state.cities[selectedDefinition.id];
    const selectedFaction = FACTIONS.find((faction) => faction.id === selectedCity.owner);
    const selectedOption = options.find((option) => option.value === state.selectedCityId)!;

    expect(options).toHaveLength(42);
    expect(picker.value).toBe(state.selectedCityId);
    expect(selectedOption.textContent).toContain('当前选中');
    expect(selectedOption.textContent).toContain(selectedFaction?.name ?? '中立');
    expect(selectedOption.textContent).toContain(Math.round(selectedCity.troops).toLocaleString());

    const nextCity = CITIES.find((city) => city.id !== state.selectedCityId)!;
    const nativeValueSetter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
    await act(async () => {
      nativeValueSetter?.call(picker, nextCity.id);
      picker.dispatchEvent(new Event('change', { bubbles: true }));
    });

    expect(onSelect).toHaveBeenCalledWith(nextCity.id);
  });

  it.each([
    { width: 680, height: 520, tapOffset: 18 },
    { width: 320, height: 236, tapOffset: 8 },
  ])('selects the nearest city from a nearby tap on a $width-pixel map', async ({ width, height, tapOffset }) => {
    const onSelect = vi.fn();
    const state = createGameState('three-kingdoms-214', 'cao-wei', 915);
    const city = CITIES.find((definition) => definition.id === 'xuchang')!;
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(WorldMap, { state, onSelect })));

    const map = host.querySelector<SVGSVGElement>('.world-map')!;
    const bounds = new DOMRect(0, 0, width, height);
    Object.defineProperty(map, 'getBoundingClientRect', { configurable: true, value: () => bounds });
    const [viewX, viewY, viewWidth, viewHeight] = map.getAttribute('viewBox')!.split(' ').map(Number);
    const scale = Math.min(width / viewWidth, height / viewHeight);
    const offsetX = (width - viewWidth * scale) / 2;
    const offsetY = (height - viewHeight * scale) / 2;
    const point = projectCity(city);
    const event = new MouseEvent('click', {
      bubbles: true,
      clientX: offsetX + (point.x - viewX) * scale - tapOffset,
      clientY: offsetY + (point.y - viewY) * scale,
    });

    await act(async () => map.dispatchEvent(event));

    expect(onSelect).toHaveBeenCalledExactlyOnceWith(city.id);
    expect(document.activeElement?.id).toBe(`map-city-${city.id}`);

    await act(async () => map.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 0, clientY: 0 })));

    expect(onSelect).toHaveBeenCalledExactlyOnceWith(city.id);
  });

  it('only uses visible city centers for nearby taps on a zoomed map', async () => {
    const onSelect = vi.fn();
    const state = createGameState('three-kingdoms-214', 'cao-wei', 915);
    state.selectedCityId = 'luoyang';
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(WorldMap, { state, onSelect })));
    const map = host.querySelector<SVGSVGElement>('.world-map')!;
    const zoomIn = host.querySelector<HTMLButtonElement>('[aria-label="放大地图"]')!;
    for (let step = 0; step < 14; step += 1) await act(async () => zoomIn.click());

    const [viewX, viewY, viewWidth] = map.getAttribute('viewBox')!.split(' ').map(Number);
    const bounds = new DOMRect(12, 28, 320, 320 * MAP_HEIGHT / MAP_WIDTH);
    Object.defineProperty(map, 'getBoundingClientRect', { configurable: true, value: () => bounds });
    const scale = bounds.width / viewWidth;
    const cityPoint = (id: string) => projectCity(CITIES.find((definition) => definition.id === id)!);
    const tap = (clientX: number, mapY: number) => act(async () => map.dispatchEvent(new MouseEvent('click', {
      bubbles: true,
      clientX,
      clientY: bounds.top + (mapY - viewY) * scale,
    })));

    const outside = cityPoint('jinyang');
    expect(outside.x).toBeLessThan(viewX);
    expect((viewX - outside.x) * scale + 1).toBeLessThan(24);
    await tap(bounds.left + 1, outside.y);
    expect(onSelect).not.toHaveBeenCalled();

    const inside = cityPoint('changan');
    await tap(bounds.left + (inside.x - viewX) * scale + 4, inside.y);
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('changan');
    expect(document.activeElement?.id).toBe('map-city-changan');
  });

  it('highlights roads to adjacent cities and announces their relationship to the selection', async () => {
    const onSelect = vi.fn();
    const state = createGameState('three-kingdoms-214', 'cao-wei', 921);
    const render = (nextState: typeof state) => root!.render(createElement(WorldMap, { state: nextState, onSelect }));
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => render(state));

    const selectedCity = CITIES.find((city) => city.id === state.selectedCityId)!;
    expect(host.querySelectorAll('.map-road-selected')).toHaveLength(selectedCity.neighbors.length);
    expect(host.querySelectorAll('.map-city.neighbor-city .neighbor-ring')).toHaveLength(selectedCity.neighbors.length);
    for (const neighborId of selectedCity.neighbors) {
      const neighbor = host.querySelector<SVGGElement>(`#map-city-${neighborId}`)!;
      expect(neighbor.getAttribute('aria-label')).toContain('与当前城池相邻');
      expect([...host.querySelectorAll('option')].find((option) => option.value === neighborId)?.textContent)
        .toContain('相邻城池');
    }

    const nextState = { ...state, selectedCityId: selectedCity.neighbors[0] };
    await act(async () => render(nextState));

    expect(host.querySelectorAll('.map-road-selected')).toHaveLength(
      CITIES.find((city) => city.id === nextState.selectedCityId)!.neighbors.length,
    );
    expect(host.querySelector(`#map-city-${state.selectedCityId}`)?.classList.contains('neighbor-city')).toBe(true);
  });

  it('announces siege pressure in the map and city picker', async () => {
    const onSelect = vi.fn();
    const state = createGameState('three-kingdoms-214', 'cao-wei', 916);
    const besiegedCity = CITIES.find((city) => state.cities[city.id].owner && state.cities[city.id].owner !== state.playerFaction)!;
    state.cities[besiegedCity.id].siege = 3;
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(WorldMap, { state, onSelect })));

    expect(host.querySelector(`#map-city-${besiegedCity.id}`)?.getAttribute('aria-label')).toContain('围城压力 3/3');
    expect([...host.querySelectorAll('option')].find((option) => option.value === besiegedCity.id)?.textContent).toContain('围城压力 3/3');
  });

  it('shows current city intelligence on hover without selecting the city', async () => {
    const onSelect = vi.fn();
    const state = createGameState('three-kingdoms-214', 'cao-wei', 916);
    Object.assign(state.cities.shouchun, { troops: 4321, order: 82, fort: 3, siege: 3 });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    const render = (nextState: typeof state) => root!.render(createElement(WorldMap, { state: nextState, onSelect }));

    await act(async () => render(state));

    const canvas = host.querySelector<HTMLDivElement>('.map-canvas-wrap')!;
    Object.defineProperty(canvas, 'getBoundingClientRect', {
      configurable: true,
      value: () => new DOMRect(0, 0, 400, 300),
    });
    const city = host.querySelector<SVGGElement>('#map-city-shouchun')!;
    const hoverCity = async (clientX: number, clientY: number, pointerType = 'mouse') => {
      const event = new MouseEvent('pointerover', { bubbles: true, clientX, clientY });
      Object.defineProperty(event, 'pointerType', { value: pointerType });
      await act(async () => city.dispatchEvent(event));
    };

    await hoverCity(24, 28);
    const tooltip = host.querySelector<HTMLDivElement>('.map-city-tooltip')!;
    Object.defineProperty(tooltip, 'offsetWidth', { configurable: true, value: 180 });
    Object.defineProperty(tooltip, 'offsetHeight', { configurable: true, value: 124 });
    await hoverCity(24, 28);

    expect(tooltip.textContent).toContain('寿春');
    expect(tooltip.textContent).toContain('江河');
    expect(tooltip.textContent).toContain('4,321 人');
    expect(tooltip.textContent).toContain('民心82');
    expect(tooltip.textContent).toContain('城防3 级');
    expect(tooltip.textContent).toContain('围城压力3/3');
    expect(tooltip.getAttribute('aria-hidden')).toBe('true');
    expect(tooltip.style.left).toBe('36px');
    expect(tooltip.style.top).toBe('40px');
    expect(onSelect).not.toHaveBeenCalled();

    await hoverCity(390, 290);
    expect(tooltip.style.left).toBe('198px');
    expect(tooltip.style.top).toBe('154px');

    const updatedState = structuredClone(state);
    updatedState.cities.shouchun.order = 47;
    updatedState.cities.shouchun.fort = 1;
    await act(async () => render(updatedState));
    expect(host.querySelector('.map-city-tooltip')?.textContent).toContain('民心47');
    expect(host.querySelector('.map-city-tooltip')?.textContent).toContain('城防1 级');
    expect(city.getAttribute('aria-label')).toContain('民心 47');
    expect(city.getAttribute('aria-label')).toContain('城防 1 级');

    const leave = new MouseEvent('pointerout', { bubbles: true, relatedTarget: canvas });
    await act(async () => city.dispatchEvent(leave));
    expect(host.querySelector('.map-city-tooltip')).toBeNull();
  });

  it('does not show hover intelligence for touch input and dismisses it with Escape', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 916);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(WorldMap, { state, onSelect: vi.fn() })));

    const city = host.querySelector<SVGGElement>('#map-city-luoyang')!;
    const touchHover = new MouseEvent('pointerover', { bubbles: true, clientX: 32, clientY: 32 });
    Object.defineProperty(touchHover, 'pointerType', { value: 'touch' });
    await act(async () => city.dispatchEvent(touchHover));
    expect(host.querySelector('.map-city-tooltip')).toBeNull();

    const mouseHover = new MouseEvent('pointerover', { bubbles: true, clientX: 32, clientY: 32 });
    Object.defineProperty(mouseHover, 'pointerType', { value: 'mouse' });
    await act(async () => city.dispatchEvent(mouseHover));
    expect(host.querySelector('.map-city-tooltip')).not.toBeNull();

    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(host.querySelector('.map-city-tooltip')).toBeNull();
  });

  it('switches between faction, troop, order, and fort map overlays', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 958);
    const ownedCities = CITIES.filter((definition) => state.cities[definition.id].owner === state.playerFaction).slice(0, 4);
    expect(ownedCities).toHaveLength(4);
    Object.assign(state.cities[ownedCities[0].id], { troops: 2999, order: 39, fort: 1, prosperity: 54 });
    Object.assign(state.cities[ownedCities[1].id], { troops: 3000, order: 39.6, fort: 2, prosperity: 55 });
    Object.assign(state.cities[ownedCities[2].id], { troops: 10000, order: 40, fort: 5, prosperity: 80 });
    Object.assign(state.cities[ownedCities[3].id], { troops: 10001, order: 70, fort: 7, prosperity: 86, specialty: 'granary' });
    const onSelect = vi.fn();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(WorldMap, { state, onSelect })));

    const overlayPicker = host.querySelector<HTMLSelectElement>('[aria-label="地图信息图层"]')!;
    const overlayDescription = () => document.getElementById(overlayPicker.getAttribute('aria-describedby')!)!.textContent;
    const cityLabel = (cityId: string) => host!.querySelector<SVGGElement>(`#map-city-${cityId}`)!.getAttribute('aria-label');
    const cityClass = (cityId: string) => host!.querySelector<SVGGElement>(`#map-city-${cityId}`)!.classList;
    const markerRadius = (cityId: string) => Number(host!.querySelector<SVGCircleElement>(`#map-city-${cityId} .city-dot`)!.getAttribute('r'));
    const expectedRadius = (tier: 'low' | 'medium' | 'high', cityId: string) => {
      const radius = { low: 1.15, medium: 1.45, high: 1.75 }[tier];
      return radius + (cityId === state.selectedCityId ? 0.15 : 0);
    };
    const chooseOverlay = async (mode: string) => {
      await act(async () => {
        overlayPicker.value = mode;
        overlayPicker.dispatchEvent(new Event('change', { bubbles: true }));
      });
    };

    expect(overlayPicker.value).toBe('faction');
    expect(host.querySelector('.map-legend')?.textContent).toContain('我方');
    expect(host.querySelector('.map-legend')?.textContent).toContain('其他势力');
    expect(overlayDescription()).toContain('势力图层按归属着色');
    expect(overlayPicker.getAttribute('aria-describedby')).toBeTruthy();
    expect(cityClass(ownedCities[0].id).contains('map-overlay-troops-low')).toBe(false);

    await chooseOverlay('troops');
    expect(cityClass(ownedCities[0].id).contains('map-overlay-troops-low')).toBe(true);
    expect(cityClass(ownedCities[1].id).contains('map-overlay-troops-medium')).toBe(true);
    expect(cityClass(ownedCities[2].id).contains('map-overlay-troops-high')).toBe(true);
    expect(markerRadius(ownedCities[0].id)).toBeCloseTo(expectedRadius('low', ownedCities[0].id));
    expect(markerRadius(ownedCities[1].id)).toBeCloseTo(expectedRadius('medium', ownedCities[1].id));
    expect(markerRadius(ownedCities[2].id)).toBeCloseTo(expectedRadius('high', ownedCities[2].id));
    expect(host.querySelector('.map-legend')?.textContent).toContain('0 至 2,999 人');
    expect(host.querySelector('.map-legend')?.textContent).toContain('3,000 至 9,999 人');
    expect(host.querySelector('.map-legend')?.textContent).toContain('10,000 人及以上');
    expect(overlayDescription()).toContain('标记越大，数值越高');
    expect(cityLabel(ownedCities[0].id)).toContain('驻军 2,999 人（低档）');
    expect(cityLabel(ownedCities[1].id)).toContain('驻军 3,000 人（中档）');
    expect(cityLabel(ownedCities[2].id)).toContain('驻军 10,000 人（高档）');
    expect(cityLabel(ownedCities[3].id)).toContain('驻军 10,001 人（高档）');

    await chooseOverlay('order');
    expect(cityClass(ownedCities[0].id).contains('map-overlay-order-low')).toBe(true);
    expect(cityClass(ownedCities[1].id).contains('map-overlay-order-medium')).toBe(true);
    expect(cityClass(ownedCities[2].id).contains('map-overlay-order-medium')).toBe(true);
    expect(cityClass(ownedCities[3].id).contains('map-overlay-order-high')).toBe(true);
    expect(markerRadius(ownedCities[0].id)).toBeCloseTo(expectedRadius('low', ownedCities[0].id));
    expect(markerRadius(ownedCities[1].id)).toBeCloseTo(expectedRadius('medium', ownedCities[1].id));
    expect(markerRadius(ownedCities[2].id)).toBeCloseTo(expectedRadius('medium', ownedCities[2].id));
    expect(markerRadius(ownedCities[3].id)).toBeCloseTo(expectedRadius('high', ownedCities[3].id));
    expect(host.querySelector('.map-legend')?.textContent).toContain('0 至 39');
    expect(host.querySelector('.map-legend')?.textContent).toContain('40 至 69');
    expect(host.querySelector('.map-legend')?.textContent).toContain('70 及以上');
    expect(overlayDescription()).toContain('低档 0 至 39，中档 40 至 69，高档 70 及以上');
    expect(cityLabel(ownedCities[0].id)).toContain('民心 39（低档）');
    expect(cityLabel(ownedCities[1].id)).toContain('民心 40（中档）');
    expect(cityLabel(ownedCities[2].id)).toContain('民心 40（中档）');
    expect(cityLabel(ownedCities[3].id)).toContain('民心 70（高档）');

    await chooseOverlay('fort');
    expect(cityClass(ownedCities[0].id).contains('map-overlay-fort-low')).toBe(true);
    expect(cityClass(ownedCities[1].id).contains('map-overlay-fort-medium')).toBe(true);
    expect(cityClass(ownedCities[2].id).contains('map-overlay-fort-high')).toBe(true);
    expect(markerRadius(ownedCities[0].id)).toBeCloseTo(expectedRadius('low', ownedCities[0].id));
    expect(markerRadius(ownedCities[1].id)).toBeCloseTo(expectedRadius('medium', ownedCities[1].id));
    expect(markerRadius(ownedCities[2].id)).toBeCloseTo(expectedRadius('high', ownedCities[2].id));
    expect(host.querySelector('.map-legend')?.textContent).toContain('0 至 1 级');
    expect(host.querySelector('.map-legend')?.textContent).toContain('2 至 4 级');
    expect(host.querySelector('.map-legend')?.textContent).toContain('5 级及以上');
    expect(overlayDescription()).toContain('城防图层');
    expect(cityLabel(ownedCities[0].id)).toContain('城防 1 级（低档）');
    expect(cityLabel(ownedCities[1].id)).toContain('城防 2 级（中档）');
    expect(cityLabel(ownedCities[2].id)).toContain('城防 5 级（高档）');

    await chooseOverlay('prosperity');
    expect(cityClass(ownedCities[0].id).contains('map-overlay-prosperity-low')).toBe(true);
    expect(cityClass(ownedCities[1].id).contains('map-overlay-prosperity-medium')).toBe(true);
    expect(cityClass(ownedCities[2].id).contains('map-overlay-prosperity-high')).toBe(true);
    expect(markerRadius(ownedCities[0].id)).toBeCloseTo(expectedRadius('low', ownedCities[0].id));
    expect(markerRadius(ownedCities[1].id)).toBeCloseTo(expectedRadius('medium', ownedCities[1].id));
    expect(markerRadius(ownedCities[2].id)).toBeCloseTo(expectedRadius('high', ownedCities[2].id));
    expect(host.querySelector('.map-legend')?.textContent).toContain('0 至 54%');
    expect(host.querySelector('.map-legend')?.textContent).toContain('55 至 79%');
    expect(host.querySelector('.map-legend')?.textContent).toContain('80%及以上');
    expect(overlayDescription()).toContain('繁荣图层');
    expect(cityLabel(ownedCities[0].id)).toContain('繁荣 54%（低档）');
    expect(cityLabel(ownedCities[1].id)).toContain('繁荣 55%（中档）');
    expect(cityLabel(ownedCities[2].id)).toContain('繁荣 80%（高档）');
    expect(cityLabel(ownedCities[3].id)).toContain('督府 军屯大仓');
    expect(host.querySelector(`#map-city-${ownedCities[3].id} .specialty-ring`)).not.toBeNull();
    expect(host.querySelector(`#map-city-${ownedCities[3].id} .metropolis-ring`)).not.toBeNull();

    expect(host.querySelector(`#map-city-${state.selectedCityId}`)?.getAttribute('aria-pressed')).toBe('true');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('associates unique current overlay descriptions with each map and its layer picker', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 959);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement('div', null,
      createElement(WorldMap, { state, onSelect: vi.fn() }),
      createElement(WorldMap, { state, onSelect: vi.fn() }),
    )));

    const maps = host.querySelectorAll('.world-map');
    const pickers = host.querySelectorAll<HTMLSelectElement>('[aria-label="地图信息图层"]');
    const firstDescriptionId = pickers[0].getAttribute('aria-describedby');
    const secondDescriptionId = pickers[1].getAttribute('aria-describedby');

    expect(firstDescriptionId).not.toBe(secondDescriptionId);
    expect(firstDescriptionId && document.getElementById(firstDescriptionId)?.textContent).toContain('势力图层');
    expect(secondDescriptionId && document.getElementById(secondDescriptionId)?.textContent).toContain('势力图层');
    expect(maps[0].getAttribute('aria-describedby')?.split(' ')).toContain(firstDescriptionId);
    expect(maps[1].getAttribute('aria-describedby')?.split(' ')).toContain(secondDescriptionId);
  });

  it('highlights actual holdings without changing cities and clears the emphasis on layer change', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 916);
    state.cities.xuchang.owner = null;
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    const onSelect = vi.fn();
    await act(async () => root!.render(createElement(WorldMap, { state, onSelect })));
    const buttons = [...host.querySelectorAll<HTMLButtonElement>('.holding-key button')];
    expect(buttons.reduce((sum, b) => sum + Number(b.querySelector('b')!.textContent), 0)).toBe(CITIES.length);
    const neutral = buttons.find(b => b.textContent?.includes('中立'))!;
    await act(async () => neutral.click());
    expect(host.querySelector('#map-city-xuchang')?.classList.contains('holding-highlight')).toBe(true);
    await act(async () => buttons[0].click());
    expect(neutral.getAttribute('aria-pressed')).toBe('false');
    expect(host.querySelectorAll('.holding-highlight')).toHaveLength(CITIES.filter(c => state.cities[c.id].owner === state.playerFaction).length);
    await act(async () => buttons[0].click());
    expect(host.querySelector('.holding-highlight')).toBeNull();
    await act(async () => neutral.click());
    const layer = host.querySelector<HTMLSelectElement>('[aria-label="地图信息图层"]')!;
    await act(async () => { layer.value = 'troops'; layer.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(host.querySelector('.holding-highlight')).toBeNull();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('keeps city labels readable at the largest mobile text size', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 916);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(WorldMap, { state, onSelect: vi.fn() })));

    const maximumMobileFontSize = 3.8;
    const labelPositions = CITIES.map((city) => {
      const label = host!.querySelector<SVGTextElement>(`#map-city-${city.id} .map-city-name`)!;
      return {
        city,
        x: projectCity(city).x + Number(label.getAttribute('x')),
        y: city.y + Number(label.getAttribute('y')),
      };
    });

    expect(labelPositions).toHaveLength(CITIES.length);
    for (let index = 0; index < labelPositions.length; index += 1) {
      const first = labelPositions[index];
      expect(host.querySelector(`#map-city-${first.city.id} .map-city-name`)?.textContent).toBe(first.city.name);
      for (const second of labelPositions.slice(index + 1)) {
        const horizontalClearance = (first.city.name.length + second.city.name.length) / 2 * maximumMobileFontSize + 0.65;
        const verticalClearance = 4.5;
        const separatedHorizontally = Math.abs(first.x - second.x) >= horizontalClearance;
        const separatedVertically = Math.abs(first.y - second.y) >= verticalClearance;
        expect(separatedHorizontally || separatedVertically, `${first.city.name} / ${second.city.name}`)
          .toBe(true);
      }
    }

    const wulingLabel = host.querySelector<SVGTextElement>('#map-city-wuling .map-city-name');
    const yonganLabel = host.querySelector<SVGTextElement>('#map-city-yongan .map-city-name');
    expect(wulingLabel?.textContent).toBe('武陵');
    expect(yonganLabel?.textContent).toBe('永安');
    expect(host.querySelector('#map-city-wuling')?.getAttribute('aria-label')).toContain('武陵');
    expect(host.querySelector('#map-city-yongan')?.getAttribute('aria-label')).toContain('永安');
  });

  it('keeps every selected city visible at maximum zoom and can restore the full map', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 918);
    const onSelect = vi.fn();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    const render = (nextState: typeof state) => root!.render(createElement(WorldMap, { state: nextState, onSelect }));
    await act(async () => render(state));
    const zoomIn = host.querySelector<HTMLButtonElement>('[aria-label="放大地图"]')!;
    for (let step = 0; step < 14; step += 1) await act(async () => zoomIn.click());
    expect(zoomIn.disabled).toBe(true);
    expect(host.querySelector('.map-zoom-reset')?.textContent).toBe('300%');

    for (const city of CITIES) {
      const selected = { ...state, selectedCityId: city.id };
      await act(async () => render(selected));
      expect(host.querySelectorAll('.map-road-selected'), city.name).toHaveLength(city.neighbors.length);
      expect(host.querySelectorAll('.map-city.neighbor-city'), city.name).toHaveLength(city.neighbors.length);
      const [x, y, width, height] = host!.querySelector('.world-map')!.getAttribute('viewBox')!.split(' ').map(Number);
      // The city marker and its label margin stay inside the visible map.
      const point = projectCity(city);
      expect(point.x - 5, city.name).toBeGreaterThanOrEqual(x);
      expect(point.x + 5, city.name).toBeLessThanOrEqual(x + width);
      expect(city.y - 5, city.name).toBeGreaterThanOrEqual(y);
      expect(city.y + 5, city.name).toBeLessThanOrEqual(y + height);
    }
    await act(async () => host!.querySelector<HTMLButtonElement>('.map-zoom-reset')!.click());
    expect(host.querySelector('.world-map')?.getAttribute('viewBox')).toBe(`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`);
    expect(zoomIn.disabled).toBe(false);
    expect(onSelect).not.toHaveBeenCalled();
    const zoomOut = host.querySelector<HTMLButtonElement>('[aria-label="缩小地图"]')!;
    await act(async () => zoomOut.click());
    expect(zoomOut.disabled).toBe(true);
    const [x, y, width] = host.querySelector('.world-map')!.getAttribute('viewBox')!.split(' ').map(Number);
    expect(x).toBeLessThan(0);
    expect(y).toBeLessThan(0);
    expect(width).toBeGreaterThan(100);
  });

  it('moves the zoomed map with keyboard focus and the native city picker', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 919);
    state.selectedCityId = 'luoyang';
    const onSelect = vi.fn();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(WorldMap, { state, onSelect })));
    const zoomIn = host.querySelector<HTMLButtonElement>('[aria-label="放大地图"]')!;
    for (let step = 0; step < 14; step += 1) await act(async () => zoomIn.click());
    const assertVisible = (cityId: string) => {
      const city = CITIES.find((definition) => definition.id === cityId)!;
      const [x, y, width, height] = host!.querySelector('.world-map')!.getAttribute('viewBox')!.split(' ').map(Number);
      const point = projectCity(city);
      expect(point.x).toBeGreaterThanOrEqual(x);
      expect(point.x).toBeLessThanOrEqual(x + width);
      expect(city.y).toBeGreaterThanOrEqual(y);
      expect(city.y).toBeLessThanOrEqual(y + height);
    };
    const origin = host.querySelector('#map-city-luoyang')!;
    await act(async () => origin.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true })));
    expect(onSelect).toHaveBeenLastCalledWith('beiping');
    assertVisible('beiping');
    expect(document.activeElement?.id).toBe('map-city-beiping');
    const picker = host.querySelector<HTMLSelectElement>('.map-city-picker')!;
    await act(async () => {
      picker.value = 'yunnan';
      picker.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(onSelect).toHaveBeenLastCalledWith('yunnan');
    assertVisible('yunnan');
  });

  it('shows exact small garrisons and identifies ten-thousand abbreviations as estimates', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 920);
    const amounts = [1, 49, 149, 9950, 9999, 12345];
    amounts.forEach((troops, index) => { state.cities[CITIES[index].id].troops = troops; });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(WorldMap, { state, onSelect: vi.fn() })));
    expect(host.querySelector('.map-city-troops')).toBeNull();
    const zoomIn = host.querySelector<HTMLButtonElement>('[aria-label="放大地图"]')!;
    for (let step = 0; step < 4; step += 1) await act(async () => zoomIn.click());
    amounts.forEach((troops, index) => {
      const city = host!.querySelector(`#map-city-${CITIES[index].id}`)!;
      expect(city.querySelector('.map-city-troops')?.textContent).toBe(index === 5 ? '1.2万' : troops.toLocaleString());
      expect(city.getAttribute('aria-label')).toContain(troops.toLocaleString());
    });
    expect(host.querySelector('.map-tip')?.textContent)
      .toBe('悬停看城 · 点击选城 · 右键军令（Shift+F10） · 滚轮缩放 · 拖动地图 · 方向键换城');
  });

  it('opens a city context menu, updates its accessible state and dispatches its selected order', async () => {
    const state = createGameState('three-kingdoms-214', 'sun-wu', 920);
    state.selectedCityId = 'lujiang';
    const onSelect = vi.fn();
    const onCityAction = vi.fn();
    const cityOrders = new Map([['shouchun', 'attack' as const]]);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(WorldMap, { state, onSelect, cityOrders, onCityAction })));

    const marker = host.querySelector<SVGGElement>('#map-city-shouchun')!;
    expect(marker.getAttribute('aria-haspopup')).toBe('menu');
    expect(marker.getAttribute('aria-expanded')).toBe('false');
    const contextMenu = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 760,
      clientY: 430,
    });
    await act(async () => marker.dispatchEvent(contextMenu));

    expect(contextMenu.defaultPrevented).toBe(true);
    expect(marker.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement?.getAttribute('role')).toBe('menuitem');
    const route = document.querySelector<HTMLButtonElement>('.map-city-menu [role="menuitem"]')!;
    expect(route.textContent).toContain('出征');
    expect(document.querySelector('.map-city-menu')?.textContent).toContain('从庐江出发');

    await act(async () => route.click());

    expect(onCityAction).toHaveBeenCalledExactlyOnceWith('attack', 'shouchun');
    expect(onSelect).not.toHaveBeenCalled();
    expect(document.querySelector('.map-city-menu')).toBeNull();
    expect(marker.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(marker);
  });

  it('opens the map context menu from the keyboard context-menu shortcut', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 920);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(WorldMap, { state, onSelect: vi.fn() })));
    const marker = host.querySelector<SVGGElement>('.map-city[tabindex="0"]')!;
    marker.focus();

    await act(async () => marker.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'F10', shiftKey: true, bubbles: true, cancelable: true,
    })));

    expect(document.querySelector('.map-city-menu')).not.toBeNull();
    expect(marker.getAttribute('aria-expanded')).toBe('true');
  });

  it('zooms toward the mouse pointer and clamps wheel zoom to the map controls range', async () => {
    const { requestFrame, runFrame } = mockMapAnimationFrame();
    const state = createGameState('three-kingdoms-214', 'cao-wei', 920);
    const onSelect = vi.fn();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(WorldMap, { state, onSelect })));

    const map = host.querySelector<SVGSVGElement>('.world-map')!;
    const bounds = new DOMRect(0, 0, 680, 520);
    Object.defineProperty(map, 'getBoundingClientRect', { configurable: true, value: () => bounds });
    const initialView = map.getAttribute('viewBox')!.split(' ').map(Number);
    const cursorXRatio = 0.75;
    const cursorYRatio = 0.25;
    const focalPoint = {
      x: initialView[0] + initialView[2] * cursorXRatio,
      y: initialView[1] + initialView[3] * cursorYRatio,
    };
    const wheel = (deltaY: number) => new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      deltaY,
      clientX: bounds.left + bounds.width * cursorXRatio,
      clientY: bounds.top + bounds.height * cursorYRatio,
    });

    const zoomIn = wheel(-100);
    const secondZoomIn = wheel(-100);
    await act(async () => {
      map.dispatchEvent(zoomIn);
      map.dispatchEvent(secondZoomIn);
    });
    expect(zoomIn.defaultPrevented).toBe(true);
    expect(secondZoomIn.defaultPrevented).toBe(true);
    expect(requestFrame).toHaveBeenCalledOnce();
    await act(async () => runFrame());

    const zoomedView = map.getAttribute('viewBox')!.split(' ').map(Number);
    expect(zoomedView[2]).toBeLessThan(initialView[2]);
    expect(zoomedView[0] + zoomedView[2] * cursorXRatio).toBeCloseTo(focalPoint.x);
    expect(zoomedView[1] + zoomedView[3] * cursorYRatio).toBeCloseTo(focalPoint.y);
    expect(onSelect).not.toHaveBeenCalled();

    const zoomToLimit = async (deltaY: number) => {
      const event = wheel(deltaY);
      await act(async () => map.dispatchEvent(event));
      await act(async () => runFrame());
      return event;
    };
    await zoomToLimit(-10000);
    expect(host.querySelector('.map-zoom-reset')?.textContent).toBe('300%');
    expect(host.querySelector<HTMLButtonElement>('[aria-label="放大地图"]')?.disabled).toBe(true);
    await zoomToLimit(10000);
    expect(host.querySelector('.map-zoom-reset')?.textContent).toBe('85%');
    expect(host.querySelector<HTMLButtonElement>('[aria-label="缩小地图"]')?.disabled).toBe(true);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('recenters the zoomed map on the selected city without changing the zoom level', async () => {
    const { runFrame } = mockMapAnimationFrame();
    const state = createGameState('three-kingdoms-214', 'cao-wei', 920);
    state.selectedCityId = 'luoyang';
    const onSelect = vi.fn();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(WorldMap, { state, onSelect })));

    const map = host.querySelector<SVGSVGElement>('.world-map')!;
    Object.defineProperty(map, 'getBoundingClientRect', { configurable: true, value: () => new DOMRect(0, 0, 680, 520) });
    const locate = host.querySelector<HTMLButtonElement>('.map-locate')!;
    expect(locate.disabled).toBe(true);
    expect(locate.getAttribute('aria-label')).toBe('定位洛阳，放大地图后可定位所选城池');
    for (let step = 0; step < 4; step += 1) {
      await act(async () => host!.querySelector<HTMLButtonElement>('[aria-label="放大地图"]')!.click());
    }
    expect(locate.disabled).toBe(false);

    await act(async () => map.dispatchEvent(new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      deltaY: -350,
      clientX: 510,
      clientY: 390,
    })));
    await act(async () => runFrame());
    const beforeLocate = map.getAttribute('viewBox')!.split(' ').map(Number);

    await act(async () => locate.click());
    const [x, y, width, height] = map.getAttribute('viewBox')!.split(' ').map(Number);
    const selectedPoint = projectCity(CITIES.find((definition) => definition.id === 'luoyang')!);
    expect(width).toBeCloseTo(beforeLocate[2]);
    expect(height).toBeCloseTo(beforeLocate[3]);
    expect(x + width / 2).toBeCloseTo(selectedPoint.x);
    expect(y + height / 2).toBeCloseTo(selectedPoint.y);
    expect(locate.getAttribute('aria-label')).toBe('定位洛阳');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('preserves the browser gesture when Ctrl or Command is held during wheel input', async () => {
    const { requestFrame } = mockMapAnimationFrame();
    const state = createGameState('three-kingdoms-214', 'cao-wei', 920);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(WorldMap, { state, onSelect: vi.fn() })));

    const map = host.querySelector<SVGSVGElement>('.world-map')!;
    Object.defineProperty(map, 'getBoundingClientRect', { configurable: true, value: () => new DOMRect(0, 0, 680, 520) });
    const gesture = new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      ctrlKey: true,
      deltaY: -500,
      clientX: 340,
      clientY: 260,
    });

    await act(async () => map.dispatchEvent(gesture));
    expect(gesture.defaultPrevented).toBe(false);
    expect(requestFrame).not.toHaveBeenCalled();
    expect(host.querySelector('.map-zoom-reset')?.textContent).toBe('100%');
  });

  it.each([
    { timing: 'before the wheel frame', frameRan: false },
    { timing: 'after the wheel frame', frameRan: true },
  ])('keeps the cursor-anchored view when selecting a visible city $timing', async ({ frameRan }) => {
    const { requestFrame, runFrame } = mockMapAnimationFrame();
    const state = createGameState('three-kingdoms-214', 'cao-wei', 920);
    state.selectedCityId = 'luoyang';
    const onSelect = vi.fn((cityId: string) => { render({ ...state, selectedCityId: cityId }); });
    const render = (nextState: GameState) => root!.render(createElement(WorldMap, { state: nextState, onSelect }));
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => render(state));

    const map = host.querySelector<SVGSVGElement>('.world-map')!;
    const bounds = new DOMRect(0, 0, 680, 520);
    Object.defineProperty(map, 'getBoundingClientRect', { configurable: true, value: () => bounds });
    const xRatio = 0.75;
    const yRatio = 0.25;
    const wheel = new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      deltaY: -300,
      clientX: bounds.width * xRatio,
      clientY: bounds.height * yRatio,
    });
    await act(async () => map.dispatchEvent(wheel));
    expect(requestFrame).toHaveBeenCalledOnce();
    if (frameRan) await act(async () => runFrame());

    const city = host.querySelector<SVGGElement>('#map-city-xuchang')!;
    await act(async () => city.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await act(async () => runFrame());

    const [x, y, width, height] = map.getAttribute('viewBox')!.split(' ').map(Number);
    expect(host.querySelector('.map-zoom-reset')?.textContent).toBe('157%');
    expect(x + width * xRatio).toBeCloseTo(MAP_WIDTH * xRatio);
    expect(y + height * yRatio).toBeCloseTo(MAP_HEIGHT * yRatio);
    expect(city.getAttribute('aria-pressed')).toBe('true');
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('xuchang');
  });

  it('reveals a selected city that a pending wheel zoom would place offscreen', async () => {
    const { runFrame } = mockMapAnimationFrame();
    const state = createGameState('three-kingdoms-214', 'cao-wei', 920);
    state.selectedCityId = 'luoyang';
    const onSelect = vi.fn((cityId: string) => { render({ ...state, selectedCityId: cityId }); });
    const render = (nextState: GameState) => root!.render(createElement(WorldMap, { state: nextState, onSelect }));
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => render(state));

    const map = host.querySelector<SVGSVGElement>('.world-map')!;
    Object.defineProperty(map, 'getBoundingClientRect', { configurable: true, value: () => new DOMRect(0, 0, 680, 520) });
    await act(async () => map.dispatchEvent(new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      deltaY: -10000,
      clientX: 170,
      clientY: 130,
    })));
    const picker = host.querySelector<HTMLSelectElement>('.map-city-picker')!;
    const nativeValueSetter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
    await act(async () => {
      nativeValueSetter?.call(picker, 'yunnan');
      picker.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => runFrame());

    const point = projectCity(CITIES.find((definition) => definition.id === 'yunnan')!);
    const [x, y, width, height] = map.getAttribute('viewBox')!.split(' ').map(Number);
    expect(host.querySelector('.map-zoom-reset')?.textContent).toBe('300%');
    expect(point.x - 5).toBeGreaterThanOrEqual(x);
    expect(point.x + 5).toBeLessThanOrEqual(x + width);
    expect(point.y - 5).toBeGreaterThanOrEqual(y);
    expect(point.y + 5).toBeLessThanOrEqual(y + height);
    expect(host.querySelector('#map-city-yunnan')?.getAttribute('aria-pressed')).toBe('true');
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('yunnan');
  });

  it('refreshes the map camera without rereading city data at the same level of detail', async () => {
    const readCity = vi.fn();
    const state = trackCityReads(createGameState('three-kingdoms-214', 'cao-wei', 920), readCity);
    const onSelect = vi.fn();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(WorldMap, { state, onSelect })));

    const map = host.querySelector('.world-map')!;
    const zoomIn = host.querySelector<HTMLButtonElement>('[aria-label="放大地图"]')!;
    const zoomOut = host.querySelector<HTMLButtonElement>('[aria-label="缩小地图"]')!;
    const zoomWithoutLabelChange = async (button: HTMLButtonElement, expectedLabels: number) => {
      const oldView = map.getAttribute('viewBox');
      readCity.mockClear();
      await act(async () => button.click());
      expect(map.getAttribute('viewBox')).not.toBe(oldView);
      expect(map.querySelectorAll('.map-city-troops')).toHaveLength(expectedLabels);
      expect(readCity).not.toHaveBeenCalled();
    };

    await zoomWithoutLabelChange(zoomIn, 0); // 100% → 115%
    await act(async () => zoomIn.click()); // 130%
    expect(map.querySelectorAll('.map-city-troops')).toHaveLength(CITIES.length);
    await zoomWithoutLabelChange(zoomIn, CITIES.length); // 145%
    await zoomWithoutLabelChange(zoomOut, CITIES.length); // 130%
    await act(async () => zoomOut.click()); // 115%
    expect(map.querySelectorAll('.map-city-troops')).toHaveLength(0);
  });

  it('skips map rendering when only off-map campaign data changes', async () => {
    const onSelect = vi.fn();
    const state = createGameState('three-kingdoms-214', 'cao-wei', 917);
    const render = (nextState: typeof state) => root!.render(createElement(WorldMap, { state: nextState, onSelect }));
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => render(state));
    const mapDataPass = vi.spyOn(CITIES, 'map');

    const economyUpdate = structuredClone(state);
    economyUpdate.factions[economyUpdate.playerFaction].gold += 100;
    economyUpdate.generals[economyUpdate.factions[economyUpdate.playerFaction].roster[0]].loyalty -= 1;
    await act(async () => render(economyUpdate));
    expect(mapDataPass).not.toHaveBeenCalled();

    const mapUpdate = structuredClone(economyUpdate);
    mapUpdate.cities[mapUpdate.selectedCityId].troops += 100;
    await act(async () => render(mapUpdate));
    expect(mapDataPass).toHaveBeenCalled();
    expect(host.querySelector(`#map-city-${mapUpdate.selectedCityId}`)?.getAttribute('aria-label'))
      .toContain(Math.round(mapUpdate.cities[mapUpdate.selectedCityId].troops).toLocaleString());
  });

  it('reuses unchanged city markers on pointer selection and single-city updates', async () => {
    const readCity = vi.fn();
    const initialState = createGameState('three-kingdoms-214', 'cao-wei', 918);
    initialState.selectedCityId = 'luoyang';
    const distantGarrison = 2347;
    initialState.cities.yunnan.troops = distantGarrison;
    const state = trackCityReads(initialState, readCity);
    const onSelect = vi.fn((cityId: string) => render({ ...state, selectedCityId: cityId }));
    const render = (nextState: GameState) => root!.render(createElement(WorldMap, { state: nextState, onSelect }));
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => render(state));
    readCity.mockClear();
    const hover = new MouseEvent('pointerover', { bubbles: true });
    Object.defineProperty(hover, 'pointerType', { value: 'mouse' });
    await act(async () => host!.querySelector('#map-city-xuchang')!.dispatchEvent(hover));
    expect(readCity).toHaveBeenCalledOnce();

    const formatNumber = vi.spyOn(Number.prototype, 'toLocaleString');
    const countDistantGarrisonFormats = () => formatNumber.mock.contexts
      .filter((value) => Number(value) === distantGarrison).length;
    const target = host.querySelector<SVGGElement>('#map-city-xuchang')!;

    await act(async () => target.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('xuchang');
    expect(target.getAttribute('aria-pressed')).toBe('true');
    expect(countDistantGarrisonFormats()).toBe(0);

    formatNumber.mockClear();
    const nextState = structuredClone({ ...initialState, selectedCityId: 'xuchang' });
    nextState.cities.xuchang.troops += 321;
    await act(async () => render(nextState));

    expect(countDistantGarrisonFormats()).toBe(0);
    expect(target.getAttribute('aria-label')).toContain(`驻军 ${nextState.cities.xuchang.troops.toLocaleString()} 人`);
  });

  it('shows the seasonal ink seal and opens city details on double-click', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 919);
    state.season = 2;
    const onSelect = vi.fn();
    const onCityAction = vi.fn();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(WorldMap, { state, onSelect, onCityAction })));
    expect(host.querySelector('.map-canvas-wrap.map-season-2')).not.toBeNull();
    expect(host.querySelector('.map-season-seal')?.textContent).toBe('秋');

    const cityMarker = host.querySelector<SVGGElement>('#map-city-luoyang')!;
    await act(async () => cityMarker.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
    expect(onCityAction).toHaveBeenCalledExactlyOnceWith('details', 'luoyang');
  });

  it('colors tactical attack/supply roads and displays morale and governor in city tooltips', async () => {
    const state = createGameState('three-kingdoms-214', 'sun-wu', 925);
    state.selectedCityId = 'lujiang';
    state.cities.lujiang.owner = 'sun-wu';
    state.cities.shouchun.owner = 'cao-wei';
    state.cities.shouchun.morale = 78;
    state.cities.shouchun.governorId = 'cao-wei-01';
    state.cities.wujun.owner = 'sun-wu';
    const cityOrders = new Map<string, 'attack' | 'move'>([['shouchun', 'attack'], ['wujun', 'move']]);

    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(WorldMap, { state, onSelect: vi.fn(), cityOrders })));

    expect(host.querySelectorAll('.map-road-attack')).toHaveLength(1);
    expect(host.querySelectorAll('.map-road-supply')).toHaveLength(1);

    const target = host.querySelector<SVGGElement>('#map-city-shouchun')!;
    const hover = new MouseEvent('pointerover', { bubbles: true, clientX: 120, clientY: 80 });
    Object.defineProperty(hover, 'pointerType', { value: 'mouse' });
    await act(async () => target.dispatchEvent(hover));

    const tooltip = host.querySelector('.map-city-tooltip')!;
    expect(tooltip.textContent).toContain('士气78');
    expect(tooltip.textContent).toContain('曹操');
  });

  it('displays city prosperity and PUK specialty markers in tooltips and city nodes', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 926);
    state.cities.xuchang.prosperity = 88;
    state.cities.xuchang.specialty = 'mint';

    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(WorldMap, { state, onSelect: vi.fn() })));

    expect(host.querySelector('#map-city-xuchang .specialty-ring')).not.toBeNull();
    expect(host.querySelector('#map-city-xuchang .metropolis-ring')).not.toBeNull();

    const target = host.querySelector<SVGGElement>('#map-city-xuchang')!;
    const hover = new MouseEvent('pointerover', { bubbles: true, clientX: 90, clientY: 60 });
    Object.defineProperty(hover, 'pointerType', { value: 'mouse' });
    await act(async () => target.dispatchEvent(hover));

    const tooltip = host.querySelector('.map-city-tooltip')!;
    expect(tooltip.textContent).toContain('88%');
    expect(tooltip.textContent).toContain('督府大商铸币局');
    expect(tooltip.textContent).toContain('颍川霸基');
    expect(tooltip.textContent).toContain('许下屯田千顷绿');
  });
});
