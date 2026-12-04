import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HistoricalEventModal } from './HistoricalEventModal';
import { createGameState } from '../engine/engine';
import { DEFAULT_HISTORICAL_EVENT_PROFILE } from '../data/historical-events';
import type { GameCommand } from '../engine/types';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('historical event choice dialog', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    root = undefined;
    host = undefined;
  });

  it('shows the event choices and dispatches the selected city strategy', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 728);
    const city = Object.values(state.cities).find((item) => item.owner === state.playerFaction)!;
    state.pendingEvent = {
      id: `${state.scenarioId}:${state.year}:1`,
      title: '汉中争夺',
      description: '战局变化，请决定应对方略。',
      year: state.year,
      choices: [
        { id: 'relief', label: '赈济屯粮', description: '增加粮草并安抚民心。' },
        { id: 'mobilize', label: '整军备战', description: '为己方城池增兵。' },
        { id: 'diplomacy', label: '修好诸侯', description: '改善各方关系。' },
      ],
    };
    const dispatch = vi.fn((_command: GameCommand) => true);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(HistoricalEventModal, { state, dispatch })));

    expect(host.querySelector('[role="dialog"]')?.textContent).toContain('汉中争夺');
    const mobilize = [...host.querySelectorAll('button')].find((button) => button.textContent?.includes('整军备战'));
    expect(mobilize).toBeDefined();
    await act(async () => mobilize!.click());
    const commit = [...host.querySelectorAll('button')].find((button) => button.textContent?.includes('采纳「整军备战」'));
    await act(async () => commit!.click());

    expect(dispatch).toHaveBeenCalledWith({
      type: 'HISTORICAL_EVENT_CHOICE',
      eventId: state.pendingEvent!.id,
      choice: 'mobilize',
      cityId: city.id,
    });
  });

  it('reports adjusted food and troop awards before committing an event choice', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 728);
    state.pendingEvent = {
      id: 'capacity-check', title: '汉中争夺', description: '选择应对方略。',
      year: state.year, choices: DEFAULT_HISTORICAL_EVENT_PROFILE.choices,
    };
    state.factions[state.playerFaction].food = Number.MAX_SAFE_INTEGER - 55;
    state.cities[state.selectedCityId].troops = Number.MAX_SAFE_INTEGER;
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(HistoricalEventModal, { state, dispatch: vi.fn(() => true) })));

    expect(host.querySelector('[role="status"]')?.textContent).toContain('本次仅增加 55 粮草');
    const mobilize = [...host.querySelectorAll<HTMLButtonElement>('.historical-event-choice')]
      .find((button) => button.textContent?.includes('整军备战'))!;
    await act(async () => mobilize.click());
    expect(host.querySelector('[role="status"]')?.textContent).toContain('驻军已达数值上限，本次不会增兵');
    expect(host.querySelector<HTMLButtonElement>('.modal-actions .button-gold')?.disabled).toBe(false);

    state.cities[state.selectedCityId].troops = Number.MAX_SAFE_INTEGER - 50;
    await act(async () => root!.render(createElement(HistoricalEventModal, { state, dispatch: vi.fn(() => true) })));
    expect(host.querySelector('[role="status"]')?.textContent).toContain('本次仅增兵 50 人');
  });

  it('requires a fresh city selection after the selected city changes ownership', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 729);
    state.pendingEvent = {
      id: 'stale-city-check', title: '汉中争夺', description: '选择应对方略。',
      year: state.year, choices: DEFAULT_HISTORICAL_EVENT_PROFILE.choices,
    };
    const city = Object.values(state.cities).find((item) => item.owner === state.playerFaction)!;
    state.selectedCityId = city.id;
    const otherFaction = Object.values(state.factions).find((faction) => faction.id !== state.playerFaction)!;
    const dispatch = vi.fn((_command: GameCommand) => true);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(HistoricalEventModal, { state, dispatch })));
    await act(async () => host!.querySelector<HTMLButtonElement>('.historical-event-choice[aria-pressed="false"]')!.click());
    city.owner = otherFaction.id;
    await act(async () => root!.render(createElement(HistoricalEventModal, { state, dispatch })));

    const picker = host!.querySelector<HTMLSelectElement>('.historical-event-city select')!;
    const commit = host!.querySelector<HTMLButtonElement>('.modal-actions .button-gold')!;
    expect(picker.value).toBe('');
    expect(picker.disabled).toBe(false);
    expect(commit.disabled).toBe(true);
    const reason = host!.querySelector(`#${picker.getAttribute('aria-describedby')}`);
    expect(reason?.textContent).toContain('重选一座己方城池');
    expect(dispatch).not.toHaveBeenCalled();

    const replacement = Object.values(state.cities).find((item) => item.owner === state.playerFaction)!;
    await act(async () => {
      picker.value = replacement.id;
      picker.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(host!.querySelector<HTMLButtonElement>('.modal-actions .button-gold')?.disabled).toBe(false);
  });

  it('associates an unaffordable choice with its disabled-action reason', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 730);
    state.pendingEvent = {
      id: 'cost-check', title: '汉中争夺', description: '选择应对方略。',
      year: state.year, choices: DEFAULT_HISTORICAL_EVENT_PROFILE.choices,
    };
    state.factions[state.playerFaction].gold = 179;
    const dispatch = vi.fn((_command: GameCommand) => true);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(HistoricalEventModal, { state, dispatch })));

    const commit = host.querySelector<HTMLButtonElement>('.modal-actions .button-gold')!;
    expect(commit.disabled).toBe(true);
    expect(host.querySelector(`#${commit.getAttribute('aria-describedby')}`)?.textContent).toContain('需要 180 金');
    await act(async () => commit.click());
    expect(dispatch).not.toHaveBeenCalled();
  });
});
