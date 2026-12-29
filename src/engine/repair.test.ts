import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { FORT_CAP, REPAIR_COST } from './types';

describe('wall repair', () => {
  it('spends gold and an order to raise fortification by one level', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    const fort = state.cities[cityId].fort;
    const gold = state.factions['cao-wei'].gold;
    const actions = state.factions['cao-wei'].actionPoints;
    const repaired = executeCommand(state, { type: 'REPAIR_WALL', cityId });
    expect(repaired.error).toBeUndefined();
    expect(repaired.state.cities[cityId].fort).toBe(fort + 1);
    expect(repaired.state.factions['cao-wei'].gold).toBe(gold - REPAIR_COST.gold);
    expect(repaired.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(repaired.state.log[0]?.text).toContain('修缮城防');

    repaired.state.cities[cityId].fort = FORT_CAP;
    expect(executeCommand(repaired.state, { type: 'REPAIR_WALL', cityId }).error).toContain('城防已达上限');

    state.factions['cao-wei'].gold = REPAIR_COST.gold - 1;
    const poor = executeCommand(state, { type: 'REPAIR_WALL', cityId });
    expect(poor.error).toContain('金钱不足');
    expect(poor.state).toBe(state);
  });

  it('lets the cheat raise every owned wall to the cap', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const gold = state.factions.han.gold;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'repair-all' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.gold).toBe(gold);
    for (const city of Object.values(state.cities)) {
      if (city.owner === 'han') expect(cheated.state.cities[city.id].fort).toBe(FORT_CAP);
    }
  });
});
