import { describe, expect, it } from 'vitest';
import { CITIES } from '../data/content';
import { createGameState, executeCommand } from './engine';
import { HERB_COST } from './types';

describe('mountain herb gathering', () => {
  it('spends gold to raise morale only in a mountain city', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const mountain = CITIES.find((city) => state.cities[city.id].owner === 'cao-wei' && city.terrain === 'mountain');
    const other = CITIES.find((city) => state.cities[city.id].owner === 'cao-wei' && city.terrain !== 'mountain');
    expect(mountain && other).toBeTruthy();
    const city = state.cities[mountain!.id];
    city.morale = 70;
    city.troops = Math.max(city.troops, HERB_COST.minTroops);
    const food = state.factions['cao-wei'].food;
    const gold = state.factions['cao-wei'].gold;
    const actions = state.factions['cao-wei'].actionPoints;
    const gathered = executeCommand(state, { type: 'GATHER_HERBS', cityId: mountain!.id });
    expect(gathered.error).toBeUndefined();
    expect(gathered.state.cities[mountain!.id].morale).toBe(70 + HERB_COST.moraleGain);
    expect(gathered.state.factions['cao-wei'].gold).toBe(gold - HERB_COST.gold);
    expect(gathered.state.factions['cao-wei'].food).toBe(food);
    expect(gathered.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(gathered.state.log[0]?.text).toContain('采药');

    expect(executeCommand(state, { type: 'GATHER_HERBS', cityId: other!.id }).error).toContain('山地');
    gathered.state.cities[mountain!.id].morale = 100;
    expect(executeCommand(gathered.state, { type: 'GATHER_HERBS', cityId: mountain!.id }).error).toContain('军心已达上限');
  });

  it('lets the cheat raise morale in garrisoned mountain cities without spending gold', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const mountains = CITIES.filter((city) => state.cities[city.id].owner === 'cao-wei' && city.terrain === 'mountain');
    expect(mountains.length).toBeGreaterThan(0);
    for (const city of mountains) {
      state.cities[city.id].morale = 60;
      state.cities[city.id].troops = Math.max(state.cities[city.id].troops, HERB_COST.minTroops);
    }
    const gold = state.factions['cao-wei'].gold;
    const actions = state.factions['cao-wei'].actionPoints;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'gather-herbs' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions['cao-wei'].gold).toBe(gold);
    expect(cheated.state.factions['cao-wei'].actionPoints).toBe(actions);
    for (const city of mountains) {
      expect(cheated.state.cities[city.id].morale).toBe(60 + HERB_COST.moraleGain);
    }
  });
});
