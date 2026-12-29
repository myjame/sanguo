import { describe, expect, it } from 'vitest';
import { CITIES, type FactionId } from '../data/content';
import { createGameState, executeCommand, getActiveMuster } from './engine';
import { validateSave } from './storage';
import { MUSTER_DURATION, MUSTER_GOLD_COST, type GameState } from './types';

function adjacentForeign(state: GameState) {
  for (const city of CITIES) {
    if (state.cities[city.id].owner !== state.playerFaction) continue;
    for (const neighborId of city.neighbors) {
      if (state.cities[neighborId].owner && state.cities[neighborId].owner !== state.playerFaction) {
        return { fromId: city.id, targetId: neighborId, owner: state.cities[neighborId].owner as FactionId };
      }
    }
  }
  throw new Error('no adjacent foreign city');
}

function standing(state: GameState, fromId: string, targetId: string, player: FactionId) {
  const captured = state.cities[targetId].owner === player;
  const attackerLeft = captured ? state.cities[targetId].troops : state.cities[fromId].troops;
  const defenderLeft = captured ? 0 : state.cities[targetId].troops;
  return attackerLeft - defenderLeft;
}

describe('city muster', () => {
  it('spends gold and an order, strengthens that city on defense, then expires', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    expect(state.musters).toBeUndefined();
    const cityId = state.selectedCityId;
    state.factions['cao-wei'].gold = 5000;
    const before = state.factions['cao-wei'].actionPoints;
    const mustered = executeCommand(state, { type: 'MUSTER_CITY', cityId });
    expect(mustered.error).toBeUndefined();
    expect(mustered.state.factions['cao-wei'].gold).toBe(5000 - MUSTER_GOLD_COST);
    expect(mustered.state.factions['cao-wei'].actionPoints).toBe(before - 1);
    expect(getActiveMuster(mustered.state, 'cao-wei', cityId)?.untilTurn).toBe(state.turn + MUSTER_DURATION);
    expect(validateSave(mustered.state)).toBe(true);
    expect(executeCommand(mustered.state, { type: 'MUSTER_CITY', cityId }).error).toContain('尚未解除');

    const { fromId, targetId, owner } = adjacentForeign(state);
    state.factions['cao-wei'].gold = 5000;
    state.factions['cao-wei'].actionPoints = 2;
    state.cities[fromId].troops = 6000;
    state.cities[targetId].troops = 9000;
    state.cities[targetId].fort = 5;
    state.factions['cao-wei'].treaties[owner] = [];
    state.factions[owner].treaties['cao-wei'] = [];
    const commanderId = state.factions['cao-wei'].roster[0];
    const attack = { type: 'START_ATTACK' as const, fromId, toId: targetId, amount: 4000, commanderId, mode: 'auto' as const };
    const plain = executeCommand(state, attack);
    const alerted = structuredClone(state);
    alerted.musters = [{ cityId: targetId, factionId: owner, untilTurn: alerted.turn + MUSTER_DURATION }];
    const held = executeCommand(alerted, attack);
    expect(plain.error).toBeUndefined();
    expect(held.error).toBeUndefined();
    expect(standing(held.state, fromId, targetId, 'cao-wei')).toBeLessThan(standing(plain.state, fromId, targetId, 'cao-wei'));

    const expiring = executeCommand(mustered.state, { type: 'SELECT_CITY', cityId }).state;
    expiring.musters = [{ cityId, factionId: 'cao-wei', untilTurn: expiring.turn }];
    const cleared = executeCommand(expiring, { type: 'END_TURN' });
    expect(cleared.error).toBeUndefined();
    expect(cleared.state.musters).toBeUndefined();
  });

  it('rejects an empty treasury and lets the cheat alert every owned city', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const cityId = Object.values(state.cities).find((city) => city.owner === 'han')!.id;
    state.factions.han.gold = MUSTER_GOLD_COST - 1;
    const poor = executeCommand(state, { type: 'MUSTER_CITY', cityId });
    expect(poor.error).toContain('金钱不足');
    expect(poor.state).toBe(state);
    state.factions.han.gold = 500;
    const actions = state.factions.han.actionPoints;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'muster-all' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.actionPoints).toBe(actions);
    expect(cheated.state.factions.han.gold).toBe(500);
    const owned = Object.values(state.cities).filter((city) => city.owner === 'han');
    expect(cheated.state.musters).toHaveLength(owned.length);
    expect(validateSave(cheated.state)).toBe(true);
  });
});
