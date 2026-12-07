import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGameState } from '../engine/engine';
import { ChronicleModal, exportChronicleMarkdown } from './ChronicleModal';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('ChronicleModal and ink-wash chronicle export', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    vi.restoreAllMocks();
    root = undefined;
    host = undefined;
  });

  it('filters chronicle logs by seal category and distinguishes canon vs sandbox runs', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1201);
    state.log.unshift(
      { id: 'log-battle', turn: 2, kind: 'battle', text: '攻占宛城大捷。' },
      { id: 'log-diplo', turn: 2, kind: 'diplomacy', text: '与东吴缔结盟好。' },
    );
    state.cheatUsed = true;

    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(ChronicleModal, { state, ownedCount: 21, close: vi.fn() })));

    expect(host.querySelector('.chronicle-authenticity')?.textContent).toBe('神策推演');
    expect(host.textContent).toContain('攻占宛城大捷');
    expect(host.textContent).toContain('与东吴缔结盟好');

    const tabs = [...host.querySelectorAll<HTMLButtonElement>('.chronicle-toolbar .overview-tabs button')];
    await act(async () => tabs.find((btn) => btn.textContent === '军争')!.click());
    expect(host.textContent).toContain('攻占宛城大捷');
    expect(host.textContent).not.toContain('与东吴缔结盟好');

    await act(async () => tabs.find((btn) => btn.textContent === '盟策')!.click());
    expect(host.textContent).toContain('与东吴缔结盟好');
    expect(host.textContent).not.toContain('攻占宛城大捷');

    const writeText = vi.fn(async (_text: string) => undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    await act(async () => host!.querySelector<HTMLButtonElement>('.chronicle-export-btn')!.click());
    expect(writeText).toHaveBeenCalledOnce();
    expect(writeText.mock.calls[0][0]).toContain('# 《群雄春秋》 · 三分天下');
    expect(host.querySelector('.chronicle-notice')?.textContent).toContain('剪贴板');

    state.cheatUsed = undefined;
    const canonMarkdown = exportChronicleMarkdown(state, 21);
    expect(canonMarkdown).toContain('正统青史本');
  });
});
