import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { BANQUET_COST } from './types';

describe('governor banquet', () => {
  it('spends food to raise the appointed governor loyalty', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    const generalId = state.factions['cao-wei'].roster[0];
    expect(generalId).toBeTruthy();
    state.cities[cityId].governorId = generalId;
    state.generals[generalId].loyalty = 70;
    state.generals[generalId].alive = true;
    state.generals[generalId].faction = 'cao-wei';
    const gold = state.factions['cao-wei'].gold;
    const food = state.factions['cao-wei'].food;
    const actions = state.factions['cao-wei'].actionPoints;
    const hosted = executeCommand(state, { type: 'HOST_BANQUET', cityId });
    expect(hosted.error).toBeUndefined();
    expect(hosted.state.generals[generalId].loyalty).toBe(70 + BANQUET_COST.loyaltyGain);
    expect(hosted.state.factions['cao-wei'].food).toBe(food - BANQUET_COST.food);
    expect(hosted.state.factions['cao-wei'].gold).toBe(gold);
    expect(hosted.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(hosted.state.log[0]?.text).toContain('宴请太守');

    state.cities[cityId].governorId = null;
    expect(executeCommand(state, { type: 'HOST_BANQUET', cityId }).error).toContain('没有太守');
    hosted.state.generals[generalId].loyalty = 100;
    expect(executeCommand(hosted.state, { type: 'HOST_BANQUET', cityId }).error).toContain('忠诚已满');
  });

  it('lets the cheat banquet each appointed governor once without spending food', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const owned = Object.values(state.cities).filter((city) => city.owner === 'cao-wei');
    const roster = state.factions['cao-wei'].roster;
    const count = Math.min(owned.length, roster.length, 3);
    expect(count).toBeGreaterThan(0);
    for (let index = 0; index < count; index += 1) {
      owned[index].governorId = roster[index];
      state.generals[roster[index]].loyalty = 50;
      state.generals[roster[index]].alive = true;
      state.generals[roster[index]].faction = 'cao-wei';
    }
    const food = state.factions['cao-wei'].food;
    const actions = state.factions['cao-wei'].actionPoints;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'host-banquets' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions['cao-wei'].food).toBe(food);
    expect(cheated.state.factions['cao-wei'].actionPoints).toBe(actions);
    for (let index = 0; index < count; index += 1) {
      expect(cheated.state.generals[roster[index]].loyalty).toBe(50 + BANQUET_COST.loyaltyGain);
    }
  });
});
