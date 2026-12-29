import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { VOLUNTEER_COST } from './types';

describe('volunteer levy', () => {
  it('spends gold and public order to add a small band', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    const city = state.cities[cityId];
    city.order = 70;
    const troops = city.troops;
    const morale = city.morale;
    const food = state.factions['cao-wei'].food;
    const gold = state.factions['cao-wei'].gold;
    const actions = state.factions['cao-wei'].actionPoints;
    const raised = executeCommand(state, { type: 'RAISE_VOLUNTEERS', cityId });
    expect(raised.error).toBeUndefined();
    expect(raised.state.cities[cityId].troops).toBe(troops + VOLUNTEER_COST.troops);
    expect(raised.state.cities[cityId].order).toBe(70 - VOLUNTEER_COST.orderDrop);
    expect(raised.state.cities[cityId].morale).toBeCloseTo(morale, 5);
    expect(raised.state.factions['cao-wei'].gold).toBe(gold - VOLUNTEER_COST.gold);
    expect(raised.state.factions['cao-wei'].food).toBe(food);
    expect(raised.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(raised.state.log[0]?.text).toContain('募义从');

    raised.state.cities[cityId].order = VOLUNTEER_COST.minOrder + VOLUNTEER_COST.orderDrop - 1;
    expect(executeCommand(raised.state, { type: 'RAISE_VOLUNTEERS', cityId }).error).toContain('不宜募义从');
  });

  it('lets the cheat raise volunteers without spending gold', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const owned = Object.values(state.cities).filter((city) => city.owner === 'cao-wei');
    expect(owned.length).toBeGreaterThan(0);
    for (const city of owned) {
      city.order = 80;
      city.troops = 1_000;
    }
    const gold = state.factions['cao-wei'].gold;
    const actions = state.factions['cao-wei'].actionPoints;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'raise-volunteers' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions['cao-wei'].gold).toBe(gold);
    expect(cheated.state.factions['cao-wei'].actionPoints).toBe(actions);
    for (const city of owned) {
      expect(cheated.state.cities[city.id].troops).toBe(1_000 + VOLUNTEER_COST.troops);
      expect(cheated.state.cities[city.id].order).toBe(80 - VOLUNTEER_COST.orderDrop);
    }
  });
});
