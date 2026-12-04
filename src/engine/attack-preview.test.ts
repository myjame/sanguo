import { describe, expect, it } from 'vitest';
import { CITIES } from '../data/content';
import { createGameState, executeCommand, getAvailableCommanders } from './engine';
import { previewAttack, type AttackPreviewInput } from './attack-preview';
import type { GameState } from './types';

function campaign(seed = 1) {
  const state = createGameState('three-kingdoms-214', 'sun-wu', seed);
  state.selectedCityId = 'lujiang';
  state.cities.lujiang.troops = 5000;
  state.cities.lujiang.morale = 90;
  Object.assign(state.cities.shouchun, { troops: 1000, morale: 60, fort: 2, siege: 1 });
  state.factions[state.playerFaction].treaties['cao-wei'] = [];
  state.factions['cao-wei'].treaties[state.playerFaction] = [];
  return state;
}

function order(state: GameState, amount = 4000): AttackPreviewInput {
  return { fromId: 'lujiang', toId: 'shouchun', amount, commanderId: getAvailableCommanders(state)[0]?.id ?? '' };
}

function automatic(state: GameState, input: AttackPreviewInput) {
  const simulation = executeCommand(state, { type: 'START_ATTACK', ...input, mode: 'auto' });
  expect(simulation.error).toBeUndefined();
  return simulation.state;
}

