import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { TRIAGE_COST } from './types';

describe('wounded triage', () => {
  it('raises morale and order for a shaken garrison, and refuses a steady one', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    state.cities[cityId].morale = 60;
    state.cities[cityId].order = 70;
    const gold = state.factions['cao-wei'].gold;
    const food = state.factions['cao-wei'].food;
    const actions = state.factions['cao-wei'].actionPoints;
    const tended = executeCommand(state, { type: 'TRIAGE_CITY', cityId });
    expect(tended.error).toBeUndefined();
    expect(tended.state.cities[cityId].morale).toBe(60 + TRIAGE_COST.moraleGain);
    expect(tended.state.cities[cityId].order).toBe(70 + TRIAGE_COST.orderGain);
    expect(tended.state.factions['cao-wei'].gold).toBe(gold - TRIAGE_COST.gold);
    expect(tended.state.factions['cao-wei'].food).toBe(food - TRIAGE_COST.food);
    expect(tended.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(tended.state.log[0]?.text).toContain('抚恤伤兵');

    tended.state.cities[cityId].morale = TRIAGE_COST.maxMorale;
    expect(executeCommand(tended.state, { type: 'TRIAGE_CITY', cityId }).error).toContain('不必抚恤');

    state.factions['cao-wei'].food = TRIAGE_COST.food - 1;
    const poor = executeCommand(state, { type: 'TRIAGE_CITY', cityId });
    expect(poor.error).toContain('资源不足');
    expect(poor.state).toBe(state);
  });

  it('lets the cheat restore morale and order without spending supplies', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const gold = state.factions.han.gold;
    const food = state.factions.han.food;
    const actions = state.factions.han.actionPoints;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'comfort-all' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.gold).toBe(gold);
    expect(cheated.state.factions.han.food).toBe(food);
    expect(cheated.state.factions.han.actionPoints).toBe(actions);
    for (const city of Object.values(state.cities)) {
      if (city.owner === 'han' && city.troops > 0) {
        expect(cheated.state.cities[city.id].morale).toBe(100);
        expect(cheated.state.cities[city.id].order).toBe(100);
      }
    }
  });
});
