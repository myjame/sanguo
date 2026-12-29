import { describe, expect, it } from 'vitest';
import { CITIES } from '../data/content';
import { createGameState, executeCommand } from './engine';
import { DREDGE_COST } from './types';

describe('river dredging', () => {
  it('spends gold to raise prosperity only on a river or coastal city', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const river = CITIES.find((city) => state.cities[city.id].owner === 'cao-wei' && (city.terrain === 'river' || city.terrain === 'coast'));
    const plain = CITIES.find((city) => state.cities[city.id].owner === 'cao-wei' && city.terrain === 'plain');
    expect(river && plain).toBeTruthy();
    const prosperity = state.cities[river!.id].prosperity;
    const order = state.cities[river!.id].order;
    const gold = state.factions['cao-wei'].gold;
    const actions = state.factions['cao-wei'].actionPoints;
    const dredged = executeCommand(state, { type: 'DREDGE_CITY', cityId: river!.id });
    expect(dredged.error).toBeUndefined();
    expect(dredged.state.cities[river!.id].prosperity).toBeCloseTo(Math.min(100, prosperity + DREDGE_COST.prosperityGain), 5);
    expect(dredged.state.cities[river!.id].order).toBeCloseTo(Math.min(100, order + DREDGE_COST.orderGain), 5);
    expect(dredged.state.factions['cao-wei'].gold).toBe(gold - DREDGE_COST.gold);
    expect(dredged.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(executeCommand(state, { type: 'DREDGE_CITY', cityId: plain!.id }).error).toContain('江河或沿海');
  });

  it('lets the cheat dredge every owned river city without spending gold', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const targets = CITIES.filter((city) => state.cities[city.id].owner === 'han'
      && (city.terrain === 'river' || city.terrain === 'coast')
      && state.cities[city.id].prosperity < 100).map((city) => ({
      id: city.id, prosperity: state.cities[city.id].prosperity,
    }));
    const gold = state.factions.han.gold;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'dredge-all' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.gold).toBe(gold);
    expect(targets.length).toBeGreaterThan(0);
    for (const city of targets) {
      expect(cheated.state.cities[city.id].prosperity).toBeCloseTo(Math.min(100, city.prosperity + DREDGE_COST.prosperityGain), 5);
    }
  });
});
