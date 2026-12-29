import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { COURTESY_COST } from './types';

describe('governor courtesy', () => {
  it('spends gold to raise the appointed governor loyalty', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    const generalId = state.factions['cao-wei'].roster[0];
    expect(generalId).toBeTruthy();
    state.cities[cityId].governorId = generalId;
    state.generals[generalId].loyalty = 70;
    state.generals[generalId].alive = true;
    state.generals[generalId].faction = 'cao-wei';
    const food = state.factions['cao-wei'].food;
    const gold = state.factions['cao-wei'].gold;
    const actions = state.factions['cao-wei'].actionPoints;
    const order = state.cities[cityId].order;
    const thanked = executeCommand(state, { type: 'COURTESY_GOVERNOR', cityId });
    expect(thanked.error).toBeUndefined();
    expect(thanked.state.generals[generalId].loyalty).toBe(70 + COURTESY_COST.loyaltyGain);
    expect(thanked.state.factions['cao-wei'].gold).toBe(gold - COURTESY_COST.gold);
    expect(thanked.state.factions['cao-wei'].food).toBe(food);
    expect(thanked.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(thanked.state.cities[cityId].order).toBeCloseTo(order, 5);
    expect(thanked.state.log[0]?.text).toContain('礼遇太守');

    const bare = state.cities[cityId].governorId;
    state.cities[cityId].governorId = null;
    expect(executeCommand(state, { type: 'COURTESY_GOVERNOR', cityId }).error).toContain('没有太守');
    state.cities[cityId].governorId = bare;
    thanked.state.generals[generalId].loyalty = 100;
    expect(executeCommand(thanked.state, { type: 'COURTESY_GOVERNOR', cityId }).error).toContain('忠诚已满');
  });

  it('lets the cheat raise each appointed governor once without spending gold', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const owned = Object.values(state.cities).filter((city) => city.owner === 'cao-wei');
    const roster = state.factions['cao-wei'].roster;
    const count = Math.min(owned.length, roster.length, 3);
    expect(count).toBeGreaterThan(0);
    for (let index = 0; index < count; index += 1) {
      owned[index].governorId = roster[index];
      state.generals[roster[index]].loyalty = 40;
      state.generals[roster[index]].alive = true;
      state.generals[roster[index]].faction = 'cao-wei';
    }
    const gold = state.factions['cao-wei'].gold;
    const actions = state.factions['cao-wei'].actionPoints;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'courtesy-governors' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions['cao-wei'].gold).toBe(gold);
    expect(cheated.state.factions['cao-wei'].actionPoints).toBe(actions);
    for (let index = 0; index < count; index += 1) {
      expect(cheated.state.generals[roster[index]].loyalty).toBe(40 + COURTESY_COST.loyaltyGain);
    }
  });
});
