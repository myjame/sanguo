import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGameState } from '../engine/engine';
import { GameScreen } from './GameScreen';
import { copyTextOfflineSafe } from '../utils/clipboard';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('solo QoL controls and offline clipboard fallback', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    vi.restoreAllMocks();
    root = undefined;
    host = undefined;
  });

  it('triggers undo (Z / button), F5 quick-save, and F9 quick-load in planning phase', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 2104);
    const onUndo = vi.fn(() => true);
    const onQuickSave = vi.fn();
    const onQuickLoad = vi.fn();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(GameScreen, {
      state,
      dispatch: vi.fn(() => true),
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
      canUndo: true,
      onUndo,
      onQuickSave,
      onQuickLoad,
    })));

    const undoButton = host.querySelector<HTMLButtonElement>('button[aria-label="悔棋回溯"]')!;
    expect(undoButton.disabled).toBe(false);
    await act(async () => undoButton.click());
    expect(onUndo).toHaveBeenCalledTimes(1);

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F5', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F9', bubbles: true }));
    });
    expect(onUndo).toHaveBeenCalledTimes(2);
    expect(onQuickSave).toHaveBeenCalledOnce();
    expect(onQuickLoad).toHaveBeenCalledOnce();
  });

  it('opens the Ctrl+K desktop palette and leaves text-field shortcuts alone', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 2105);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(GameScreen, {
      state,
      dispatch: vi.fn(() => true),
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
    })));

    const commandLauncher = host.querySelector<HTMLButtonElement>('[aria-label="打开战局指令"]')!;
    expect(commandLauncher.title).toContain('Ctrl+K');
    expect(commandLauncher.getAttribute('aria-keyshortcuts')).toBe('Control+K Meta+K');
    await act(async () => commandLauncher.click());
    const launchedInput = host.querySelector<HTMLInputElement>('#command-palette-query');
    expect(launchedInput).not.toBeNull();
    await act(async () => launchedInput!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(host.querySelector('#command-palette-query')).toBeNull();

    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'k', ctrlKey: true, bubbles: true, cancelable: true,
    })));
    const input = host.querySelector<HTMLInputElement>('#command-palette-query');
    expect(input).not.toBeNull();
    expect(document.activeElement).toBe(input);

    await act(async () => input!.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'k', ctrlKey: true, bubbles: true, cancelable: true,
    })));
    expect(host.querySelector('#command-palette-query')).not.toBeNull();

    await act(async () => input!.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Escape', bubbles: true, cancelable: true,
    })));
    expect(host.querySelector('#command-palette-query')).toBeNull();
  });

  it('falls back to document.execCommand when navigator.clipboard is unavailable on file://', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    const execCommand = vi.fn(() => true);
    Object.defineProperty(document, 'execCommand', { configurable: true, value: execCommand });

    const copied = await copyTextOfflineSafe('QXZ1:offline-test');
    expect(copied).toBe(true);
    expect(execCommand).toHaveBeenCalledWith('copy');
  });
});
