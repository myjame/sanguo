import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { DRILL_COST } from './types';

describe('troop drill', () => {
  it('spends food and an order to raise morale by a fixed amount', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    state.cities[cityId].morale = 70;
    state.cities[cityId].troops = Math.max(state.cities[cityId].troops, DRILL_COST.minTroops);
    const food = state.factions['cao-wei'].food;
    const actions = state.factions['cao-wei'].actionPoints;
    const drilled = executeCommand(state, { type: 'DRILL_CITY', cityId });
    expect(drilled.error).toBeUndefined();
    expect(drilled.state.cities[cityId].morale).toBe(70 + DRILL_COST.moraleGain);
    expect(drilled.state.factions['cao-wei'].food).toBe(food - DRILL_COST.food);
    expect(drilled.state.factions['cao-wei'].gold).toBe(state.factions['cao-wei'].gold);
    expect(drilled.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(drilled.state.log[0]?.text).toContain('操练士卒');

    drilled.state.cities[cityId].morale = 100;
    expect(executeCommand(drilled.state, { type: 'DRILL_CITY', cityId }).error).toContain('军心已达上限');

    state.factions['cao-wei'].food = DRILL_COST.food - 1;
    const poor = executeCommand(state, { type: 'DRILL_CITY', cityId });
    expect(poor.error).toContain('粮草不足');
    expect(poor.state).toBe(state);
  });

  it('lets the cheat fill morale for garrisons large enough to drill', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const food = state.factions.han.food;
    const actions = state.factions.han.actionPoints;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'drill-all' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.food).toBe(food);
    expect(cheated.state.factions.han.actionPoints).toBe(actions);
    for (const city of Object.values(state.cities)) {
      if (city.owner === 'han' && city.troops >= DRILL_COST.minTroops) expect(cheated.state.cities[city.id].morale).toBe(100);
    }
  });
});
