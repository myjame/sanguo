import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { DISBAND_COST } from './types';

describe('disbanding surplus troops', () => {
  it('sends surplus soldiers home and returns grain', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    state.cities[cityId].troops = 800;
    state.cities[cityId].morale = 70;
    const food = state.factions['cao-wei'].food;
    const actions = state.factions['cao-wei'].actionPoints;
    const disbanded = executeCommand(state, { type: 'DISBAND_TROOPS', cityId });
    expect(disbanded.error).toBeUndefined();
    expect(disbanded.state.cities[cityId].troops).toBe(800 - DISBAND_COST.troops);
    expect(disbanded.state.cities[cityId].morale).toBe(70 + DISBAND_COST.moraleGain);
    expect(disbanded.state.factions['cao-wei'].food).toBe(food + DISBAND_COST.foodGain);
    expect(disbanded.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(disbanded.state.log[0]?.text).toContain('遣散');

    disbanded.state.cities[cityId].troops = DISBAND_COST.minTroops - 1;
    expect(executeCommand(disbanded.state, { type: 'DISBAND_TROOPS', cityId }).error).toContain('不能遣散');
  });

  it('lets the cheat disband surplus garrisons without spending an order', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    for (const city of Object.values(state.cities)) {
      if (city.owner === 'han') city.troops = 900;
    }
    const eligible = Object.values(state.cities).filter((city) => city.owner === 'han');
    const food = state.factions.han.food;
    const actions = state.factions.han.actionPoints;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'disband-troops' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.actionPoints).toBe(actions);
    expect(cheated.state.factions.han.food).toBe(food + DISBAND_COST.foodGain * eligible.length);
    for (const city of eligible) {
      expect(cheated.state.cities[city.id].troops).toBe(900 - DISBAND_COST.troops);
    }
  });
});
