import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { MINT_COST } from './types';

describe('city minting', () => {
  it('trades prosperity for gold', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    state.cities[cityId].prosperity = 50;
    const gold = state.factions['cao-wei'].gold;
    const actions = state.factions['cao-wei'].actionPoints;
    const minted = executeCommand(state, { type: 'MINT_COIN', cityId });
    expect(minted.error).toBeUndefined();
    expect(minted.state.cities[cityId].prosperity).toBe(50 - MINT_COST.prosperityDrop);
    expect(minted.state.factions['cao-wei'].gold).toBe(gold + MINT_COST.goldGain);
    expect(minted.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(minted.state.log[0]?.text).toContain('开炉铸钱');

    minted.state.cities[cityId].prosperity = MINT_COST.minProsperity + MINT_COST.prosperityDrop - 1;
    expect(executeCommand(minted.state, { type: 'MINT_COIN', cityId }).error).toContain('不宜铸钱');
  });

  it('lets the cheat mint in every prosperous city without spending an order', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const eligible = Object.values(state.cities).filter((city) => city.owner === 'han' && city.prosperity - MINT_COST.prosperityDrop >= MINT_COST.minProsperity);
    const gold = state.factions.han.gold;
    const actions = state.factions.han.actionPoints;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'mint-coin' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.actionPoints).toBe(actions);
    expect(cheated.state.factions.han.gold).toBe(gold + MINT_COST.goldGain * eligible.length);
    for (const city of eligible) {
      expect(cheated.state.cities[city.id].prosperity).toBeCloseTo(city.prosperity - MINT_COST.prosperityDrop, 5);
    }
  });
});
