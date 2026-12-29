import { describe, expect, it } from 'vitest';
import { CITIES } from '../data/content';
import { createGameState, executeCommand } from './engine';
import { BEACON_COST } from './types';

describe('pass beacons', () => {
  it('spends gold to raise order and morale only at a pass', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const pass = CITIES.find((city) => state.cities[city.id].owner === 'cao-wei' && city.terrain === 'pass');
    const other = CITIES.find((city) => state.cities[city.id].owner === 'cao-wei' && city.terrain !== 'pass');
    expect(pass && other).toBeTruthy();
    const city = state.cities[pass!.id];
    city.order = 70;
    city.morale = 80;
    city.troops = Math.max(city.troops, BEACON_COST.minTroops);
    const food = state.factions['cao-wei'].food;
    const gold = state.factions['cao-wei'].gold;
    const actions = state.factions['cao-wei'].actionPoints;
    const lit = executeCommand(state, { type: 'LIGHT_BEACON', cityId: pass!.id });
    expect(lit.error).toBeUndefined();
    expect(lit.state.cities[pass!.id].order).toBe(70 + BEACON_COST.orderGain);
    expect(lit.state.cities[pass!.id].morale).toBe(80 + BEACON_COST.moraleGain);
    expect(lit.state.factions['cao-wei'].gold).toBe(gold - BEACON_COST.gold);
    expect(lit.state.factions['cao-wei'].food).toBe(food);
    expect(lit.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(lit.state.log[0]?.text).toContain('设烽');

    expect(executeCommand(state, { type: 'LIGHT_BEACON', cityId: other!.id }).error).toContain('关隘');
    lit.state.cities[pass!.id].order = 100;
    lit.state.cities[pass!.id].morale = 100;
    expect(executeCommand(lit.state, { type: 'LIGHT_BEACON', cityId: pass!.id }).error).toContain('都已达上限');
  });

  it('lets the cheat light beacons without spending gold', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const passes = CITIES.filter((city) => state.cities[city.id].owner === 'cao-wei' && city.terrain === 'pass');
    expect(passes.length).toBeGreaterThan(0);
    for (const city of passes) {
      state.cities[city.id].order = 60;
      state.cities[city.id].morale = 70;
      state.cities[city.id].troops = Math.max(state.cities[city.id].troops, BEACON_COST.minTroops);
    }
    const gold = state.factions['cao-wei'].gold;
    const actions = state.factions['cao-wei'].actionPoints;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'light-beacons' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions['cao-wei'].gold).toBe(gold);
    expect(cheated.state.factions['cao-wei'].actionPoints).toBe(actions);
    for (const city of passes) {
      expect(cheated.state.cities[city.id].order).toBe(60 + BEACON_COST.orderGain);
      expect(cheated.state.cities[city.id].morale).toBe(70 + BEACON_COST.moraleGain);
    }
  });
});
