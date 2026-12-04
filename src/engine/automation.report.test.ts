import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/content';
import {
  buildAutomationPlan, DEFAULT_AUTOMATION_OPTIONS, executeAutomationCommands,
  type AutomationOptions,
} from './automation';
import { createGameState, executeCommand, getAvailableCommanders } from './engine';
import { validateSave } from './storage';
import type { GameState } from './types';

const expansionOnly: AutomationOptions = {
  ...DEFAULT_AUTOMATION_OPTIONS,
  turns: 1,
  governors: false,
  research: false,
  recruitGenerals: false,
  construction: false,
  recruitTroops: false,
  reinforceFronts: false,
  diplomacy: false,
  expansion: true,
};

function prepareSingleBorder(seed = 471) {
  const state = createGameState('three-kingdoms-214', 'cao-wei', seed);
  for (const faction of Object.values(state.factions)) faction.active = faction.id === state.playerFaction;
  for (const person of Object.values(state.generals)) person.governorCityId = null;
  for (const city of Object.values(state.cities)) {
    city.owner = null;
    city.troops = 100000;
    city.morale = 100;
    city.fort = 0;
    city.governorId = null;
  }
  for (const cityId of ['shouchun', 'xuzhou', 'runan', 'jianye']) {
    state.cities[cityId].owner = state.playerFaction;
    state.cities[cityId].troops = 0;
  }
  state.cities.shouchun.troops = 10000;
  state.cities.lujiang.owner = 'sun-wu';
  state.cities.lujiang.troops = 4500;
  state.factions[state.playerFaction].treaties['sun-wu'] = [];
  state.factions['sun-wu'].treaties[state.playerFaction] = [];
  return state;
}

function bestCommander(state: GameState) {
  return getAvailableCommanders(state).sort((a, b) =>
    (b.stats.warfare * 0.65 + b.stats.strategy * 0.35)
    - (a.stats.warfare * 0.65 + a.stats.strategy * 0.35))[0].id;
}

function prepareDefendedBorder(defenderTroops: number, injuredCommanders = false) {
  const state = prepareSingleBorder(731);
  state.cities.lujiang.troops = defenderTroops;
  state.factions['sun-wu'].technology.warfare = 3;
  state.campaignEffects = [{
    id: 'prepared-defense', sourceEventId: 'test', title: '守城工事', description: '守方战力提高。',
    factionId: 'sun-wu', remainingSeasons: 3, kind: 'defense-power', amount: 0.5, cityIds: ['lujiang'],
  }];
  if (injuredCommanders) for (const generalId of state.factions[state.playerFaction].roster) {
    state.generals[generalId].injury = 100;
    state.generals[generalId].loyalty = 0;
  }
  return state;
}

function campaignSnapshot(state: GameState) {
  const actor = state.factions[state.playerFaction];
  const required = SCENARIOS.find((scenario) => scenario.id === state.scenarioId)!.requiredVictoryCities;
  return {
    gold: actor.gold,
    food: actor.food,
    troops: Object.values(state.cities).filter((city) => city.owner === state.playerFaction)
      .reduce((sum, city) => sum + city.troops, 0),
    objectiveCities: required.filter((id) => state.cities[id].owner === state.playerFaction).length,
  };
}

