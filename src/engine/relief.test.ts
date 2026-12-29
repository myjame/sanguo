import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { RELIEF_COST } from './types';

describe('granary relief', () => {
  it('spends food and an order to raise public order, and refuses a full or unaffordable city', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    const beforeOrder = state.cities[cityId].order;
    const beforeFood = state.factions['cao-wei'].food;
    const relieved = executeCommand(state, { type: 'RELIEVE_CITY', cityId });
    expect(relieved.error).toBeUndefined();
    expect(relieved.state.factions['cao-wei'].food).toBe(beforeFood - RELIEF_COST.food);
    expect(relieved.state.factions['cao-wei'].actionPoints).toBe(state.factions['cao-wei'].actionPoints - 1);
    expect(relieved.state.cities[cityId].order).toBeGreaterThan(beforeOrder);
    expect(relieved.state.cities[cityId].order - beforeOrder).toBeGreaterThanOrEqual(14);
    expect(relieved.state.log[0]?.text).toContain('开仓赈济');

    const full = executeCommand(relieved.state, { type: 'RELIEVE_CITY', cityId });
    full.state.cities[cityId].order = 100;
    const blocked = executeCommand(full.state, { type: 'RELIEVE_CITY', cityId });
    expect(blocked.error).toContain('民心已达上限');

    state.factions['cao-wei'].food = RELIEF_COST.food - 1;
    const poor = executeCommand(state, { type: 'RELIEVE_CITY', cityId });
    expect(poor.error).toContain('粮草不足');
    expect(poor.state).toBe(state);
  });

  it('lets the cheat fill every owned city without spending food', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const food = state.factions.han.food;
    const actions = state.factions.han.actionPoints;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'relieve-all' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.food).toBe(food);
    expect(cheated.state.factions.han.actionPoints).toBe(actions);
    for (const city of Object.values(cheated.state.cities)) {
      if (city.owner === 'han') expect(city.order).toBe(100);
    }
  });
});
