import { describe, expect, it } from 'vitest';
import { CITIES, type FactionId } from '../data/content';
import { createGameState, executeCommand } from './engine';
import { BORDER_MARKET_COST, type GameState } from './types';

function borderCity(state: GameState) {
  for (const city of CITIES) {
    if (state.cities[city.id].owner !== state.playerFaction) continue;
    for (const neighborId of city.neighbors) {
      const owner = state.cities[neighborId].owner;
      if (owner && owner !== state.playerFaction) return { cityId: city.id, partner: owner as FactionId };
    }
  }
  throw new Error('no border city');
}

describe('border market', () => {
  it('buys more grain from a friendly neighbor and thaws a cold one', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const { cityId, partner } = borderCity(state);
    const actor = state.factions['cao-wei'];
    actor.relations[partner] = 12;
    state.factions[partner].relations['cao-wei'] = 12;
    const food = actor.food;
    const gold = actor.gold;
    const friendly = executeCommand(state, { type: 'BORDER_MARKET', cityId });
    expect(friendly.error).toBeUndefined();
    expect(friendly.state.factions['cao-wei'].food).toBe(food + BORDER_MARKET_COST.friendlyFood);
    expect(friendly.state.factions['cao-wei'].gold).toBe(gold - BORDER_MARKET_COST.gold);
    expect(friendly.state.factions['cao-wei'].relations[partner]).toBe(12);
    expect(friendly.state.factions['cao-wei'].actionPoints).toBe(actor.actionPoints - 1);

    const cold = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const edge = borderCity(cold);
    cold.factions['cao-wei'].relations[edge.partner] = -20;
    cold.factions[edge.partner].relations['cao-wei'] = -16;
    const coldFood = cold.factions['cao-wei'].food;
    const traded = executeCommand(cold, { type: 'BORDER_MARKET', cityId: edge.cityId });
    expect(traded.state.factions['cao-wei'].food).toBe(coldFood + BORDER_MARKET_COST.coldFood);
    expect(traded.state.factions['cao-wei'].relations[edge.partner]).toBe(-16);
    expect(traded.state.factions[edge.partner].relations['cao-wei']).toBe(-12);

    const inland = CITIES.find((city) => state.cities[city.id].owner === 'cao-wei'
      && city.neighbors.every((id) => state.cities[id].owner === 'cao-wei'));
    expect(inland).toBeTruthy();
    expect(executeCommand(state, { type: 'BORDER_MARKET', cityId: inland!.id }).error).toContain('不临他境');
  });

  it('lets the cheat buy friendly grain at every border without spending gold', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const gold = state.factions.han.gold;
    const food = state.factions.han.food;
    const borders = CITIES.filter((city) => state.cities[city.id].owner === 'han'
      && city.neighbors.some((id) => state.cities[id].owner !== 'han'));
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'border-market' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.gold).toBe(gold);
    expect(cheated.state.factions.han.food).toBe(food + BORDER_MARKET_COST.friendlyFood * borders.length);
  });
});
