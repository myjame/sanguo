import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGameState } from '../engine/engine';
import { CommandPalette } from './CommandPalette';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('desktop campaign command palette', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    root = undefined;
    host = undefined;
    vi.restoreAllMocks();
  });

  async function renderPalette(overrides: Partial<Parameters<typeof CommandPalette>[0]> = {}) {
    const props: Parameters<typeof CommandPalette>[0] = {
      state: createGameState('three-kingdoms-214', 'cao-wei', 2104),
      close: vi.fn(),
      onSelectCity: vi.fn(() => true),
      onOpenModal: vi.fn(),
      onOpenAutomation: vi.fn(),
      onSave: vi.fn(),
      onSettings: vi.fn(),
      canOpenCodex: true,
      canManageCustomHeroes: true,
      ...overrides,
    };
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(CommandPalette, props)));
    return props;
  }

  it('filters a city name and selects it without running a game order', async () => {
    const props = await renderPalette();

    const input = host!.querySelector<HTMLInputElement>('#command-palette-query')!;
    const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      nativeSetter.call(input, '长安');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(host!.querySelectorAll('[role="option"]')).toHaveLength(1);
    expect(host!.querySelector('[role="option"]')?.textContent).toContain('定位：长安');

    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    await act(async () => input.dispatchEvent(enter));
    expect(enter.defaultPrevented).toBe(true);
    expect(props.onSelectCity).toHaveBeenCalledExactlyOnceWith('changan');
    expect(props.close).toHaveBeenCalledOnce();
  });

  it('opens the matching existing diplomacy view and filters optional entries', async () => {
    const props = await renderPalette({ canManageCustomHeroes: false, canOpenCodex: false });

    const input = host!.querySelector<HTMLInputElement>('#command-palette-query')!;
    const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      nativeSetter.call(input, '外交');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(host!.textContent).toContain('纵横外交');
    expect(host!.textContent).not.toContain('自建武将阁');
    expect(host!.textContent).not.toContain('群英宝鉴');

    await act(async () => host!.querySelector<HTMLButtonElement>('[role="option"]')!.click());
    expect(props.onOpenModal).toHaveBeenCalledExactlyOnceWith('diplomacy');
    expect(props.onSelectCity).not.toHaveBeenCalled();
  });

  it('moves the active result with arrow keys and exposes combobox state', async () => {
    const props = await renderPalette();
    const input = host!.querySelector<HTMLInputElement>('#command-palette-query')!;
    expect(document.activeElement).toBe(input);
    expect(input.getAttribute('role')).toBe('combobox');
    expect(input.getAttribute('aria-expanded')).toBe('true');

    await act(async () => input.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'ArrowDown', bubbles: true, cancelable: true,
    })));
    const selected = host!.querySelector('[role="option"][aria-selected="true"]');
    expect(selected?.id).toBe(input.getAttribute('aria-activedescendant'));
    expect(props.close).not.toHaveBeenCalled();
  });
});
