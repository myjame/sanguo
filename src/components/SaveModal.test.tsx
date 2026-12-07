import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGameState } from '../engine/engine';
import { encodeSaveShareCode } from '../engine/share-code';
import type { SaveMetadata, SaveSlot } from '../engine/storage';
import { SaveModal } from './SaveModal';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('save list recovery controls', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    vi.restoreAllMocks();
    root = undefined;
    host = undefined;
  });

  it('explains blocked overwrites and retries a pending save-list refresh once', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 318);
    const pendingRefreshes: { resolve: (success: boolean) => void; reject: (reason: Error) => void }[] = [];
    const onRefresh = vi.fn(() => new Promise<boolean>((resolve, reject) => pendingRefreshes.push({ resolve, reject })));
    const onSave = vi.fn((_slot: SaveSlot) => undefined);
    const saves: SaveMetadata[] = [];
    const render = (saveListError: string) => root!.render(createElement(SaveModal, {
      state,
      close: vi.fn(),
      saves,
      saveListError,
      onRefresh,
      onSave,
      onLoad: vi.fn(),
      onExport: vi.fn(),
      onImport: vi.fn(),
    }));

    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => {
      render('存档读取失败，请检查浏览器存储权限后重试。');
      await Promise.resolve();
    });

    const alert = host.querySelector<HTMLElement>('[role="alert"]')!;
    const saveButtons = [...host.querySelectorAll<HTMLButtonElement>('.slot-actions button.button-gold')];
    expect(saveButtons).toHaveLength(4);
    expect(saveButtons.every((button) => button.disabled)).toBe(true);
    expect(saveButtons.every((button) => button.getAttribute('aria-describedby') === alert.id)).toBe(true);
    expect([...host.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent === '导出备份')?.disabled).toBe(false);
    expect([...host.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent === '导入存档 JSON')?.disabled).toBe(false);

    const retry = [...host.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent === '正在读取…')!;
    expect(retry.disabled).toBe(true);
    expect(retry.getAttribute('aria-busy')).toBe('true');
    expect(host.querySelector('[role="status"]')?.textContent).toContain('正在重新读取存档列表');
    await act(async () => retry.click());
    expect(onRefresh).toHaveBeenCalledOnce();

    await act(async () => {
      pendingRefreshes[0].resolve(false);
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    const readyToRetry = [...host.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent === '重试读取')!;
    expect(readyToRetry.disabled).toBe(false);
    await act(async () => readyToRetry.click());
    await act(async () => Promise.resolve());
    expect(onRefresh).toHaveBeenCalledTimes(2);
    expect([...host.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent === '正在读取…')?.disabled).toBe(true);

    await act(async () => {
      pendingRefreshes[1].reject(new Error('存储暂时不可用'));
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('存档读取失败');
    expect([...host.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent === '重试读取')?.disabled).toBe(false);

    await act(async () => host!.querySelector<HTMLButtonElement>('.modal-actions button')!.click());
    await act(async () => Promise.resolve());
    expect(onRefresh).toHaveBeenCalledTimes(3);
    await act(async () => {
      pendingRefreshes[2].resolve(true);
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    await act(async () => render(''));
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(host.querySelector('[role="status"]')).toBeNull();
    expect([...host.querySelectorAll<HTMLButtonElement>('.slot-actions button.button-gold')]
      .every((button) => !button.disabled && !button.hasAttribute('aria-describedby'))).toBe(true);

    await act(async () => host!.querySelector<HTMLButtonElement>('[aria-label="保存至自动存档"]')!.click());
    expect(onSave).toHaveBeenCalledExactlyOnceWith('autosave');
  });

  it('generates and imports QXZ1 web share codes in SaveModal', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 319);
    const onImport = vi.fn();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(SaveModal, {
      state, close: vi.fn(), saves: [], saveListError: '',
      onRefresh: async () => true, onSave: vi.fn(), onLoad: vi.fn(), onExport: vi.fn(), onImport,
    })));

    const genBtn = [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === '生成交换码')!;
    await act(async () => genBtn.click());
    const input = host.querySelector<HTMLInputElement>('[aria-label="战局交换码"]')!;
    expect(input.value).toBe(encodeSaveShareCode(state));
    expect(host.querySelector('[role="status"]')?.textContent).toContain('战局交换码已生成');

    const loadBtn = [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === '交换码载入')!;
    await act(async () => loadBtn.click());
    expect(onImport).toHaveBeenCalledOnce();
    const file = onImport.mock.calls[0][0] as File;
    expect(JSON.parse(await file.text())).toMatchObject({ version: 1, state });
  });
});
