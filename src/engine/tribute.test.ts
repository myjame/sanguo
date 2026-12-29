import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import { TRIBUTE_CHEAT_RENOWN, TRIBUTE_COST } from './types';

describe('victory tribute', () => {
  it('spends gold and an order to raise renown', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const renown = state.factions['cao-wei'].renown;
    const gold = state.factions['cao-wei'].gold;
    const actions = state.factions['cao-wei'].actionPoints;
    const presented = executeCommand(state, { type: 'PRESENT_TRIBUTE' });
    expect(presented.error).toBeUndefined();
    expect(presented.state.factions['cao-wei'].renown).toBe(renown + TRIBUTE_COST.renown);
    expect(presented.state.factions['cao-wei'].gold).toBe(gold - TRIBUTE_COST.gold);
    expect(presented.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(presented.state.log[0]?.text).toContain('献捷请封');

    state.factions['cao-wei'].gold = TRIBUTE_COST.gold - 1;
    const poor = executeCommand(state, { type: 'PRESENT_TRIBUTE' });
    expect(poor.error).toContain('金钱不足');
    expect(poor.state).toBe(state);
  });

  it('lets the cheat add renown without spending gold or an order', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const renown = state.factions.han.renown;
    const gold = state.factions.han.gold;
    const actions = state.factions.han.actionPoints;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'tribute' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.renown).toBe(renown + TRIBUTE_CHEAT_RENOWN);
    expect(cheated.state.factions.han.gold).toBe(gold);
    expect(cheated.state.factions.han.actionPoints).toBe(actions);
  });
});