describe('automation campaign report', () => {
  it('records a rejected battle that the real combat engine predicts will fail', () => {
    const state = prepareDefendedBorder(4000, true);
    const original = structuredClone(state);
    const simulated = executeCommand(state, {
      type: 'START_ATTACK', fromId: 'shouchun', toId: 'lujiang', amount: 7000,
      commanderId: bestCommander(state), mode: 'auto',
    });
    expect(simulated.error).toBeUndefined();
    expect(simulated.state.cities.lujiang.owner).toBe('sun-wu');

    const plan = buildAutomationPlan(state, expansionOnly);
    expect(plan.commands.some((command) => command.type === 'START_ATTACK')).toBe(false);
    expect(plan.report.assessments).toContainEqual({
      turn: state.turn, sourceCityId: 'shouchun', targetCityId: 'lujiang',
      committedTroops: 7000, reason: 'defeat',
    });
    expect(state).toEqual(original);
  });

  it('distinguishes a winnable attack rejected for losses from a predicted defeat', () => {
    const state = prepareDefendedBorder(3500);
    const simulated = executeCommand(state, {
      type: 'START_ATTACK', fromId: 'shouchun', toId: 'lujiang', amount: 7000,
      commanderId: bestCommander(state), mode: 'auto',
    });
    expect(simulated.error).toBeUndefined();
    expect(simulated.state.cities.lujiang.owner).toBe(state.playerFaction);
    const actualLossPercent = (7000 - simulated.state.cities.lujiang.troops) / 7000 * 100;
    expect(actualLossPercent).toBeGreaterThan(25);
    expect(actualLossPercent).toBeLessThanOrEqual(50);

    const plan = buildAutomationPlan(state, { ...expansionOnly, expansionRisk: 'cautious' });
    const assessment = plan.report.assessments.find((item) => item.targetCityId === 'lujiang');
    expect(assessment).toMatchObject({
      turn: state.turn, sourceCityId: 'shouchun', targetCityId: 'lujiang',
      committedTroops: 7000, reason: 'losses', riskLimitPercent: 25,
    });
    expect(assessment!.expectedLossPercent).toBe(Math.ceil(actualLossPercent * 10) / 10);
    expect(plan.commands.some((command) => command.type === 'START_ATTACK')).toBe(false);
  });

  it('reports treaty protection and identifies protected objective cities', () => {
    const state = prepareSingleBorder();
    state.factions[state.playerFaction].treaties['sun-wu'] = ['alliance'];
    state.factions['sun-wu'].treaties[state.playerFaction] = ['alliance'];
    state.cities.jiangling.owner = 'sun-wu';
    const plan = buildAutomationPlan(state, expansionOnly);
    expect(plan.report.assessments).toContainEqual({
      turn: state.turn, sourceCityId: 'shouchun', targetCityId: 'lujiang',
      committedTroops: 0, reason: 'treaty',
    });
    expect(plan.report.notes.some((note) => note.includes('江陵') && note.includes('受盟约或停战保护'))).toBe(true);
    expect(plan.commands.some((command) => command.type === 'START_ATTACK')).toBe(false);
  });

  it('separates a selected assembly cap shortfall from an army that is still preparing', () => {
    const state = prepareSingleBorder();
    state.cities.lujiang.troops = 8000;
    state.cities.lujiang.fort = 2;
    const capped = buildAutomationPlan(state, { ...expansionOnly, troopCap: 14000 });
    const preparing = buildAutomationPlan(state, { ...expansionOnly, troopCap: 30000 });
    expect(capped.report.assessments[0]).toMatchObject({
      reason: 'troop-cap', sourceCityId: 'shouchun', targetCityId: 'lujiang', committedTroops: 7000,
    });
    expect(capped.report.assessments[0].requiredGarrison).toBeGreaterThan(14000);
    expect(capped.report.assessments[0].requiredGarrison).toBeLessThanOrEqual(30000);
    expect(preparing.report.assessments[0]).toMatchObject({
      reason: 'strength', requiredGarrison: capped.report.assessments[0].requiredGarrison,
    });
  });

  it('does not claim to reject attacks when domestic actions used every available order', () => {
    const state = prepareSingleBorder();
    state.factions[state.playerFaction].actionPoints = 2;
    const plan = buildAutomationPlan(state, { ...expansionOnly, governors: true, construction: true });
    expect(plan.commands.filter((command) => command.type === 'APPOINT_GOVERNOR')).toHaveLength(1);
    expect(plan.commands.filter((command) => command.type === 'DEVELOP_CITY')).toHaveLength(1);
    expect(plan.report.expansionChecks).toBe(0);
    expect(plan.report.assessments).toEqual([]);
    expect(plan.report.notes.some((note) => note.includes('尚未评估出征机会'))).toBe(true);
  });

  it('keeps only the latest assessment per route and marks the strategic turn that produced it', () => {
    const state = prepareSingleBorder();
    state.cities.lujiang.troops = 50000;
    const plan = buildAutomationPlan(state, { ...expansionOnly, turns: 4 });
    expect(plan.report.expansionChecks).toBe(4);
    expect(plan.report.assessments).toHaveLength(1);
    expect(plan.report.assessments[0]).toMatchObject({
      turn: state.turn + 3, sourceCityId: 'shouchun', targetCityId: 'lujiang', reason: 'troop-cap',
    });
    expect(plan.completedTurns).toBe(4);
  });

  it('preserves before and after snapshots that match the replayed campaign result', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 941);
    const original = structuredClone(state);
    const plan = buildAutomationPlan(state, { ...DEFAULT_AUTOMATION_OPTIONS, turns: 12 });
    const before = structuredClone(plan.report.before);
    expect(before).toEqual(campaignSnapshot(state));
    const result = await executeAutomationCommands(state, plan.commands, new AbortController().signal,
      (checkpoint) => expect(validateSave(checkpoint)).toBe(true), async () => undefined);
    expect(result.error).toBeUndefined();
    expect(result.state).toEqual(plan.finalState);
    expect(plan.report.after).toEqual(campaignSnapshot(result.state));
    expect(plan.report.before).toEqual(before);
    expect(plan.report.before).not.toBe(plan.report.after);
    expect(state).toEqual(original);
  });
});
