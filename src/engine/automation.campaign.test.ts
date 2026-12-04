import { describe, expect, it } from 'vitest';
import { CITIES, CITY_BY_ID, SCENARIOS, type FactionId } from '../data/content';
import { buildAutomationPlan, DEFAULT_AUTOMATION_OPTIONS } from './automation';
import { createGameState, getScenarioObjectiveProgress, simulateCommands } from './engine';
import { exportSave, parseImportedSave, validateSave } from './storage';
import type { GameDifficulty } from './types';

const playableStarts = SCENARIOS.flatMap((scenario) => scenario.activeFactions.map((factionId) => ({
  scenario,
  factionId: factionId as FactionId,
})));
const difficultyLevels: GameDifficulty[] = ['story', 'standard', 'veteran'];
const playableCampaigns = playableStarts.flatMap((opening) => difficultyLevels.map((difficulty) => ({
  ...opening,
  difficulty,
})));

function getFurthestUnownedCity(state: ReturnType<typeof createGameState>) {
  const distances = new Map<string, number>();
  const queue = CITIES.filter((city) => state.cities[city.id].owner === state.playerFaction).map((city) => city.id);
  for (const cityId of queue) distances.set(cityId, 0);

  for (let index = 0; index < queue.length; index += 1) {
    const cityId = queue[index];
    const nextDistance = distances.get(cityId)! + 1;
    for (const neighborId of CITY_BY_ID[cityId].neighbors) {
      if (distances.has(neighborId)) continue;
      distances.set(neighborId, nextDistance);
      queue.push(neighborId);
    }
  }

  return CITIES.filter((city) => state.cities[city.id].owner !== state.playerFaction)
    .reduce((furthest, city) => distances.get(city.id)! > distances.get(furthest.id)!
      ? city : furthest);
}

describe('96-season automated campaign integrity', () => {
  it.each(playableCampaigns)('$scenario.name · $factionId · $difficulty', ({ scenario, factionId, difficulty }) => {
    const initialState = createGameState(scenario, factionId, 941, difficulty);
    const originalState = structuredClone(initialState);
    const plan = buildAutomationPlan(initialState, { ...DEFAULT_AUTOMATION_OPTIONS, turns: 96 });
    const replay = simulateCommands(initialState, plan.commands);

    expect(initialState).toEqual(originalState);
    expect(replay.error).toBeUndefined();
    expect(replay.state).toEqual(plan.finalState);
    expect(plan.finalState.outcome).not.toBe('defeat');
    if (plan.finalState.outcome === 'victory') {
      expect(plan.completedTurns).toBeGreaterThanOrEqual(1);
      expect(plan.completedTurns).toBeLessThanOrEqual(96);
    } else {
      expect(plan.completedTurns).toBe(96);
    }
    expect(validateSave(plan.finalState)).toBe(true);
    expect(parseImportedSave(exportSave(plan.finalState))).toEqual(plan.finalState);

    if (plan.finalState.outcome === 'victory') {
      const ownedCityCount = Object.values(plan.finalState.cities)
        .filter((city) => city.owner === factionId).length;
      expect(ownedCityCount === Object.keys(plan.finalState.cities).length
        || getScenarioObjectiveProgress(plan.finalState).complete).toBe(true);
      expect(plan.finalState.phase).toBe('ended');
    } else {
      expect(plan.finalState.phase).toBe('planning');
      expect(plan.finalState.turn).toBe(initialState.turn + 96);
    }
  });

  it.each([137, 2459, 3907])('replays all 37 standard-difficulty openings with random seed %i', (seed) => {
    for (const { scenario, factionId } of playableStarts) {
      const context = `seed ${seed} · ${scenario.name} · ${factionId}`;
      const initialState = createGameState(scenario, factionId, seed, 'standard');
      const originalState = structuredClone(initialState);
      const plan = buildAutomationPlan(initialState, { ...DEFAULT_AUTOMATION_OPTIONS, turns: 96 });
      const replay = simulateCommands(initialState, plan.commands);

      expect(initialState, context).toEqual(originalState);
      expect(replay.error, context).toBeUndefined();
      expect(replay.state, context).toEqual(plan.finalState);
      expect(plan.finalState.outcome, context).not.toBe('defeat');
      if (plan.finalState.outcome === 'victory') {
        expect(plan.completedTurns, context).toBeGreaterThanOrEqual(1);
        expect(plan.completedTurns, context).toBeLessThanOrEqual(96);
      } else {
        expect(plan.completedTurns, context).toBe(96);
      }
      expect(validateSave(plan.finalState), context).toBe(true);
      expect(parseImportedSave(exportSave(plan.finalState)), context).toEqual(plan.finalState);
    }
  }, 15_000);

  it('replays remote-target plans across every playable opening', () => {
    for (const { scenario, factionId } of playableStarts) {
      const initialState = createGameState(scenario, factionId, 941);
      const originalState = structuredClone(initialState);
      const target = getFurthestUnownedCity(initialState);
      const plan = buildAutomationPlan(initialState, {
        ...DEFAULT_AUTOMATION_OPTIONS,
        expansionTargetCityId: target.id,
        turns: 12,
        breakTreatiesForObjectives: true,
      });
      const replay = simulateCommands(initialState, plan.commands);

      expect(initialState).toEqual(originalState);
      expect(replay.error, `${scenario.name} · ${factionId} · ${target.name}`).toBeUndefined();
      expect(replay.state).toEqual(plan.finalState);
      expect(plan.finalState.outcome).not.toBe('defeat');
      expect(plan.completedTurns).toBeLessThanOrEqual(12);
      expect(validateSave(plan.finalState)).toBe(true);
    }
  });
});
