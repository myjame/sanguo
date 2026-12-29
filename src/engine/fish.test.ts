import { describe, expect, it } from 'vitest';
import { CITIES } from '../data/content';
import { createGameState, executeCommand } from './engine';
import { FISH_COST } from './types';

describe('river fishing', () => {
  it('spends gold for grain only in a river city', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const river = CITIES.find((city) => state.cities[city.id].owner === 'cao-wei' && city.terrain === 'river');
    const other = CITIES.find((city) => state.cities[city.id].owner === 'cao-wei' && city.terrain !== 'river');
    expect(river && other).toBeTruthy();
    const gold = state.factions['cao-wei'].gold;
    const food = state.factions['cao-wei'].food;
    const actions = state.factions['cao-wei'].actionPoints;
    const caught = executeCommand(state, { type: 'CAST_NET', cityId: river!.id });
    expect(caught.error).toBeUndefined();
    expect(caught.state.factions['cao-wei'].gold).toBe(gold - FISH_COST.gold);
    expect(caught.state.factions['cao-wei'].food).toBe(food + FISH_COST.foodGain);
    expect(caught.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(caught.state.log[0]?.text).toContain('网鱼');
    expect(executeCommand(state, { type: 'CAST_NET', cityId: other!.id }).error).toContain('江河');
  });

  it('lets the cheat fish every owned river without spending gold', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const rivers = CITIES.filter((city) => state.cities[city.id].owner === 'cao-wei' && city.terrain === 'river');
    const gold = state.factions['cao-wei'].gold;
    const food = state.factions['cao-wei'].food;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'cast-nets' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions['cao-wei'].gold).toBe(gold);
    expect(rivers.length).toBeGreaterThan(0);
    expect(cheated.state.factions['cao-wei'].food).toBe(food + FISH_COST.foodGain * rivers.length);
  });
});
