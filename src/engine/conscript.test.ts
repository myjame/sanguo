import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { CONSCRIPT_CHEAT_AMOUNT, CONSCRIPT_COST } from './types';

describe('conscript levy', () => {
  it('adds troops for less gold and more food while lowering morale and order', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    const city = state.cities[cityId];
    const actor = state.factions['cao-wei'];
    const before = { troops: city.troops, morale: city.morale, order: city.order, gold: actor.gold, food: actor.food, actions: actor.actionPoints };
    const levied = executeCommand(state, { type: 'CONSCRIPT_CITY', cityId });
    expect(levied.error).toBeUndefined();
    expect(levied.state.cities[cityId].troops).toBe(before.troops + CONSCRIPT_COST.amount);
    expect(levied.state.cities[cityId].morale).toBe(before.morale - CONSCRIPT_COST.moraleDrop);
    expect(levied.state.cities[cityId].order).toBe(before.order - CONSCRIPT_COST.orderDrop);
    expect(levied.state.factions['cao-wei'].gold).toBe(before.gold - CONSCRIPT_COST.gold);
    expect(levied.state.factions['cao-wei'].food).toBe(before.food - CONSCRIPT_COST.food);
    expect(levied.state.factions['cao-wei'].actionPoints).toBe(before.actions - 1);
    expect(levied.state.log[0]?.text).toContain('强征乡勇');

    levied.state.cities[cityId].morale = CONSCRIPT_COST.minMorale + CONSCRIPT_COST.moraleDrop - 1;
    const shaken = executeCommand(levied.state, { type: 'CONSCRIPT_CITY', cityId });
    expect(shaken.error).toContain('军心过低');

    actor.food = CONSCRIPT_COST.food - 1;
    const poor = executeCommand(state, { type: 'CONSCRIPT_CITY', cityId });
    expect(poor.error).toContain('资源不足');
    expect(poor.state).toBe(state);
  });

  it('lets the cheat add troops without touching morale, order, gold, or orders', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const owned = Object.values(state.cities).filter((city) => city.owner === 'han').map((city) => ({
      id: city.id, troops: city.troops, morale: city.morale, order: city.order,
    }));
    const gold = state.factions.han.gold;
    const actions = state.factions.han.actionPoints;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'conscript-fill' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.gold).toBe(gold);
    expect(cheated.state.factions.han.actionPoints).toBe(actions);
    for (const before of owned) {
      const after = cheated.state.cities[before.id];
      expect(after.troops).toBe(before.troops + CONSCRIPT_CHEAT_AMOUNT);
      expect(after.morale).toBe(before.morale);
      expect(after.order).toBe(before.order);
    }
  });
});
