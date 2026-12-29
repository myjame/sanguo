import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { TARIFF_COST } from './types';

describe('trade tariffs', () => {
  it('trades public order for gold when the city is prosperous enough', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    const city = state.cities[cityId];
    city.order = 70;
    city.prosperity = 60;
    const food = state.factions['cao-wei'].food;
    const gold = state.factions['cao-wei'].gold;
    const actions = state.factions['cao-wei'].actionPoints;
    const taxed = executeCommand(state, { type: 'COLLECT_TARIFF', cityId });
    expect(taxed.error).toBeUndefined();
    expect(taxed.state.cities[cityId].order).toBe(70 - TARIFF_COST.orderDrop);
    expect(taxed.state.cities[cityId].prosperity).toBeCloseTo(60, 5);
    expect(taxed.state.factions['cao-wei'].gold).toBe(gold + TARIFF_COST.goldGain);
    expect(taxed.state.factions['cao-wei'].food).toBe(food);
    expect(taxed.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(taxed.state.log[0]?.text).toContain('征商税');

    taxed.state.cities[cityId].order = TARIFF_COST.minOrder + TARIFF_COST.orderDrop - 1;
    expect(executeCommand(taxed.state, { type: 'COLLECT_TARIFF', cityId }).error).toContain('不宜征商税');
    state.cities[cityId].prosperity = TARIFF_COST.minProsperity - 1;
    expect(executeCommand(state, { type: 'COLLECT_TARIFF', cityId }).error).toContain('繁荣不足');
  });

  it('lets the cheat tax every eligible city without spending an order', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const owned = Object.values(state.cities).filter((city) => city.owner === 'cao-wei');
    expect(owned.length).toBeGreaterThan(0);
    for (const city of owned) {
      city.order = 80;
      city.prosperity = 70;
    }
    const gold = state.factions['cao-wei'].gold;
    const actions = state.factions['cao-wei'].actionPoints;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'collect-tariffs' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions['cao-wei'].actionPoints).toBe(actions);
    expect(cheated.state.factions['cao-wei'].gold).toBe(gold + TARIFF_COST.goldGain * owned.length);
    for (const city of owned) expect(cheated.state.cities[city.id].order).toBeCloseTo(80 - TARIFF_COST.orderDrop, 5);
  });
});
