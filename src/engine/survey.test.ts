import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { SURVEY_COST } from './types';

describe('field survey', () => {
  it('spends gold to raise prosperity and order', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const cityId = state.selectedCityId;
    const prosperity = state.cities[cityId].prosperity;
    const order = state.cities[cityId].order;
    const gold = state.factions['cao-wei'].gold;
    const actions = state.factions['cao-wei'].actionPoints;
    const surveyed = executeCommand(state, { type: 'SURVEY_FIELDS', cityId });
    expect(surveyed.error).toBeUndefined();
    expect(surveyed.state.cities[cityId].prosperity).toBeCloseTo(Math.min(100, prosperity + SURVEY_COST.prosperityGain), 5);
    expect(surveyed.state.cities[cityId].order).toBeCloseTo(Math.min(100, order + SURVEY_COST.orderGain), 5);
    expect(surveyed.state.factions['cao-wei'].gold).toBe(gold - SURVEY_COST.gold);
    expect(surveyed.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(surveyed.state.log[0]?.text).toContain('清丈田亩');

    surveyed.state.cities[cityId].prosperity = 100;
    expect(executeCommand(surveyed.state, { type: 'SURVEY_FIELDS', cityId }).error).toContain('繁荣已达上限');

    state.factions['cao-wei'].gold = SURVEY_COST.gold - 1;
    const poor = executeCommand(state, { type: 'SURVEY_FIELDS', cityId });
    expect(poor.error).toContain('金钱不足');
    expect(poor.state).toBe(state);
  });

  it('lets the cheat survey every unfinished city without spending gold', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const targets = Object.values(state.cities).filter((city) => city.owner === 'han' && city.prosperity < 100).map((city) => ({
      id: city.id, prosperity: city.prosperity, order: city.order,
    }));
    const gold = state.factions.han.gold;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'survey-fields' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.gold).toBe(gold);
    for (const city of targets) {
      expect(cheated.state.cities[city.id].prosperity).toBeCloseTo(Math.min(100, city.prosperity + SURVEY_COST.prosperityGain), 5);
      expect(cheated.state.cities[city.id].order).toBeCloseTo(Math.min(100, city.order + SURVEY_COST.orderGain), 5);
    }
  });
});
