import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { DAREDEVIL_CHEAT_TROOPS, DAREDEVIL_COST } from './types';

describe('daredevil levy', () => {
  it('spends gold and food to add a small fierce band', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    state.cities[cityId].morale = 80;
    const troops = state.cities[cityId].troops;
    const gold = state.factions['cao-wei'].gold;
    const food = state.factions['cao-wei'].food;
    const actions = state.factions['cao-wei'].actionPoints;
    const raised = executeCommand(state, { type: 'RAISE_DAREDEVILS', cityId });
    expect(raised.error).toBeUndefined();
    expect(raised.state.cities[cityId].troops).toBe(troops + DAREDEVIL_COST.troops);
    expect(raised.state.cities[cityId].morale).toBe(80 - DAREDEVIL_COST.moraleDrop);
    expect(raised.state.factions['cao-wei'].gold).toBe(gold - DAREDEVIL_COST.gold);
    expect(raised.state.factions['cao-wei'].food).toBe(food - DAREDEVIL_COST.food);
    expect(raised.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(raised.state.log[0]?.text).toContain('募死士');

    raised.state.cities[cityId].morale = DAREDEVIL_COST.minMorale + DAREDEVIL_COST.moraleDrop - 1;
    expect(executeCommand(raised.state, { type: 'RAISE_DAREDEVILS', cityId }).error).toContain('军心过低');
  });

  it('lets the cheat add daredevils without spending supplies', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const owned = Object.values(state.cities).filter((city) => city.owner === 'han').map((city) => ({
      id: city.id, troops: city.troops, morale: city.morale,
    }));
    const gold = state.factions.han.gold;
    const food = state.factions.han.food;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'raise-daredevils' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.gold).toBe(gold);
    expect(cheated.state.factions.han.food).toBe(food);
    for (const city of owned) {
      expect(cheated.state.cities[city.id].troops).toBe(city.troops + DAREDEVIL_CHEAT_TROOPS);
      expect(cheated.state.cities[city.id].morale).toBe(city.morale);
    }
  });
});
