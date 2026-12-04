import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import type { Settings } from '../app-types';
import { SettingsModal } from './SettingsModal';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const INITIAL_SETTINGS: Settings = {
  sound: true,
  reducedMotion: false,
  highContrast: false,
  largeText: false,
};

function SettingsHarness({ systemReducedMotion }: { systemReducedMotion: boolean }) {
  const [settings, setSettings] = useState(INITIAL_SETTINGS);
  return createElement(SettingsModal, {
    close: () => undefined,
    settings,
    setSettings,
    systemReducedMotion,
  });
}

describe('accessibility preferences', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    document.body.style.overflow = '';
    root = undefined;
    host = undefined;
  });

  it('updates all settings through accessible, full-row keyboard buttons', async () => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(SettingsHarness, { systemReducedMotion: true })));

    const dialog = host.querySelector<HTMLElement>('[role="dialog"]');
    const heading = dialog?.querySelector('h2');
    const switches = [...host.querySelectorAll<HTMLButtonElement>('[role="switch"]')];
    const switchFor = (label: string) =>
      switches.find((setting) => setting.getAttribute('aria-label') === label)!;
    const motionSetting = switchFor('始终减少动效');
    const motionDescription = host.querySelector<HTMLElement>(`#${motionSetting.getAttribute('aria-describedby')}`);

    expect(dialog?.getAttribute('aria-labelledby')).toBe(heading?.id);
    expect(switches).toHaveLength(4);
    expect(switches.every((setting) => setting instanceof HTMLButtonElement && setting.tabIndex === 0)).toBe(true);
    expect(motionSetting.getAttribute('aria-checked')).toBe('false');
    expect(motionDescription?.textContent).toContain('系统已开启减动');
    expect(motionDescription?.textContent).toContain('仍会跟随系统');

    await act(async () => {
      switchFor('界面音效').click();
      motionSetting.click();
      switchFor('高对比度').click();
      switchFor('大字模式').click();
    });

    expect(switchFor('界面音效').getAttribute('aria-checked')).toBe('false');
    expect(switchFor('始终减少动效').getAttribute('aria-checked')).toBe('true');
    expect(switchFor('高对比度').getAttribute('aria-checked')).toBe('true');
    expect(switchFor('大字模式').getAttribute('aria-checked')).toBe('true');

    await act(async () => motionSetting.click());

    expect(motionSetting.getAttribute('aria-checked')).toBe('false');
    expect(motionDescription?.textContent).toContain('系统已开启减动');
    expect(motionSetting.querySelector('.setting-control')?.textContent).toContain('跟随系统');

    await act(async () => root!.render(createElement(SettingsHarness, { systemReducedMotion: false })));

    expect(motionDescription?.textContent).toBe('关闭时跟随系统设置。');
  });
});
