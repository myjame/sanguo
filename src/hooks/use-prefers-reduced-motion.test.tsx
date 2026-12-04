import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePrefersReducedMotion } from './use-prefers-reduced-motion';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function PreferenceStatus() {
  const prefersReducedMotion = usePrefersReducedMotion();
  return createElement('output', null, prefersReducedMotion ? 'reduce' : 'full');
}

describe('system motion preference', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    vi.unstubAllGlobals();
    root = undefined;
    host = undefined;
  });

  async function mount() {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(PreferenceStatus)));
  }

  it('reads the device preference immediately and responds when it changes', async () => {
    const preference = new EventTarget() as MediaQueryList;
    Object.defineProperty(preference, 'matches', { configurable: true, value: true, writable: true });
    vi.stubGlobal('matchMedia', vi.fn(() => preference));
    await mount();

    expect(host!.querySelector('output')?.textContent).toBe('reduce');

    Object.defineProperty(preference, 'matches', { configurable: true, value: false, writable: true });
    await act(async () => preference.dispatchEvent(new Event('change')));

    expect(host!.querySelector('output')?.textContent).toBe('full');
  });

  it('uses the full-motion preference when the browser has no media-query support', async () => {
    vi.stubGlobal('matchMedia', undefined);
    await mount();

    expect(host!.querySelector('output')?.textContent).toBe('full');
  });
});
