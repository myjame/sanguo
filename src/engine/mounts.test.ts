import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { MOUNT_CHEAT_TROOPS, MOUNT_COST } from './types';

describe('buying mounts', () => {
  it('spends gold to add riders and a little morale', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    const troops = state.cities[cityId].troops;
    const morale = state.cities[cityId].morale;
    const gold = state.factions['cao-wei'].gold;
    const actions = state.factions['cao-wei'].actionPoints;
    const bought = executeCommand(state, { type: 'BUY_MOUNTS', cityId });
    expect(bought.error).toBeUndefined();
    expect(bought.state.cities[cityId].troops).toBe(troops + MOUNT_COST.troops);
    expect(bought.state.cities[cityId].morale).toBeCloseTo(Math.min(100, morale + MOUNT_COST.moraleGain), 5);
    expect(bought.state.factions['cao-wei'].gold).toBe(gold - MOUNT_COST.gold);
    expect(bought.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(bought.state.log[0]?.text).toContain('购马');

    state.factions['cao-wei'].gold = MOUNT_COST.gold - 1;
    const poor = executeCommand(state, { type: 'BUY_MOUNTS', cityId });
    expect(poor.error).toContain('金钱不足');
    expect(poor.state).toBe(state);
  });

  it('lets the cheat add riders without spending gold', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const owned = Object.values(state.cities).filter((city) => city.owner === 'han').map((city) => ({
      id: city.id, troops: city.troops,
    }));
    const gold = state.factions.han.gold;
    const actions = state.factions.han.actionPoints;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'buy-mounts' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.gold).toBe(gold);
    expect(cheated.state.factions.han.actionPoints).toBe(actions);
    for (const city of owned) {
      expect(cheated.state.cities[city.id].troops).toBe(city.troops + MOUNT_CHEAT_TROOPS);
    }
  });
});
