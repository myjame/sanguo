import type { FactionId } from '../data/content';
import { executeCommand } from './engine';
import type { GameState, UnitFormation } from './types';

export interface AttackPreviewInput {
  fromId: string;
  toId: string;
  amount: number;
  commanderId: string;
  lieutenantId?: string;
  formation?: UnitFormation;
}

export interface AttackPreview {
  attackerWon: boolean;
  committedTroops: number;
  attackerSurvivors: number;
  attackerLosses: number;
  /** Removed city garrison, including troops dispersed when the city falls. */
  defenderLosses: number;
  sourceGarrison: number;
  targetGarrison: number;
  targetOwner: FactionId | null;
  siegeBefore: number;
  siegeAfter: number;
  fortBefore: number;
  fortAfter: number;
  /** Newly captured officers on either side, identified by their general IDs. */
  capturedGenerals: string[];
  /** Officers on either side whose injury increased during the simulation. */
  injuredGenerals: string[];
}

export type AttackPreviewResult = { result: AttackPreview; error?: undefined } | { result?: undefined; error: string };

/** Uses the actual automatic battle rules on executeCommand's private state copy. */
export function previewAttack(state: GameState, input: AttackPreviewInput): AttackPreviewResult {
  const simulation = executeCommand(state, {
    type: 'START_ATTACK', fromId: input.fromId, toId: input.toId,
    amount: input.amount, commanderId: input.commanderId, mode: 'auto',
    ...(input.lieutenantId ? { lieutenantId: input.lieutenantId } : {}),
    ...(input.formation && input.formation !== 'standard' ? { formation: input.formation } : {}),
  });
  if (simulation.error) return { error: simulation.error };

  const source = state.cities[input.fromId];
  const target = state.cities[input.toId];
  const after = simulation.state;
  const sourceAfter = after.cities[input.fromId];
  const targetAfter = after.cities[input.toId];
  const attackerWon = targetAfter.owner === state.playerFaction;
  const attackerSurvivors = attackerWon ? targetAfter.troops : sourceAfter.troops - (source.troops - input.amount);
  return { result: {
    attackerWon,
    committedTroops: input.amount,
    attackerSurvivors,
    attackerLosses: input.amount - attackerSurvivors,
    defenderLosses: target.troops - (attackerWon ? 0 : targetAfter.troops),
    sourceGarrison: sourceAfter.troops,
    targetGarrison: targetAfter.troops,
    targetOwner: targetAfter.owner,
    siegeBefore: target.siege,
    siegeAfter: targetAfter.siege,
    fortBefore: target.fort,
    fortAfter: targetAfter.fort,
    capturedGenerals: Object.values(after.generals)
      .filter((general) => general.capturedBy !== null && general.capturedBy !== state.generals[general.id]?.capturedBy)
      .map((general) => general.id),
    injuredGenerals: Object.values(after.generals)
      .filter((general) => general.injury > (state.generals[general.id]?.injury ?? 0))
      .map((general) => general.id),
  } };
}
