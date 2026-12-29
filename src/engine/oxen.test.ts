import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { OXEN_COST } from './types';

describe('buying oxen', () => {
  it('spends gold to raise prosperity without changing order', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    const prosperity = state.cities[cityId].prosperity;
    const order = state.cities[cityId].order;
    const gold = state.factions['cao-wei'].gold;
    const actions = state.factions['cao-wei'].actionPoints;
    const bought = executeCommand(state, { type: 'BUY_OXEN', cityId });
    expect(bought.error).toBeUndefined();
    expect(bought.state.cities[cityId].prosperity).toBeCloseTo(Math.min(100, prosperity + OXEN_COST.prosperityGain), 5);
    expect(bought.state.cities[cityId].order).toBeCloseTo(order, 5);
    expect(bought.state.factions['cao-wei'].gold).toBe(gold - OXEN_COST.gold);
    expect(bought.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(bought.state.log[0]?.text).toContain('买牛耕田');

    bought.state.cities[cityId].prosperity = 100;
    expect(executeCommand(bought.state, { type: 'BUY_OXEN', cityId }).error).toContain('繁荣已达上限');

    state.factions['cao-wei'].gold = OXEN_COST.gold - 1;
    const poor = executeCommand(state, { type: 'BUY_OXEN', cityId });
    expect(poor.error).toContain('金钱不足');
    expect(poor.state).toBe(state);
  });

  it('lets the cheat raise prosperity without spending gold', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const targets = Object.values(state.cities).filter((city) => city.owner === 'han' && city.prosperity < 100).map((city) => ({
      id: city.id, prosperity: city.prosperity,
    }));
    const gold = state.factions.han.gold;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'buy-oxen' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.gold).toBe(gold);
    for (const city of targets) {
      expect(cheated.state.cities[city.id].prosperity).toBeCloseTo(Math.min(100, city.prosperity + OXEN_COST.prosperityGain), 5);
    }
  });
});
