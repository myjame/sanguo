import { describe, expect, it } from 'vitest';
import { CITIES } from '../data/content';
import { createGameState, executeCommand } from './engine';
import { FARM_COST } from './types';

describe('plain garrison farms', () => {
  it('spends gold for grain only in a plain city', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const plain = CITIES.find((city) => state.cities[city.id].owner === 'cao-wei' && city.terrain === 'plain');
    const other = CITIES.find((city) => state.cities[city.id].owner === 'cao-wei' && city.terrain !== 'plain');
    expect(plain && other).toBeTruthy();
    const gold = state.factions['cao-wei'].gold;
    const food = state.factions['cao-wei'].food;
    const actions = state.factions['cao-wei'].actionPoints;
    const farmed = executeCommand(state, { type: 'FARM_FIELDS', cityId: plain!.id });
    expect(farmed.error).toBeUndefined();
    expect(farmed.state.factions['cao-wei'].gold).toBe(gold - FARM_COST.gold);
    expect(farmed.state.factions['cao-wei'].food).toBe(food + FARM_COST.foodGain);
    expect(farmed.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(farmed.state.log[0]?.text).toContain('屯田');
    expect(executeCommand(state, { type: 'FARM_FIELDS', cityId: other!.id }).error).toContain('平原');
  });

  it('lets the cheat farm every owned plain without spending gold', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const plains = CITIES.filter((city) => state.cities[city.id].owner === 'han' && city.terrain === 'plain');
    const gold = state.factions.han.gold;
    const food = state.factions.han.food;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'farm-fields' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.gold).toBe(gold);
    expect(plains.length).toBeGreaterThan(0);
    expect(cheated.state.factions.han.food).toBe(food + FARM_COST.foodGain * plains.length);
  });
});
