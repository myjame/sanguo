import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { SETTLE_COST } from './types';

describe('settling refugees', () => {
  it('spends food to raise prosperity and a little order', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    const prosperity = state.cities[cityId].prosperity;
    const order = state.cities[cityId].order;
    const food = state.factions['cao-wei'].food;
    const actions = state.factions['cao-wei'].actionPoints;
    const settled = executeCommand(state, { type: 'SETTLE_REFUGEES', cityId });
    expect(settled.error).toBeUndefined();
    expect(settled.state.cities[cityId].prosperity).toBeCloseTo(Math.min(100, prosperity + SETTLE_COST.prosperityGain), 5);
    expect(settled.state.cities[cityId].order).toBeCloseTo(Math.min(100, order + SETTLE_COST.orderGain), 5);
    expect(settled.state.factions['cao-wei'].food).toBe(food - SETTLE_COST.food);
    expect(settled.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(settled.state.log[0]?.text).toContain('安置流民');

    settled.state.cities[cityId].prosperity = 100;
    expect(executeCommand(settled.state, { type: 'SETTLE_REFUGEES', cityId }).error).toContain('繁荣已达上限');

    state.factions['cao-wei'].food = SETTLE_COST.food - 1;
    const poor = executeCommand(state, { type: 'SETTLE_REFUGEES', cityId });
    expect(poor.error).toContain('粮草不足');
    expect(poor.state).toBe(state);
  });

  it('lets the cheat raise prosperity without spending food', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const before = Object.values(state.cities).filter((city) => city.owner === 'han' && city.prosperity < 100).map((city) => ({
      id: city.id, prosperity: city.prosperity, order: city.order,
    }));
    const food = state.factions.han.food;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'settle-all' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.food).toBe(food);
    for (const city of before) {
      expect(cheated.state.cities[city.id].prosperity).toBeCloseTo(Math.min(100, city.prosperity + SETTLE_COST.prosperityGain), 5);
      expect(cheated.state.cities[city.id].order).toBeCloseTo(Math.min(100, city.order + SETTLE_COST.orderGain), 5);
    }
  });
});