describe('attack preview', () => {
  it('matches actual automatic conquest and leaves the entire campaign and RNG untouched', () => {
    const state = campaign();
    const input = order(state);
    const before = structuredClone(state);
    const preview = previewAttack(state, input);
    const after = automatic(state, input);

    expect(preview.error).toBeUndefined();
    expect(preview.result).toMatchObject({
      attackerWon: true, committedTroops: 4000,
      sourceGarrison: 1000, targetGarrison: after.cities.shouchun.troops,
      attackerSurvivors: after.cities.shouchun.troops,
      attackerLosses: 4000 - after.cities.shouchun.troops,
      defenderLosses: 1000, targetOwner: state.playerFaction,
      siegeBefore: 1, siegeAfter: 0, fortBefore: 2, fortAfter: 1,
    });
    expect(previewAttack(state, input)).toEqual(preview);
    expect(state).toEqual(before);
  });

  it('separates surviving attackers returning from a defeat from the original source garrison', () => {
    const state = campaign();
    state.cities.lujiang.troops = 10000;
    state.cities.lujiang.morale = 20;
    state.cities.shouchun.troops = 6000;
    state.cities.shouchun.morale = 100;
    state.cities.shouchun.fort = 7;
    state.cities.shouchun.siege = 3;
    const input = order(state, 6000);
    const after = automatic(state, input);
    const preview = previewAttack(state, input).result!;

    expect(preview.attackerWon).toBe(false);
    expect(preview.attackerSurvivors).toBe(after.cities.lujiang.troops - 4000);
    expect(preview.attackerSurvivors).toBeGreaterThan(0);
    expect(preview.attackerSurvivors).toBeLessThan(6000);
    expect(preview.attackerLosses + preview.attackerSurvivors).toBe(6000);
    expect(preview.sourceGarrison).toBe(after.cities.lujiang.troops);
    expect(preview.targetGarrison).toBe(after.cities.shouchun.troops);
    expect(preview.defenderLosses).toBe(6000 - after.cities.shouchun.troops);
    expect(preview).toMatchObject({ siegeBefore: 3, siegeAfter: 0, fortBefore: 7, fortAfter: 6 });
  });

  it('preserves actual validation errors for treaty, amount, commander and phase restrictions', () => {
    const cases: Array<(state: GameState, input: AttackPreviewInput) => void> = [
      (state) => { state.factions[state.playerFaction].treaties['cao-wei'] = ['alliance']; },
      (_state, input) => { input.amount = 299; },
      (_state, input) => { input.commanderId = ''; },
      (state) => { state.factions[state.playerFaction].actionPoints = 0; },
      (state) => { state.phase = 'ended'; },
    ];
    for (const change of cases) {
      const state = campaign();
      const input = order(state);
      change(state, input);
      const before = structuredClone(state);
      const actual = executeCommand(state, { type: 'START_ATTACK', ...input, mode: 'auto' });
      expect(actual.error).toBeTruthy();
      expect(previewAttack(state, input)).toEqual({ error: actual.error });
      expect(state).toEqual(before);
    }
  });

  it('supports a wounded commander and reports both sides’ new captures and injuries exactly', () => {
    const state = campaign(10000);
    const input = order(state);
    state.generals[input.commanderId].injury = 25;
    Object.assign(state.cities.shouchun, { troops: 1, morale: 5 });
    const defenderId = executeCommand(state, { type: 'START_ATTACK', ...input }).state.battle!.defender.commanderId;
    const before = structuredClone(state);
    const after = automatic(state, input);
    const preview = previewAttack(state, input).result!;
    expect(preview.capturedGenerals).toEqual(Object.values(after.generals)
      .filter((general) => general.capturedBy && general.capturedBy !== before.generals[general.id].capturedBy)
      .map((general) => general.id));
    expect(preview.injuredGenerals).toEqual(Object.values(after.generals)
      .filter((general) => general.injury > before.generals[general.id].injury)
      .map((general) => general.id));
    expect(preview.capturedGenerals).toEqual([defenderId]);
    expect(preview.injuredGenerals).toEqual([defenderId]);
    expect(preview.injuredGenerals).not.toContain(input.commanderId);
    expect(preview.attackerSurvivors).toBe(after.cities.shouchun.troops);
    expect(state).toEqual(before);
  });

  it('can preview a deputy-led assault on an empty neutral city without inventing defender casualties', () => {
    const state = campaign();
    for (const id of state.factions[state.playerFaction].roster) {
      state.generals[id].alive = false;
      state.generals[id].governorCityId = null;
    }
    state.factions[state.playerFaction].roster = [];
    for (const city of Object.values(state.cities)) if (city.owner === state.playerFaction) city.governorId = null;
    Object.assign(state.cities.shouchun, { owner: null, troops: 0, governorId: null, fort: 0 });
    const input = order(state, 300);
    const after = automatic(state, input);
    const preview = previewAttack(state, input).result!;

    expect(input.commanderId).toBe('');
    expect(preview).toMatchObject({ attackerWon: true, attackerSurvivors: 300, attackerLosses: 0, defenderLosses: 0, targetOwner: state.playerFaction, capturedGenerals: [], injuredGenerals: [] });
    expect(preview.attackerSurvivors).toBe(after.cities.shouchun.troops);
    expect(preview.attackerLosses).toBe(300 - after.cities.shouchun.troops);
  });

  it.each([false, true])('keeps survivors exact when victory ends a campaign (full unification: %s)', (unified) => {
    const state = createGameState('yiling-221', 'shu-han', 7);
    for (const city of Object.values(state.cities)) if (unified || ['yongan', 'xiangyang'].includes(city.id)) city.owner = state.playerFaction;
    Object.assign(state.cities.yongan, { troops: 8000, morale: 95 });
    Object.assign(state.cities.jiangling, { owner: 'sun-wu', troops: 100, morale: 20, fort: 2 });
    state.factions[state.playerFaction].treaties['sun-wu'] = [];
    state.pendingEvent = { id: 'pending-victory', title: '待议史事', description: '尚未抉择。', year: state.year, choices: [] };
    const input = { fromId: 'yongan', toId: 'jiangling', amount: 6000, commanderId: getAvailableCommanders(state)[0].id };
    const before = structuredClone(state);
    const after = automatic(state, input);
    const preview = previewAttack(state, input).result!;

    expect(after.outcome).toBe('victory');
    expect(after.pendingEvent).toBeNull();
    expect(preview.attackerSurvivors).toBe(after.cities.jiangling.troops);
    expect(preview.attackerLosses + preview.attackerSurvivors).toBe(6000);
    expect(preview.sourceGarrison).toBe(2000);
    if (unified) expect(Object.values(after.cities).filter((city) => city.owner === state.playerFaction)).toHaveLength(CITIES.length);
    expect(state).toEqual(before);
  });
});
