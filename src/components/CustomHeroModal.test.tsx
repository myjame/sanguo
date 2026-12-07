import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGameState } from '../engine/engine';
import type { CustomGeneralDefinition } from '../engine/custom-generals';
import { CustomHeroModal } from './CustomHeroModal';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('CustomHeroModal studio UI', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    localStorage.clear();
    vi.restoreAllMocks();
    root = undefined;
    host = undefined;
  });

  it('creates custom heroes, blocks historical duplicates, and deploys into an active campaign', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 2203);
    let savedHeroes: CustomGeneralDefinition[] = [];
    const onSaveHeroes = vi.fn((next: CustomGeneralDefinition[]) => {
      savedHeroes = next;
    });
    const dispatch = vi.fn(() => true);

    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(CustomHeroModal, {
      state,
      heroes: savedHeroes,
      onSaveHeroes,
      dispatch,
      close: vi.fn(),
    })));

    const nameInput = host.querySelector<HTMLInputElement>('input[aria-label="自建武将姓名"]')!;
    const setReactValue = (input: HTMLInputElement, value: string) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };

    await act(async () => setReactValue(nameInput, '曹操'));
    const saveBtn = [...host.querySelectorAll<HTMLButtonElement>('button')].find((btn) => btn.textContent === '收录至本地名册')!;
    await act(async () => saveBtn.click());
    expect(host.querySelector('[role="status"]')?.textContent).toContain('重名');
    expect(onSaveHeroes).not.toHaveBeenCalled();

    await act(async () => setReactValue(nameInput, '沈青晏'));
    await act(async () => saveBtn.click());
    expect(onSaveHeroes).toHaveBeenCalledOnce();
    expect(savedHeroes[0].name).toBe('沈青晏');

    await act(async () => root!.render(createElement(CustomHeroModal, {
      state,
      heroes: savedHeroes,
      onSaveHeroes,
      dispatch,
      close: vi.fn(),
    })));

    const deployBtn = [...host.querySelectorAll<HTMLButtonElement>('button')].find((btn) => btn.textContent === '立即投效')!;
    await act(async () => deployBtn.click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'DEPLOY_CUSTOM_GENERAL', general: savedHeroes[0] });
  });
});
