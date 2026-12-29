import { describe, expect, it } from 'vitest';
import { CITIES, type FactionId } from '../data/content';
import { createGameState, executeCommand } from './engine';
import { HARASS_COST, type GameState } from './types';

function borderPair(state: GameState) {
  for (const city of CITIES) {
    if (state.cities[city.id].owner !== state.playerFaction) continue;
    for (const neighborId of city.neighbors) {
      const owner = state.cities[neighborId].owner;
      if (owner && owner !== state.playerFaction) return { cityId: city.id, targetId: neighborId, partner: owner as FactionId };
    }
  }
  throw new Error('no border city');
}

describe('border harassment', () => {
  it('spends gold to shake a neighboring enemy and earn renown', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1930);
    const { cityId } = borderPair(state);
    const enemyNeighbors = CITIES.find((city) => city.id === cityId)!.neighbors.filter((id) => {
      const owner = state.cities[id].owner;
      return owner && owner !== state.playerFaction;
    });
    for (const id of enemyNeighbors) {
      state.cities[id].morale = 50;
      state.cities[id].order = 50;
    }
    const gold = state.factions['cao-wei'].gold;
    const renown = state.factions['cao-wei'].renown;
    const actions = state.factions['cao-wei'].actionPoints;
    const harassed = executeCommand(state, { type: 'HARASS_BORDER', cityId });
    expect(harassed.error).toBeUndefined();
    const hit = enemyNeighbors.find((id) => harassed.state.cities[id].morale !== 50);
    expect(hit).toBeTruthy();
    expect(harassed.state.cities[hit!].morale).toBe(50 - HARASS_COST.moraleDrop);
    expect(harassed.state.cities[hit!].order).toBe(50 - HARASS_COST.orderDrop);
    expect(harassed.state.factions['cao-wei'].gold).toBe(gold - HARASS_COST.gold);
    expect(harassed.state.factions['cao-wei'].renown).toBe(renown + HARASS_COST.renown);
    expect(harassed.state.factions['cao-wei'].actionPoints).toBe(actions - 1);
    expect(harassed.state.log[0]?.text).toContain('袭扰');

    for (const neighborId of CITIES.find((city) => city.id === cityId)!.neighbors) {
      const neighbor = harassed.state.cities[neighborId];
      if (neighbor.owner && neighbor.owner !== 'cao-wei') neighbor.morale = HARASS_COST.floor;
    }
    expect(executeCommand(harassed.state, { type: 'HARASS_BORDER', cityId }).error).toContain('还能袭扰');
  });

  it('lets the cheat shake every enemy city on our border', () => {
    const state = createGameState('yellow-turban-184', 'han', 8);
    const targets = Object.values(state.cities).filter((city) => city.owner && city.owner !== 'han'
      && (CITIES.find((item) => item.id === city.id)?.neighbors ?? []).some((id) => state.cities[id].owner === 'han')
      && city.morale > HARASS_COST.floor).map((city) => ({ id: city.id, morale: city.morale }));
    const gold = state.factions.han.gold;
    const cheated = executeCommand(state, { type: 'CHEAT', effect: 'harass-borders' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.factions.han.gold).toBe(gold);
    expect(targets.length).toBeGreaterThan(0);
    for (const target of targets) {
      expect(cheated.state.cities[target.id].morale).toBe(Math.max(HARASS_COST.floor, target.morale - HARASS_COST.moraleDrop));
    }
  });
});
