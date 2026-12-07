import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { createGameState } from './engine';
import { exportOfflineVault, importOfflineVault, OFFLINE_VAULT_FORMAT } from './offline-vault';
import { deleteSave, loadGame, saveGame } from './storage';

describe('offline vault backup and file:// clipboard helper', () => {
  afterEach(async () => {
    for (const slot of ['autosave', 'slot-1', 'slot-2', 'slot-3'] as const) await deleteSave(slot);
    localStorage.clear();
  });

  it('exports and restores all save slots and local preferences atomically', async () => {
    const campaignA = createGameState('three-kingdoms-214', 'cao-wei', 2101);
    const campaignB = createGameState('yiling-221', 'sun-wu', 2102);
    campaignB.turn = 4;
    await saveGame(campaignA, 'autosave');
    await saveGame(campaignB, 'slot-1');
    localStorage.setItem('qunxiong-zhi:settings', JSON.stringify({ sound: false, reducedMotion: true, highContrast: false, largeText: true }));
    localStorage.setItem('qunxiong-zhi:custom-generals', JSON.stringify([]));

    const exported = await exportOfflineVault();
    const parsed = JSON.parse(exported);
    expect(parsed.format).toBe(OFFLINE_VAULT_FORMAT);
    expect(parsed.version).toBe(1);
    expect(Object.keys(parsed.saves)).toEqual(['autosave', 'slot-1']);

    await deleteSave('autosave');
    await deleteSave('slot-1');
    localStorage.clear();

    const result = await importOfflineVault(exported);
    expect(result.restoredSlots).toBe(2);
    expect(result.restoredPreferences).toBe(2);
    expect(await loadGame('autosave')).toEqual(campaignA);
    expect(await loadGame('slot-1')).toEqual(campaignB);
    expect(JSON.parse(localStorage.getItem('qunxiong-zhi:settings')!).largeText).toBe(true);
  });

  it('rejects malformed or tampered offline vault saves before touching existing data', async () => {
    const intact = createGameState('three-kingdoms-214', 'shu-han', 2103);
    await saveGame(intact, 'slot-2');

    const badVault = JSON.stringify({
      format: OFFLINE_VAULT_FORMAT,
      version: 1,
      exportedAt: new Date().toISOString(),
      saves: { 'slot-2': { schemaVersion: 1, bad: true } },
      localData: {},
    });
    await expect(importOfflineVault(badVault)).rejects.toThrow(/校验未通过/);
    expect(await loadGame('slot-2')).toEqual(intact);
  });
});
