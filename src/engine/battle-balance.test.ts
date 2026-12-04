import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand, getAvailableCommanders } from './engine';
import { previewAttack } from './attack-preview';
import { exportSave, parseImportedSave, validateSave } from './storage';
import type { GameState } from './types';

function campaign(attackers = 10000, defenders = 10000, officers = false) {
  const state = createGameState('three-kingdoms-214', 'sun-wu', 1953);
  state.selectedCityId = 'lujiang';
  Object.assign(state.cities.lujiang, { troops: attackers + 500, morale: 80 });
  Object.assign(state.cities.shouchun, { troops: defenders, morale: 80, fort: 0, siege: 0, governorId: null });
  state.factions['sun-wu'].technology.warfare = 0;
  state.factions['cao-wei'].technology.warfare = 0;
  state.factions['sun-wu'].treaties['cao-wei'] = [];
  state.factions['cao-wei'].treaties['sun-wu'] = [];
  state.campaignEffects = [];
  if (!officers) {
    const removed = new Set<string>();
    for (const factionId of ['sun-wu', 'cao-wei'] as const) {
      for (const id of state.factions[factionId].roster) {
        removed.add(id);
        state.generals[id].alive = false;
        state.generals[id].governorCityId = null;
      }
      state.factions[factionId].roster = [];
    }
    for (const city of Object.values(state.cities)) if (city.governorId && removed.has(city.governorId)) city.governorId = null;
  }
  return state;
}

function battle(attackers = 10000, defenders = 10000, officers = false, fort = 0) {
  const state = campaign(attackers, defenders, officers);
  state.cities.shouchun.fort = fort;
  const result = executeCommand(state, {
    type: 'START_ATTACK', fromId: 'lujiang', toId: 'shouchun', amount: attackers,
    commanderId: getAvailableCommanders(state)[0]?.id ?? '',
  });
  expect(result.error).toBeUndefined();
  const begun = result.state;
  // A normal exchange between tactical pulses isolates army size and battle power.
  Object.assign(begun.battle!, { elapsedTicks: 1, paused: false });
  for (const side of [begun.battle!.attacker, begun.battle!.defender]) {
    side.skillCooldown = 99;
    side.skillBoost = 0;
    side.order = 'charge';
  }
  return begun;
}

function exchange(state: GameState) {
  const initial = state.battle!;
  const sourceReserve = state.cities.lujiang.troops;
  const result = executeCommand(state, { type: 'BATTLE_TICK' });
  expect(result.error).toBeUndefined();
  const after = result.state;
  const won = after.cities.shouchun.owner === state.playerFaction;
  const survivingAttackers = after.battle?.attacker.troops
    ?? (won ? after.cities.shouchun.troops : after.cities.lujiang.troops - sourceReserve);
  const survivingDefenders = after.battle?.defender.troops ?? (won ? 0 : after.cities.shouchun.troops);
  return { state: after, attackerLoss: initial.attacker.troops - survivingAttackers, defenderLoss: initial.defender.troops - survivingDefenders };
}

function resolveManualOrder(order: 'charge' | 'hold' | 'flank', attackers = 10000, defenders = 10000) {
  let state = battle(attackers, defenders);
  state.battle!.attacker.order = order;
  state.battle!.paused = false;
  let elapsed = 0;

  while (state.battle && elapsed < 180) {
    state = executeCommand(state, { type: 'BATTLE_TICK' }).state;
    elapsed += 1;
  }

  return {
    outcome: state.cities.shouchun.owner === state.playerFaction ? 'attacker' : 'defender',
    attackerSurvivors: state.cities.shouchun.owner === state.playerFaction
      ? state.cities.shouchun.troops
      : state.cities.lujiang.troops - 500,
    defenderSurvivors: state.cities.shouchun.owner === state.playerFaction ? 0 : state.cities.shouchun.troops,
    elapsed,
  };
}

