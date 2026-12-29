import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { GRAIN_SALE } from './types';

describe('selling grain', () => {
  it('trades food for gold without changing the city', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    const city = state.cities[cityId];
    const order = city.order;
    const morale = city.morale;
    const prosperity = city.prosperity;
    const food = state.factions['cao-wei'].food;
    const gold = state.factions['cao-wei'].gold;
    const actions = state.factions['cao-wei'].actionPoints;
    const sold = executeCommand(state, { type: 'SELL_GRAIN', cityId });
    expect(sold.error).toBeUndefined();
    expect(sold.state.factions['cao-wei'].food).toBe(food - GRAIN_SALE.food);
    expect(sold.state.factions['cao-wei'].gold).toBe(gold + GRAIN_SALE.goldGain);
    expect(sold.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(sold.state.cities[cityId].order).toBeCloseTo(order, 5);
    expect(sold.state.cities[cityId].morale).toBeCloseTo(morale, 5);
    expect(sold.state.cities[cityId].prosperity).toBeCloseTo(prosperity, 5);
    expect(sold.state.log[0]?.text).toContain('粜粮');

    state.factions['cao-wei'].food = GRAIN_SALE.food - 1;
    const poor = executeCommand(state, { type: 'SELL_GRAIN', cityId });
    expect(poor.error).toContain('粮草不足');
    expect(poor.state).toBe(state);
  });

  it('lets the cheat sell grain for every owned city without spending food', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const owned = Object.values(state.cities).filter((city) => city.owner === 'han');
    const food = state.factions.han.food;
    const gold = state.factions.han.gold;
    const actions = state.factions.han.actionPoints;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'sell-grain' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(owned.length).toBeGreaterThan(0);
    expect(cheated.state.factions.han.food).toBe(food);
    expect(cheated.state.factions.han.actionPoints).toBe(actions);
    expect(cheated.state.factions.han.gold).toBe(gold + GRAIN_SALE.goldGain * owned.length);
  });
});
