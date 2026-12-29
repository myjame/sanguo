import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { HUNT_COST } from './types';

describe('seasonal hunts', () => {
  it('spends food to raise morale and order', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    const city = state.cities[cityId];
    city.troops = Math.max(city.troops, HUNT_COST.minTroops);
    city.morale = 70;
    city.order = 80;
    const gold = state.factions['cao-wei'].gold;
    const food = state.factions['cao-wei'].food;
    const actions = state.factions['cao-wei'].actionPoints;
    const hunted = executeCommand(state, { type: 'STAGE_HUNT', cityId });
    expect(hunted.error).toBeUndefined();
    expect(hunted.state.cities[cityId].morale).toBe(70 + HUNT_COST.moraleGain);
    expect(hunted.state.cities[cityId].order).toBe(80 + HUNT_COST.orderGain);
    expect(hunted.state.factions['cao-wei'].food).toBe(food - HUNT_COST.food);
    expect(hunted.state.factions['cao-wei'].gold).toBe(gold);
    expect(hunted.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(hunted.state.log[0]?.text).toContain('校猎');

    hunted.state.cities[cityId].troops = HUNT_COST.minTroops - 1;
    expect(executeCommand(hunted.state, { type: 'STAGE_HUNT', cityId }).error).toContain('驻军不足');
    hunted.state.cities[cityId].troops = HUNT_COST.minTroops;
    hunted.state.cities[cityId].morale = 100;
    hunted.state.cities[cityId].order = 100;
    expect(executeCommand(hunted.state, { type: 'STAGE_HUNT', cityId }).error).toContain('都已达上限');
  });

  it('lets the cheat hunt every garrisoned city without spending food', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const owned = Object.values(state.cities).filter((city) => city.owner === 'cao-wei');
    expect(owned.length).toBeGreaterThan(0);
    for (const city of owned) {
      city.troops = Math.max(city.troops, HUNT_COST.minTroops);
      city.morale = 60;
      city.order = 70;
    }
    const food = state.factions['cao-wei'].food;
    const actions = state.factions['cao-wei'].actionPoints;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'stage-hunts' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions['cao-wei'].food).toBe(food);
    expect(cheated.state.factions['cao-wei'].actionPoints).toBe(actions);
    for (const city of owned) {
      expect(cheated.state.cities[city.id].morale).toBe(60 + HUNT_COST.moraleGain);
      expect(cheated.state.cities[city.id].order).toBe(70 + HUNT_COST.orderGain);
    }
  });
});
