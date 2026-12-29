import { describe, expect, it } from 'vitest';
import { CITIES, type FactionId } from '../data/content';
import { createGameState, executeCommand, getActiveScout, getScoutDepartureCity } from './engine';
import { validateSave } from './storage';
import { SCOUT_DURATION, SCOUT_GOLD_COST, type GameState } from './types';

function adjacentForeign(state: GameState) {
  for (const city of CITIES) {
    if (state.cities[city.id].owner !== state.playerFaction) continue;
    for (const neighborId of city.neighbors) {
      if (state.cities[neighborId].owner !== state.playerFaction) return { fromId: city.id, targetId: neighborId };
    }
  }
  throw new Error('no adjacent foreign city');
}

function arm(state: GameState, fromId: string, targetId: string) {
  const actor = state.factions[state.playerFaction];
  actor.gold = 5000;
  actor.actionPoints = 2;
  state.cities[fromId].troops = 6000;
  state.cities[fromId].morale = 80;
  state.cities[targetId].troops = 9000;
  state.cities[targetId].morale = 80;
  state.cities[targetId].fort = 5;
  const owner = state.cities[targetId].owner;
  if (owner) {
    actor.treaties[owner] = [];
    state.factions[owner].treaties[state.playerFaction] = [];
  }
}

function standing(state: GameState, fromId: string, targetId: string, player: FactionId) {
  const captured = state.cities[targetId].owner === player;
  const attackerLeft = captured ? state.cities[targetId].troops : state.cities[fromId].troops;
  const defenderLeft = captured ? 0 : state.cities[targetId].troops;
  return attackerLeft - defenderLeft;
}

describe('adjacent scouting', () => {
  it('spends gold and an action, aids the next attack, then expires without leaving the field', () => {
    const state = createGameState('yellow-turban-184', 'han', 123456);
    expect(state.scouts).toBeUndefined();
    const { fromId, targetId } = adjacentForeign(state);
    expect(getScoutDepartureCity(state, targetId)).toBeTruthy();
    arm(state, fromId, targetId);
    const commanderId = state.factions[state.playerFaction].roster[0];
    const attack = { type: 'START_ATTACK' as const, fromId, toId: targetId, amount: 4000, commanderId, mode: 'auto' as const };

    const plain = executeCommand(state, attack);
    expect(plain.error).toBeUndefined();
    const scouted = executeCommand(state, { type: 'SCOUT_CITY', fromId, targetId });
    expect(scouted.error).toBeUndefined();
    expect(scouted.state.factions[state.playerFaction].gold).toBe(5000 - SCOUT_GOLD_COST);
    expect(scouted.state.factions[state.playerFaction].actionPoints).toBe(1);
    expect(getActiveScout(scouted.state, state.playerFaction, targetId)?.untilTurn).toBe(state.turn + SCOUT_DURATION);
    expect(validateSave(scouted.state)).toBe(true);
    expect(executeCommand(scouted.state, { type: 'SCOUT_CITY', fromId, targetId }).error).toContain('尚未过期');

    const boosted = executeCommand(scouted.state, attack);
    expect(boosted.error).toBeUndefined();
    expect(standing(boosted.state, fromId, targetId, state.playerFaction)).toBeGreaterThan(standing(plain.state, fromId, targetId, state.playerFaction));

    const expiring = executeCommand(scouted.state, { type: 'SELECT_CITY', cityId: fromId }).state;
    expiring.scouts = [{ cityId: targetId, factionId: state.playerFaction, untilTurn: expiring.turn }];
    const cleared = executeCommand(expiring, { type: 'END_TURN' });
    expect(cleared.error).toBeUndefined();
    expect(cleared.state.scouts).toBeUndefined();
  });

  it('rejects an unaffordable or non-adjacent scout and lets the cheat mark every foreign city', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const { fromId, targetId } = adjacentForeign(state);
    state.factions.han.gold = SCOUT_GOLD_COST - 1;
    const poor = executeCommand(state, { type: 'SCOUT_CITY', fromId, targetId });
    expect(poor.error).toContain('金钱不足');
    expect(poor.state).toBe(state);

    const distant = CITIES.find((city) => city.id !== targetId && !CITIES.find((item) => item.id === fromId)?.neighbors.includes(city.id));
    expect(distant).toBeTruthy();
    state.factions.han.gold = 5000;
    const blocked = executeCommand(state, { type: 'SCOUT_CITY', fromId, targetId: distant!.id });
    expect(blocked.error).toMatch(/相邻|无需侦察/);

    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'scout-all' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    const foreign = Object.values(state.cities).filter((city) => city.owner !== state.playerFaction);
    expect(cheated.state.scouts).toHaveLength(foreign.length);
    expect(validateSave(cheated.state)).toBe(true);
    const tampered = { ...cheated.state, scouts: [{ cityId: 'not-a-city', factionId: 'han', untilTurn: 1 }] };
    expect(validateSave(tampered)).toBe(false);
  });
});
