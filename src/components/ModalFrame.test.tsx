import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Frame } from './ModalFrame';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('dialog focus management', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    document.body.style.overflow = '';
    vi.restoreAllMocks();
    root = undefined;
    host = undefined;
  });

  it('traps keyboard focus, closes on Escape, and restores the invoking control', async () => {
    host = document.createElement('div');
    document.body.append(host);
    const trigger = document.createElement('button');
    trigger.textContent = '打开弹窗';
    host.append(trigger);
    trigger.focus();
    document.body.style.overflow = 'auto';
    const visibleRect = new DOMRect();
    const visibleRects = Object.assign([visibleRect], {
      item: (index: number) => index === 0 ? visibleRect : null,
    }) as DOMRectList;
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue(visibleRects);

    const close = vi.fn();
    const mount = document.createElement('div');
    host.append(mount);
    root = createRoot(mount);
    await act(async () => root!.render(createElement(Frame, {
      title: '战役设置',
      subtitle: '调整当前偏好。',
      close,
      children: createElement('div', null,
        createElement('button', { id: 'first-action' }, '第一个操作'),
        createElement('button', { disabled: true }, '不可用'),
        createElement('div', { hidden: true }, createElement('button', null, '隐藏操作')),
        createElement('select', { id: 'last-action', 'aria-label': '末尾选项' },
          createElement('option', { value: 'one' }, '一')),
      ),
    })));

    const dialog = host.querySelector<HTMLElement>('[role="dialog"]')!;
    const first = host.querySelector<HTMLButtonElement>('.modal-close')!;
    const last = host.querySelector<HTMLSelectElement>('#last-action')!;
    expect(document.activeElement).toBe(dialog);
    expect(dialog.getAttribute('aria-labelledby')).toBe(host.querySelector('h2')?.id);
    expect(host.querySelector(`#${dialog.getAttribute('aria-describedby')}`)?.textContent)
      .toBe('调整当前偏好。');
    expect(document.body.style.overflow).toBe('hidden');

    const firstTab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    await act(async () => dialog.dispatchEvent(firstTab));
    expect(firstTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);

    const reverseTab = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    await act(async () => first.dispatchEvent(reverseTab));
    expect(reverseTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);

    const wrapTab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    await act(async () => last.dispatchEvent(wrapTab));
    expect(wrapTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);

    await act(async () => first.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(close).toHaveBeenCalledOnce();

    await act(async () => root!.unmount());
    root = undefined;
    expect(document.activeElement).toBe(trigger);
    expect(document.body.style.overflow).toBe('auto');
    trigger.remove();
  });

  it('closes only the topmost nested dialog on Escape and restores focus to its parent', async () => {
    host = document.createElement('div');
    document.body.append(host);
    const trigger = document.createElement('button');
    trigger.textContent = '打开弹窗';
    host.append(trigger);
    trigger.focus();
    document.body.style.overflow = 'auto';
    const visibleRect = new DOMRect();
    const visibleRects = Object.assign([visibleRect], {
      item: (index: number) => index === 0 ? visibleRect : null,
    }) as DOMRectList;
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue(visibleRects);

    const closeOuter = vi.fn();
    const closeInner = vi.fn();
    function NestedDialogs() {
      const [innerOpen, setInnerOpen] = useState(true);
      return createElement(Frame, {
        title: '外层弹窗', subtitle: '外层说明。', close: closeOuter,
        children: innerOpen && createElement(Frame, {
          title: '内层弹窗', subtitle: '内层说明。',
          close: () => {
            closeInner();
            setInnerOpen(false);
          },
          children: null,
        }),
      });
    }

    const mount = document.createElement('div');
    host.append(mount);
    root = createRoot(mount);
    await act(async () => root!.render(createElement(NestedDialogs)));
    const outerDialog = host.querySelector<HTMLElement>('[aria-labelledby]')!;
    const innerDialog = host.querySelectorAll<HTMLElement>('[aria-labelledby]')[1];
    expect(document.activeElement).toBe(innerDialog);

    await act(async () => innerDialog.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Escape', bubbles: true, cancelable: true,
    })));

    expect(closeInner).toHaveBeenCalledOnce();
    expect(closeOuter).not.toHaveBeenCalled();
    expect(host.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    expect(document.activeElement).toBe(outerDialog);

    await act(async () => outerDialog.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Escape', bubbles: true, cancelable: true,
    })));
    expect(closeOuter).toHaveBeenCalledOnce();

    await act(async () => root!.unmount());
    root = undefined;
    expect(document.activeElement).toBe(trigger);
    expect(document.body.style.overflow).toBe('auto');
    trigger.remove();
  });
});