describe('army-size battle balance', () => {
  it('makes hold reduce incoming losses while charge inflicts more damage', () => {
    const charged = exchange(battle());
    const holdingState = battle();
    holdingState.battle!.attacker.order = 'hold';
    const holding = exchange(holdingState);

    expect(holding.attackerLoss).toBeLessThan(charged.attackerLoss);
    expect(holding.defenderLoss).toBeLessThan(charged.defenderLoss);
  });

  it('lets hold preserve more troops in a full battle while charge wears down the defender faster', () => {
    const charged = resolveManualOrder('charge');
    const holding = resolveManualOrder('hold');

    expect(holding.outcome).toBe(charged.outcome);
    expect(holding.attackerSurvivors).toBeGreaterThan(charged.attackerSurvivors);
    expect(holding.defenderSurvivors).toBeGreaterThan(charged.defenderSurvivors);
  });

  it('lets a larger defending army inflict more ordinary damage without giving a lone defender mass casualties', () => {
    const lone = exchange(battle(10000, 1, true));
    const company = exchange(battle(10000, 100, true));
    const army = exchange(battle(10000, 10000, true));
    expect(lone.attackerLoss).toBeGreaterThanOrEqual(0);
    expect(lone.attackerLoss).toBeLessThanOrEqual(1);
    expect(company.attackerLoss).toBeGreaterThan(lone.attackerLoss);
    expect(army.attackerLoss).toBeGreaterThan(company.attackerLoss);
  });

  it('increases outgoing damage with attacking strength while the unchanged enemy inflicts the same first-exchange damage', () => {
    const smaller = exchange(battle(5000, 10000));
    const larger = exchange(battle(20000, 10000));
    expect(larger.defenderLoss).toBeGreaterThan(smaller.defenderLoss);
    expect(larger.attackerLoss).toBe(smaller.attackerLoss);
  });

  it('converts a three-to-one manpower advantage into conquest with a substantially lower loss share', () => {
    const trial = (attackers: number) => previewAttack(campaign(attackers, 10000), {
      fromId: 'lujiang', toId: 'shouchun', amount: attackers, commanderId: '',
    }).result!;
    const equal = trial(10000);
    const superior = trial(30000);
    expect(superior.attackerWon).toBe(true);
    expect(superior.attackerLosses / superior.committedTroops)
      .toBeLessThan((equal.attackerLosses / equal.committedTroops) / 2);
  });

  it('still occupies an empty city with every committed soldier alive', () => {
    const state = campaign(10000, 0);
    const result = previewAttack(state, { fromId: 'lujiang', toId: 'shouchun', amount: 10000, commanderId: '' });
    expect(result.result).toMatchObject({ attackerWon: true, attackerSurvivors: 10000, attackerLosses: 0, defenderLosses: 0, sourceGarrison: 500 });
  });

  it('retains both the damage and protection benefits of stronger city fortifications', () => {
    const field = exchange(battle(10000, 10000, false, 0));
    const fortified = exchange(battle(10000, 10000, false, 2));
    const stronghold = exchange(battle(10000, 10000, false, 7));
    expect(fortified.attackerLoss).toBeGreaterThan(field.attackerLoss);
    expect(stronghold.attackerLoss).toBeGreaterThan(fortified.attackerLoss);
    expect(fortified.defenderLoss).toBeLessThan(field.defenderLoss);
  });

  it.each(['morale', 'warfare technology', 'commander injury'] as const)('keeps %s relevant to outgoing damage', (factor) => {
    const weaker = battle(10000, 10000, true);
    const stronger = structuredClone(weaker);
    if (factor === 'morale') {
      weaker.battle!.attacker.morale = 35;
      stronger.battle!.attacker.morale = 95;
    } else if (factor === 'warfare technology') {
      weaker.factions[weaker.playerFaction].technology.warfare = 0;
      stronger.factions[stronger.playerFaction].technology.warfare = 3;
    } else {
      weaker.generals[weaker.battle!.attacker.commanderId].injury = 100;
      stronger.generals[stronger.battle!.attacker.commanderId].injury = 0;
    }
    expect(exchange(stronger).defenderLoss).toBeGreaterThan(exchange(weaker).defenderLoss);
  });

  it('uses actual final-exchange casualties for morale and cannot return soldiers who were killed', () => {
    const state = battle(300, 100000);
    state.battle!.attacker.troops = 20;
    const result = exchange(state);
    expect(result.state.battle).toBeNull();
    expect(result.attackerLoss).toBe(20);
    expect(result.state.cities.lujiang.troops).toBe(500);
    expect(result.state.cities.lujiang.morale).toBeGreaterThan(50);
    expect(result.state.cities.lujiang.morale).toBeLessThan(80);
    expect(validateSave(result.state)).toBe(true);
  });

  it.each([[12000, 4000], [3000, 12000]])('keeps %i against %i forecast casualties, real troop totals and save round trips consistent', (attackers, defenders) => {
    const state = campaign(attackers, defenders);
    const original = structuredClone(state);
    const input = { fromId: 'lujiang', toId: 'shouchun', amount: attackers, commanderId: '' };
    const forecast = previewAttack(state, input).result!;
    const actual = executeCommand(state, { type: 'START_ATTACK', ...input, mode: 'auto' });
    expect(actual.error).toBeUndefined();
    expect(forecast.attackerLosses).toBeGreaterThanOrEqual(0);
    expect(forecast.attackerSurvivors).toBeGreaterThanOrEqual(0);
    expect(forecast.attackerLosses + forecast.attackerSurvivors).toBe(attackers);
    expect(actual.state.cities.lujiang.troops).toBe(forecast.sourceGarrison);
    expect(actual.state.cities.shouchun.troops).toBe(forecast.targetGarrison);
    const troops = (campaignState: GameState) => Object.values(campaignState.cities).reduce((total, city) => total + city.troops, 0);
    expect(troops(actual.state)).toBe(troops(state) - forecast.attackerLosses - forecast.defenderLosses);
    expect(validateSave(actual.state)).toBe(true);
    expect(parseImportedSave(exportSave(actual.state))).toEqual(actual.state);
    expect(state).toEqual(original);
  });
});
