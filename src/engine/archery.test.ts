import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { ARCHERY_COST } from './types';

describe('archery drill', () => {
  it('spends gold and food to raise morale', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    const city = state.cities[cityId];
    city.morale = 70;
    city.troops = Math.max(city.troops, ARCHERY_COST.minTroops);
    const order = city.order;
    const gold = state.factions['cao-wei'].gold;
    const food = state.factions['cao-wei'].food;
    const actions = state.factions['cao-wei'].actionPoints;
    const drilled = executeCommand(state, { type: 'DRILL_ARCHERY', cityId });
    expect(drilled.error).toBeUndefined();
    expect(drilled.state.cities[cityId].morale).toBe(70 + ARCHERY_COST.moraleGain);
    expect(drilled.state.cities[cityId].order).toBeCloseTo(order, 5);
    expect(drilled.state.factions['cao-wei'].gold).toBe(gold - ARCHERY_COST.gold);
    expect(drilled.state.factions['cao-wei'].food).toBe(food - ARCHERY_COST.food);
    expect(drilled.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(drilled.state.log[0]?.text).toContain('习射');

    drilled.state.cities[cityId].troops = ARCHERY_COST.minTroops - 1;
    expect(executeCommand(drilled.state, { type: 'DRILL_ARCHERY', cityId }).error).toContain('驻军不足');
    drilled.state.cities[cityId].troops = ARCHERY_COST.minTroops;
    drilled.state.cities[cityId].morale = 100;
    expect(executeCommand(drilled.state, { type: 'DRILL_ARCHERY', cityId }).error).toContain('军心已达上限');
  });

  it('lets the cheat drill every garrisoned city without spending supplies', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const targets = Object.values(state.cities).filter((city) => city.owner === 'han');
    expect(targets.length).toBeGreaterThan(0);
    for (const city of targets) {
      city.morale = 60;
      city.troops = Math.max(city.troops, ARCHERY_COST.minTroops);
    }
    const gold = state.factions.han.gold;
    const food = state.factions.han.food;
    const actions = state.factions.han.actionPoints;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'drill-archery' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.gold).toBe(gold);
    expect(cheated.state.factions.han.food).toBe(food);
    expect(cheated.state.factions.han.actionPoints).toBe(actions);
    for (const city of targets) {
      expect(cheated.state.cities[city.id].morale).toBe(60 + ARCHERY_COST.moraleGain);
    }
  });
});
