import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyAchievementStore } from '../engine/achievements';
import { CodexModal } from './CodexModal';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('CodexModal offline encyclopedia and achievements view', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    vi.restoreAllMocks();
    root = undefined;
    host = undefined;
  });

  it('searches 208 historical officers, switches to 42 cities and achievements hall', async () => {
    const store = emptyAchievementStore();
    store.unlocked.unifier = '2026-12-08T00:00:00Z';

    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(CodexModal, {
      achievements: store,
      close: vi.fn(),
    })));

    expect(host.textContent).toContain('武将图鉴 (208)');
    const searchInput = host.querySelector<HTMLInputElement>('input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(searchInput, '诸葛亮');
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(host.textContent).toContain('诸葛亮');

    const tabs = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    await act(async () => tabs.find((btn) => btn.textContent?.includes('九州名城'))!.click());
    expect(host.textContent).toContain('九州名城 (42)');

    await act(async () => tabs.find((btn) => btn.textContent?.includes('功勋殿'))!.click());
    expect(host.textContent).toContain('已点亮霸业功勋：1 / 12');
    expect(host.textContent).toContain('山河一统 · 已达成');
  });
});
