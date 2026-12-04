import { act, createElement, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameScreen } from './App';
import { CITIES } from './data/content';
import { createGameState, getOwnedCities } from './engine/engine';
import type { GameCommand } from './engine/types';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('city governor selector', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    root = undefined;
    host = undefined;
  });

  it('shows why a governor assigned elsewhere cannot be selected', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 941);
    const cities = getOwnedCities(state);
    const occupiedCity = cities[0];
    const selectedCity = cities.find((city) => city.id !== occupiedCity.id)!;
    const [governorId, freeGeneralId] = state.factions[state.playerFaction].roster
      .filter((id) => state.generals[id].alive && !state.generals[id].capturedBy)
      .slice(0, 2);

    for (const city of cities) city.governorId = null;
    for (const officer of Object.values(state.generals)) officer.governorCityId = null;
    occupiedCity.governorId = governorId;
    state.generals[governorId].governorCityId = occupiedCity.id;
    state.selectedCityId = selectedCity.id;

    const props = createGameScreenProps();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(GameScreen, { ...props, state })));

    const selectedCityName = CITIES.find((city) => city.id === selectedCity.id)!.name;
    const selector = host.querySelector<HTMLSelectElement>(`[aria-label="为${selectedCityName}任命太守"]`)!;
    const assignedOption = selector.querySelector<HTMLOptionElement>(`option[value="${governorId}"]`)!;
    const availableOption = selector.querySelector<HTMLOptionElement>(`option[value="${freeGeneralId}"]`)!;

    expect(assignedOption.disabled).toBe(true);
    expect(assignedOption.textContent).toContain(`已任职：${CITIES.find((city) => city.id === occupiedCity.id)?.name}`);
    expect(availableOption.disabled).toBe(false);

    await act(async () => {
      selector.value = '';
      selector.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(props.dispatch).toHaveBeenCalledExactlyOnceWith({
      type: 'APPOINT_GOVERNOR', cityId: selectedCity.id, generalId: null,
    });
  });
});

function createGameScreenProps(): Omit<ComponentProps<typeof GameScreen>, 'state'> {
  const dispatch = vi.fn((_command: GameCommand) => true);
  return {
    dispatch,
    openModal: vi.fn(),
    setModal: vi.fn(),
    toast: '',
    saveStatus: '自动存档已开启',
    saveListError: '',
    onRefreshSaves: vi.fn(async () => true),
    onHome: vi.fn(),
    onNewGame: vi.fn(),
    onSave: vi.fn(),
    onSettings: vi.fn(),
    modal: null,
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
  };
}
