import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { GOVERN_COST } from './types';

describe('direct governance', () => {
  it('spends gold to raise public order', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    state.cities[cityId].order = 70;
    const gold = state.factions['cao-wei'].gold;
    const actions = state.factions['cao-wei'].actionPoints;
    const governed = executeCommand(state, { type: 'GOVERN_CITY', cityId });
    expect(governed.error).toBeUndefined();
    expect(governed.state.cities[cityId].order).toBe(70 + GOVERN_COST.orderGain);
    expect(governed.state.factions['cao-wei'].gold).toBe(gold - GOVERN_COST.gold);
    expect(governed.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(governed.state.log[0]?.text).toContain('亲理民政');

    governed.state.cities[cityId].order = 100;
    expect(executeCommand(governed.state, { type: 'GOVERN_CITY', cityId }).error).toContain('民心已达上限');

    state.factions['cao-wei'].gold = GOVERN_COST.gold - 1;
    const poor = executeCommand(state, { type: 'GOVERN_CITY', cityId });
    expect(poor.error).toContain('金钱不足');
    expect(poor.state).toBe(state);
  });

  it('lets the cheat raise order without spending gold', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const targets = Object.values(state.cities).filter((city) => city.owner === 'han' && city.order < 100).map((city) => ({
      id: city.id, order: city.order,
    }));
    const gold = state.factions.han.gold;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'govern-all' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.gold).toBe(gold);
    for (const city of targets) {
      expect(cheated.state.cities[city.id].order).toBeCloseTo(Math.min(100, city.order + GOVERN_COST.orderGain), 5);
    }
  });
});
