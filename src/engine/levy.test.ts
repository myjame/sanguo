import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { LEVY_COST } from './types';

describe('corvee levy', () => {
  it('trades public order for gold', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    state.cities[cityId].order = 72;
    const gold = state.factions['cao-wei'].gold;
    const actions = state.factions['cao-wei'].actionPoints;
    const levied = executeCommand(state, { type: 'LEVY_LABOR', cityId });
    expect(levied.error).toBeUndefined();
    expect(levied.state.cities[cityId].order).toBe(72 - LEVY_COST.orderDrop);
    expect(levied.state.factions['cao-wei'].gold).toBe(gold + LEVY_COST.goldGain);
    expect(levied.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(levied.state.log[0]?.text).toContain('征发徭役');

    levied.state.cities[cityId].order = LEVY_COST.minOrder + LEVY_COST.orderDrop - 1;
    expect(executeCommand(levied.state, { type: 'LEVY_LABOR', cityId }).error).toContain('不宜征发');
  });

  it('lets the cheat levy every calm city without spending an order', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const eligible = Object.values(state.cities).filter((city) => city.owner === 'han' && city.order - LEVY_COST.orderDrop >= LEVY_COST.minOrder);
    const gold = state.factions.han.gold;
    const actions = state.factions.han.actionPoints;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'levy-labor' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.actionPoints).toBe(actions);
    expect(cheated.state.factions.han.gold).toBe(gold + LEVY_COST.goldGain * eligible.length);
    for (const city of eligible) {
      expect(cheated.state.cities[city.id].order).toBeCloseTo(city.order - LEVY_COST.orderDrop, 5);
    }
  });
});
