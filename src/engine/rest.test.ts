import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { REST_COST } from './types';

describe('garrison rest', () => {
  it('spends less food than a drill and raises morale by six', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    state.cities[cityId].morale = 80;
    state.cities[cityId].troops = Math.max(state.cities[cityId].troops, REST_COST.minTroops);
    const food = state.factions['cao-wei'].food;
    const gold = state.factions['cao-wei'].gold;
    const actions = state.factions['cao-wei'].actionPoints;
    const rested = executeCommand(state, { type: 'REST_CITY', cityId });
    expect(rested.error).toBeUndefined();
    expect(rested.state.cities[cityId].morale).toBe(80 + REST_COST.moraleGain);
    expect(rested.state.factions['cao-wei'].food).toBe(food - REST_COST.food);
    expect(rested.state.factions['cao-wei'].gold).toBe(gold);
    expect(rested.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(rested.state.log[0]?.text).toContain('休整');

    rested.state.cities[cityId].morale = 100;
    expect(executeCommand(rested.state, { type: 'REST_CITY', cityId }).error).toContain('军心已达上限');

    state.factions['cao-wei'].food = REST_COST.food - 1;
    const poor = executeCommand(state, { type: 'REST_CITY', cityId });
    expect(poor.error).toContain('粮草不足');
    expect(poor.state).toBe(state);
  });

  it('lets the cheat add six morale without spending food', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const before = Object.values(state.cities).filter((city) => city.owner === 'han' && city.troops >= REST_COST.minTroops).map((city) => ({
      id: city.id, morale: city.morale,
    }));
    const food = state.factions.han.food;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'rest-all' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.food).toBe(food);
    for (const city of before) {
      expect(cheated.state.cities[city.id].morale).toBe(Math.min(100, city.morale + REST_COST.moraleGain));
    }
  });
});
