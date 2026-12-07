import { describe, expect, it } from 'vitest';
import { createGameState, executeCommand } from './engine';
import {
  BUILTIN_CHALLENGES, createBuiltinChallengeState, decodeChallengeCode, decodeVictorySeal,
  encodeChallengeCode, encodeVictorySeal,
} from './challenge-code';

describe('Web challenge codes (QXC1) and victory seals (QXM1)', () => {
  it('encodes and decodes QXC1 challenge contracts cleanly', () => {
    const base = createGameState('three-kingdoms-214', 'shu-han', 1309);
    const code = encodeChallengeCode(base, '益州十二季速胜', 12);
    expect(code.startsWith('QXC1:')).toBe(true);

    const parsed = decodeChallengeCode(code);
    expect(parsed.scenarioId).toBe('three-kingdoms-214');
    expect(parsed.challengeGoal).toEqual({ title: '益州十二季速胜', maxTurns: 12, startTurn: 1 });
    expect(() => decodeChallengeCode('QXZ1:wrongprefix')).toThrow('QXC1:');
  });

  it('provides curated built-in challenges that start with turn limits', () => {
    expect(BUILTIN_CHALLENGES.length).toBeGreaterThanOrEqual(3);
    const xiapi = createBuiltinChallengeState('xiapi-12');
    expect(xiapi.eternalRoster).toBe(true);
    expect(xiapi.challengeGoal?.maxTurns).toBe(12);
  });

  it('mints and verifies QXM1 victory seals while rejecting tampered seals', () => {
    const base = createGameState('three-kingdoms-214', 'cao-wei', 1310);
    const won = executeCommand(base, { type: 'CHEAT', effect: 'instant-victory' }).state;
    const sealCode = encodeVictorySeal(won);
    expect(sealCode.startsWith('QXM1:')).toBe(true);

    const decoded = decodeVictorySeal(sealCode);
    expect(decoded.outcome).toBe('victory');
    expect(decoded.sandbox).toBe(true);

    // Tampering with Base64URL payload invalidates checksum
    const body = sealCode.slice(5);
    const midpoint = Math.floor(body.length / 2);
    const flipped = body[midpoint] === 'A' ? 'B' : 'A';
    const tampered = `QXM1:${body.slice(0, midpoint)}${flipped}${body.slice(midpoint + 1)}`;
    expect(() => decodeVictorySeal(tampered)).toThrow();
  });
});
