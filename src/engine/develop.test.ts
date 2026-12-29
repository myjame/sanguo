import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { DEVELOP_CAP, DEVELOP_COST } from './types';

describe('ward development', () => {
  it('spends gold to raise development without changing buildings', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    const city = state.cities[cityId];
    city.development = 2;
    const buildings = { ...city.buildings };
    const prosperity = city.prosperity;
    const food = state.factions['cao-wei'].food;
    const gold = state.factions['cao-wei'].gold;
    const actions = state.factions['cao-wei'].actionPoints;
    const developed = executeCommand(state, { type: 'IMPROVE_WARDS', cityId });
    expect(developed.error).toBeUndefined();
    expect(developed.state.cities[cityId].development).toBe(3);
    expect(developed.state.cities[cityId].buildings).toEqual(buildings);
    expect(developed.state.cities[cityId].prosperity).toBeCloseTo(prosperity, 5);
    expect(developed.state.factions['cao-wei'].gold).toBe(gold - DEVELOP_COST.gold);
    expect(developed.state.factions['cao-wei'].food).toBe(food);
    expect(developed.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(developed.state.log[0]?.text).toContain('兴修里巷');

    developed.state.cities[cityId].development = DEVELOP_CAP;
    expect(executeCommand(developed.state, { type: 'IMPROVE_WARDS', cityId }).error).toContain('发展已达上限');
  });

  it('lets the cheat raise every unfinished city without spending gold', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const owned = Object.values(state.cities).filter((city) => city.owner === 'cao-wei');
    expect(owned.length).toBeGreaterThan(0);
    for (const city of owned) city.development = 4;
    const gold = state.factions['cao-wei'].gold;
    const actions = state.factions['cao-wei'].actionPoints;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'develop-cities' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions['cao-wei'].gold).toBe(gold);
    expect(cheated.state.factions['cao-wei'].actionPoints).toBe(actions);
    for (const city of owned) expect(cheated.state.cities[city.id].development).toBe(5);
  });
});
