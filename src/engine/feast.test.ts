import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { FEAST_COST } from './types';

describe('army feast', () => {
  it('spends gold and food to raise morale, and refuses a sated or hungry city', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    const before = {
      morale: state.cities[cityId].morale,
      gold: state.factions['cao-wei'].gold,
      food: state.factions['cao-wei'].food,
      actions: state.factions['cao-wei'].actionPoints,
    };
    const feasted = executeCommand(state, { type: 'FEAST_CITY', cityId });
    expect(feasted.error).toBeUndefined();
    expect(feasted.state.cities[cityId].morale).toBe(Math.min(100, before.morale + FEAST_COST.moraleGain));
    expect(feasted.state.factions['cao-wei'].gold).toBe(before.gold - FEAST_COST.gold);
    expect(feasted.state.factions['cao-wei'].food).toBe(before.food - FEAST_COST.food);
    expect(feasted.state.factions['cao-wei'].actionPoints).toBe(before.actions - 1);
    expect(feasted.state.log[0]?.text).toContain('犒赏三军');

    feasted.state.cities[cityId].morale = 100;
    expect(executeCommand(feasted.state, { type: 'FEAST_CITY', cityId }).error).toContain('军心已达上限');

    state.factions['cao-wei'].food = FEAST_COST.food - 1;
    const poor = executeCommand(state, { type: 'FEAST_CITY', cityId });
    expect(poor.error).toContain('资源不足');
    expect(poor.state).toBe(state);
  });

  it('lets the cheat fill morale without spending supplies', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const gold = state.factions.han.gold;
    const food = state.factions.han.food;
    const actions = state.factions.han.actionPoints;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'feast-all' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.gold).toBe(gold);
    expect(cheated.state.factions.han.food).toBe(food);
    expect(cheated.state.factions.han.actionPoints).toBe(actions);
    for (const city of Object.values(state.cities)) {
      if (city.owner === 'han' && city.troops > 0) expect(cheated.state.cities[city.id].morale).toBe(100);
    }
  });
});
