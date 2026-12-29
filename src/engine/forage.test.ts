import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { FORAGE_MIN_MORALE, FORAGE_MORALE_DROP, FORAGE_YIELD } from './types';

describe('local foraging', () => {
  it('adds the seasonal grain yield and lowers morale', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    state.season = 0;
    state.cities[cityId].morale = 80;
    const food = state.factions['cao-wei'].food;
    const actions = state.factions['cao-wei'].actionPoints;
    const foraged = executeCommand(state, { type: 'FORAGE_CITY', cityId });
    expect(foraged.error).toBeUndefined();
    expect(foraged.state.factions['cao-wei'].food).toBe(food + FORAGE_YIELD[0]);
    expect(foraged.state.cities[cityId].morale).toBe(80 - FORAGE_MORALE_DROP);
    expect(foraged.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(foraged.state.log[0]?.text).toContain(`就地征粮 ${FORAGE_YIELD[0]}`);

    state.season = 3;
    state.cities[cityId].morale = 80;
    const winter = executeCommand(state, { type: 'FORAGE_CITY', cityId });
    expect(winter.state.factions['cao-wei'].food).toBe(food + FORAGE_YIELD[3]);
    expect(winter.state.log[0]?.text).toContain('冬季');

    winter.state.cities[cityId].morale = FORAGE_MIN_MORALE + FORAGE_MORALE_DROP - 1;
    expect(executeCommand(winter.state, { type: 'FORAGE_CITY', cityId }).error).toContain('军心过低');
  });

  it('lets the cheat forage every eligible city without spending an order', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    state.season = 2;
    const actions = state.factions.han.actionPoints;
    const food = state.factions.han.food;
    const eligible = Object.values(state.cities).filter((city) => city.owner === 'han' && city.troops >= 200);
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'forage-all' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.actionPoints).toBe(actions);
    expect(cheated.state.factions.han.food).toBe(food + FORAGE_YIELD[2] * eligible.length);
    for (const city of eligible) {
      expect(cheated.state.cities[city.id].morale).toBeGreaterThanOrEqual(FORAGE_MIN_MORALE);
    }
  });
});
