import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGameState } from '../engine/engine';
import { CourtModal } from './CourtModal';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('CourtModal chief strategist counsel and imperial decrees', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    vi.restoreAllMocks();
    root = undefined;
    host = undefined;
  });

  it('displays highest-strategy chief strategist, actionable counsel, and dispatches ISSUE_DECREE', async () => {
    const state = createGameState('three-kingdoms-214', 'shu-han', 2301);
    state.factions['shu-han'].gold = 1200;
    state.factions['shu-han'].renown = 450;
    state.cities.chengdu.order = 52;

    const dispatch = vi.fn(() => true);
    const close = vi.fn();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(CourtModal, {
      state,
      dispatch,
      onSelectCity: vi.fn(() => true),
      onOpenTrade: vi.fn(),
      onOpenAttack: vi.fn(),
      close,
    })));

    expect(host.querySelector('.court-strategist-banner')?.textContent).toContain('首席军师 · 诸葛亮');
    const buttons = [...host.querySelectorAll<HTMLButtonElement>('button')];
    const patrolBtn = buttons.find((btn) => btn.textContent?.includes('巡查成都'));
    expect(patrolBtn).toBeDefined();
    await act(async () => patrolBtn!.click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'PATROL_CITY', cityId: 'chengdu' });

    const decreeBtn = host.querySelector<HTMLButtonElement>('.court-decree-card button')!;
    await act(async () => decreeBtn.click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'ISSUE_DECREE', decree: 'tuntian' });
  });
});
