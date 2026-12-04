import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { DifficultyPicker } from '../App';
import type { GameDifficulty } from '../engine/types';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function DifficultyHarness() {
  const [difficulty, setDifficulty] = useState<GameDifficulty>('standard');
  return createElement(DifficultyPicker, { difficultyId: difficulty, setDifficultyId: setDifficulty });
}

describe('campaign difficulty keyboard access', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    root = undefined;
    host = undefined;
  });

  it('keeps one tab stop and moves selection and focus with arrow, Home, and End keys', async () => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(DifficultyHarness)));

    const radios = () => [...host!.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
    const selectedRadio = () => radios().find((radio) => radio.getAttribute('aria-checked') === 'true')!;
    const press = async (key: string) => act(async () => {
      selectedRadio().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    });

    expect(radios().filter((radio) => radio.tabIndex === 0)).toEqual([selectedRadio()]);
    expect(selectedRadio().textContent).toContain('常规');

    await press('ArrowLeft');
    expect(selectedRadio().textContent).toContain('从容');
    expect(document.activeElement).toBe(selectedRadio());

    await press('ArrowLeft');
    expect(selectedRadio().textContent).toContain('宿将');
    await press('ArrowRight');
    expect(selectedRadio().textContent).toContain('从容');
    await press('ArrowDown');
    expect(selectedRadio().textContent).toContain('常规');
    expect(document.activeElement).toBe(selectedRadio());
    await press('ArrowUp');
    expect(selectedRadio().textContent).toContain('从容');

    await press('End');
    expect(selectedRadio().textContent).toContain('宿将');
    expect(document.activeElement).toBe(selectedRadio());
    await press('Home');
    expect(selectedRadio().textContent).toContain('从容');
    expect(radios().filter((radio) => radio.tabIndex === 0)).toEqual([selectedRadio()]);
  });
});
