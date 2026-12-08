import { afterEach, describe, expect, it } from 'vitest';
import {
  loadAchievementStore, syncAchievementsFromState, unlockAllAchievements,
} from './achievements';
import { createGameState } from './engine';

describe('offline solo achievements and hall of fame', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('tracks orthodox victories, sandbox flags, decrees, and hall of fame entries locally', () => {
    const state = createGameState('three-kingdoms-214', 'shu-han', 3001);
    state.outcome = 'victory';
    state.phase = 'ended';
    state.lastDecreeTurn = 1;

    const firstSync = syncAchievementsFromState(loadAchievementStore(), state, 1);
    expect(firstSync.changed).toBe(true);
    expect(firstSync.store.unlocked.unifier).toBeDefined();
    expect(firstSync.store.unlocked['orthodox-sage']).toBeDefined();
    expect(firstSync.store.unlocked['decree-sovereign']).toBeDefined();
    expect(firstSync.store.unlocked['custom-founder']).toBeDefined();
    expect(firstSync.store.hallOfFame).toHaveLength(1);
    expect(firstSync.store.hallOfFame[0].orthodox).toBe(true);

    const unlockedAll = unlockAllAchievements();
    expect(Object.keys(unlockedAll.unlocked)).toHaveLength(12);
    expect(loadAchievementStore().hallOfFame).toHaveLength(1);
  });
});
