import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGameState, executeCommand } from '../engine/engine';
import * as attackPreview from '../engine/attack-preview';
import type { GameCommand, GameState } from '../engine/types';
import { AttackModal } from './StrategyModals';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('attack planning shortcuts and assessment', () => {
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
    const state = createGameState('three-kingdoms-214', 'sun-wu', 1934);
    state.selectedCityId = 'lujiang';
    state.cities.lujiang.troops = 6000;
    state.cities.shouchun.troops = 1000;
    return state;
  }

  async function mount(state: GameState, dispatch = vi.fn((_command: GameCommand) => true)) {
    const close = vi.fn();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(AttackModal, { state, dispatch, close })));
    return { dispatch, close };
  }

  function button(text: string) {
    const found = [...host!.querySelectorAll<HTMLButtonElement>('button')].find((node) => node.textContent === text || node.getAttribute('aria-label') === text);
    if (!found) throw new Error(`Missing attack control ${text}`);
    return found;
  }

  it('announces the selected attack target and updates it after a change', async () => {
    const state = campaign();
    state.cities.chaishang.owner = null;
    await mount(state);

    const targets = [...host!.querySelectorAll<HTMLButtonElement>('.target-option')];
    expect(targets.length).toBeGreaterThan(1);
    expect(targets[0].getAttribute('aria-pressed')).toBe('true');
    expect(targets.slice(1).every((target) => target.getAttribute('aria-pressed') === 'false')).toBe(true);

    await act(async () => targets[1].click());

    const updatedTargets = [...host!.querySelectorAll<HTMLButtonElement>('.target-option')];
    expect(updatedTargets[0].getAttribute('aria-pressed')).toBe('false');
    expect(updatedTargets[1].getAttribute('aria-pressed')).toBe('true');
  });

  it.each([['三成可用', 1740], ['半数可用', 2900], ['七成可用', 4060], ['全部可用', 5800]] as const)('submits %s precisely and preserves at least 200 soldiers', async (label, amount) => {
    const state = campaign();
    const original = structuredClone(state);
    const dispatch = vi.fn((command: GameCommand) => {
      const result = executeCommand(state, command);
      expect(result.error).toBeUndefined();
      expect(result.state.cities.lujiang.troops).toBe(6000 - amount);
      expect(result.state.cities.lujiang.troops).toBeGreaterThanOrEqual(200);
      return !result.error;
    });
    const { close } = await mount(state, dispatch);
    await act(async () => button(label).click());
    expect(host!.querySelector<HTMLInputElement>('[aria-label="出征兵力"]')!.value).toBe(String(amount));
    expect(host!.querySelector('.range-field b')?.textContent).toBe(amount.toLocaleString());
    expect(button(label).getAttribute('aria-pressed')).toBe('true');
    await act(async () => button('出征迎敌').click());
    expect(dispatch).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'START_ATTACK', amount, fromId: 'lujiang', toId: 'shouchun', mode: 'manual' }));
    expect(close).toHaveBeenCalledTimes(1);
    expect(state).toEqual(original);
  });

  it('assesses without dispatching or closing and invalidates the result when the selected force changes', async () => {
    const state = campaign();
    const original = structuredClone(state);
    const simulate = vi.spyOn(attackPreview, 'previewAttack');
    const { dispatch, close } = await mount(state);
    expect(simulate).not.toHaveBeenCalled();
    await act(async () => button('试算当前出征').click());
    expect(simulate).toHaveBeenCalledTimes(1);
    expect(host!.querySelector('.attack-preview-result')).not.toBeNull();
    expect(dispatch).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    expect(state).toEqual(original);
    await act(async () => button('全部可用').click());
    expect(host!.querySelector('.attack-preview-result')).toBeNull();
    expect(host!.querySelector('.attack-preview-feedback')?.textContent).toContain('已变化，请重新试算');
    expect(simulate).toHaveBeenCalledTimes(1);
    await act(async () => button('试算当前出征').click());
    expect(simulate).toHaveBeenCalledTimes(2);
    expect(host!.querySelector('.attack-preview-result')).not.toBeNull();
    expect(dispatch).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it.each(['troops', 'actions', 'phase'] as const)('keeps assessment and attack disabled when %s prevents an expedition', async (condition) => {
    const state = campaign();
    if (condition === 'troops') state.cities.lujiang.troops = 499;
    if (condition === 'actions') state.factions[state.playerFaction].actionPoints = 0;
    if (condition === 'phase') state.phase = 'ended';
    const simulate = vi.spyOn(attackPreview, 'previewAttack');
    const { dispatch, close } = await mount(state);
    expect(button('试算当前出征').disabled).toBe(true);
    expect(button('出征迎敌').disabled).toBe(true);
    if (condition === 'troops') expect([...host!.querySelectorAll<HTMLButtonElement>('.attack-force-presets button')].every((node) => node.disabled)).toBe(true);
    await act(async () => { button('试算当前出征').click(); button('出征迎敌').click(); });
    expect(simulate).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it('supports selecting specialized SAN11 formations and includes them in preview and attack dispatch', async () => {
    const state = campaign();
    const simulate = vi.spyOn(attackPreview, 'previewAttack');
    const { dispatch, close } = await mount(state);

    const spearCard = [...host!.querySelectorAll<HTMLButtonElement>('.formation-card')]
      .find((card) => card.textContent?.includes('精锐枪兵'))!;
    await act(async () => spearCard.click());
    expect(spearCard.getAttribute('aria-pressed')).toBe('true');

    await act(async () => button('试算当前出征').click());
    expect(simulate).toHaveBeenCalledWith(state, expect.objectContaining({ formation: 'spear' }));

    await act(async () => button('出征迎敌').click());
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({
      type: 'START_ATTACK', fromId: 'lujiang', toId: 'shouchun', formation: 'spear',
    }));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('supports selecting a vice-commander lieutenantId and forwards it to preview and START_ATTACK', async () => {
    const state = campaign();
    const simulate = vi.spyOn(attackPreview, 'previewAttack');
    const { dispatch, close } = await mount(state);

    const lieutenantSelect = host!.querySelector<HTMLSelectElement>('select[aria-label="随军副将"]')!;
    const secondId = state.factions['sun-wu'].roster[1];
    await act(async () => {
      lieutenantSelect.value = secondId;
      lieutenantSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });

    await act(async () => button('试算当前出征').click());
    expect(simulate).toHaveBeenCalledWith(state, expect.objectContaining({ lieutenantId: secondId }));

    await act(async () => button('出征迎敌').click());
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({
      type: 'START_ATTACK', fromId: 'lujiang', toId: 'shouchun', lieutenantId: secondId,
    }));
    expect(close).toHaveBeenCalledTimes(1);
  });
});
