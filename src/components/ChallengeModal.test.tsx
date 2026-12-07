import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGameState } from '../engine/engine';
import { ChallengeModal } from './ChallengeModal';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('ChallengeModal (QXC1 & QXM1 exchange)', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    vi.restoreAllMocks();
    root = undefined;
    host = undefined;
  });

  it('launches built-in challenges, mints QXC1 codes, and verifies QXM1 victory seals', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1311);
    const onStartChallenge = vi.fn();
    const close = vi.fn();

    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(ChallengeModal, { state, ownedCount: 21, close, onStartChallenge })));

    await act(async () => host!.querySelector<HTMLButtonElement>('.challenge-mint-btn')!.click());
    const mintedInput = host.querySelector<HTMLInputElement>('[aria-label="生成的战帖口令"]')!;
    expect(mintedInput.value.startsWith('QXC1:')).toBe(true);

    await act(async () => host!.querySelector<HTMLButtonElement>('.challenge-seal-btn')!.click());
    expect(host.querySelector('.victory-seal-card')?.textContent).toContain('正统青史');

    const presetBtn = host.querySelector<HTMLButtonElement>('.challenge-preset-card button')!;
    await act(async () => presetBtn.click());
    expect(onStartChallenge).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
  });
});
