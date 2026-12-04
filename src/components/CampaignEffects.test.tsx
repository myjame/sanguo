import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { CampaignEffects } from './CampaignEffects';
import type { CampaignEffect } from '../engine/types';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('campaign aftermath display', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    root = undefined;
    host = undefined;
  });

  it('shows the lasting effect and its remaining season count', async () => {
    const effect: CampaignEffect = {
      id: 'guandu-200:201:1:relief', sourceEventId: 'guandu-200:201:1',
      title: '乌巢转运粮道', description: '粮车仍在转运，每季补入 120 粮草。',
      factionId: 'cao-wei', remainingSeasons: 2, kind: 'food-income', amount: 120, cityIds: [],
    };
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(CampaignEffects, { effects: [effect] })));

    const section = host.querySelector('section[aria-label="持续战略效果"]');
    expect(section?.textContent).toContain('乌巢转运粮道');
    expect(section?.textContent).toContain('余 2 季');
    expect(section?.textContent).toContain('每季补入 120 粮草');
  });

  it('does not add an empty section to the campaign sidebar', async () => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(CampaignEffects, { effects: [] })));

    expect(host.querySelector('[aria-label="持续战略效果"]')).toBeNull();
  });
});
