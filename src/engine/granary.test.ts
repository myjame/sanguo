import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { validateSave } from './storage';
import { GRANARY_CAP, GRANARY_DEPOSIT, GRANARY_RESERVE } from './types';

describe('city granary', () => {
  it('stores and returns grain without an order on withdrawal, and keeps a reserve', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    const food = state.factions['cao-wei'].food;
    const actions = state.factions['cao-wei'].actionPoints;
    const stocked = executeCommand(state, { type: 'STOCK_GRANARY', cityId });
    expect(stocked.error).toBeUndefined();
    expect(stocked.state.cities[cityId].granary).toBe(GRANARY_DEPOSIT);
    expect(stocked.state.factions['cao-wei'].food).toBe(food - GRANARY_DEPOSIT);
    expect(stocked.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(validateSave(stocked.state)).toBe(true);

    const withdrawn = executeCommand(stocked.state, { type: 'WITHDRAW_GRANARY', cityId });
    expect(withdrawn.error).toBeUndefined();
    expect(withdrawn.state.cities[cityId].granary).toBeUndefined();
    expect(withdrawn.state.factions['cao-wei'].food).toBe(food);
    expect(withdrawn.state.factions['cao-wei'].actionPoints).toBe(actions - 1);

    state.factions['cao-wei'].food = GRANARY_DEPOSIT + GRANARY_RESERVE - 1;
    const short = executeCommand(state, { type: 'STOCK_GRANARY', cityId });
    expect(short.error).toContain('周转');
    expect(short.state).toBe(state);
  });

  it('spends stored grain before a famine and lets the cheat fill every granary', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    state.factions['cao-wei'].food = 100;
    for (const city of Object.values(state.cities)) {
      if (city.owner === 'cao-wei') city.troops = 10_000;
    }
    const bare = executeCommand(state, { type: 'END_TURN' });
    const prepared = structuredClone(state);
    prepared.cities[state.selectedCityId].granary = GRANARY_CAP;
    const covered = executeCommand(prepared, { type: 'END_TURN' });
    expect(bare.error).toBeUndefined();
    expect(covered.error).toBeUndefined();
    expect(bare.state.log.some((entry) => entry.text.includes('军粮不足'))).toBe(true);
    expect(covered.state.log.some((entry) => entry.text.includes('军粮不足'))).toBe(false);
    expect(covered.state.cities[state.selectedCityId].granary ?? 0).toBeLessThan(GRANARY_CAP);
    expect(covered.state.factions['cao-wei'].food).toBeGreaterThan(0);

    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'fill-granary' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    for (const city of Object.values(state.cities)) {
      if (city.owner === 'cao-wei') expect(cheated.state.cities[city.id].granary).toBe(GRANARY_CAP);
    }
    expect(validateSave(cheated.state)).toBe(true);
  });
});
