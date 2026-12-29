import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand, getFactionEconomy } from './engine';
import { validateSave } from './storage';

describe('tax decrees', () => {
  it('changes gold income and seasonal order only after a decree, and round-trips through saves', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    expect(state.factions['cao-wei'].taxPolicy).toBeUndefined();
    const before = getFactionEconomy(state).goldIncome;
    const poor = executeCommand(state, { type: 'SET_TAX', policy: 'standard' });
    expect(poor.error).toContain('常赋');
    expect(poor.state.factions['cao-wei'].actionPoints).toBe(state.factions['cao-wei'].actionPoints);

    const heavy = executeCommand(state, { type: 'SET_TAX', policy: 'heavy' });
    expect(heavy.error).toBeUndefined();
    expect(heavy.state.factions['cao-wei'].taxPolicy).toBe('heavy');
    expect(heavy.state.factions['cao-wei'].actionPoints).toBe(state.factions['cao-wei'].actionPoints - 1);
    const heavyIncome = getFactionEconomy(heavy.state).goldIncome;
    expect(heavyIncome).toBeGreaterThan(before);
    expect(heavyIncome / before).toBeGreaterThan(1.2);
    expect(heavyIncome / before).toBeLessThan(1.23);
    expect(validateSave(heavy.state)).toBe(true);
    expect(executeCommand(heavy.state, { type: 'SET_TAX', policy: 'heavy' }).error).toContain('重赋');

    const cityId = state.selectedCityId;
    const plain = executeCommand(state, { type: 'END_TURN' });
    const taxed = executeCommand(heavy.state, { type: 'END_TURN' });
    expect(plain.error).toBeUndefined();
    expect(taxed.error).toBeUndefined();
    expect(plain.state.cities[cityId].owner).toBe('cao-wei');
    expect(taxed.state.cities[cityId].owner).toBe('cao-wei');
    expect(plain.state.cities[cityId].order - taxed.state.cities[cityId].order).toBeCloseTo(4, 5);
    expect(taxed.state.factions['cao-wei'].gold).toBeGreaterThan(plain.state.factions['cao-wei'].gold);

    const restored = executeCommand(heavy.state, { type: 'SET_TAX', policy: 'standard' });
    expect(restored.state.factions['cao-wei'].taxPolicy).toBeUndefined();
    expect(getFactionEconomy(restored.state).goldIncome).toBeCloseTo(before, 5);
  });

  it('rejects an unknown levy and lets the cheat switch tax without spending an order', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const actions = state.factions.han.actionPoints;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'set-tax', policy: 'light' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.actionPoints).toBe(actions);
    expect(cheated.state.factions.han.taxPolicy).toBe('light');
    expect(getFactionEconomy(cheated.state).goldIncome).toBeLessThan(getFactionEconomy(state).goldIncome);
    const tampered = structuredClone(cheated.state);
    tampered.factions.han.taxPolicy = 'double' as 'light';
    expect(validateSave(tampered)).toBe(false);
  });
});
