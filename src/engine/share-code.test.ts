import { describe, expect, it } from 'vitest';
import { DEFAULT_AUTOMATION_OPTIONS } from './automation';
import { createGameState } from './engine';
import {
  AUTOMATION_SHARE_PREFIX, decodeAutomationShareCode, decodeSaveShareCode,
  encodeAutomationShareCode, encodeSaveShareCode, SAVE_SHARE_PREFIX,
} from './share-code';

describe('web share-code exchange', () => {
  it('round-trips a full campaign state including UTF-8 fields and PUK traits through QXZ1 share codes', () => {
    const state = createGameState('three-kingdoms-214', 'shu-han', 2026);
    const officerId = state.factions['shu-han'].roster[0];
    state.cities.chengdu.specialty = 'mint';
    state.factions['shu-han'].unlockedTraits = ['飞将'];
    state.generals[officerId].customTrait = '飞将';
    state.generals[officerId].statBonuses = { warfare: 3 };

    const code = encodeSaveShareCode(state);
    expect(code.startsWith(SAVE_SHARE_PREFIX)).toBe(true);
    const decoded = decodeSaveShareCode(code);
    expect(decoded).toEqual(state);
  });

  it('rejects empty, malformed, and tampered save share codes', () => {
    expect(() => decodeSaveShareCode('   ')).toThrow('请输入战局交换码');
    expect(() => decodeSaveShareCode('INVALID:abc')).toThrow('QXZ1:');
    expect(() => decodeSaveShareCode(`${SAVE_SHARE_PREFIX}%%%`)).toThrow('无法解码');

    const badPayload = encodeSaveShareCode(createGameState('three-kingdoms-214', 'cao-wei', 1));
    const corrupted = `${badPayload.slice(0, 32)}ZZZZ${badPayload.slice(36)}`;
    expect(() => decodeSaveShareCode(corrupted)).toThrow();
  });

  it('round-trips automation doctrines through QXA1 share codes and rejects malformed inputs', () => {
    const options = {
      ...DEFAULT_AUTOMATION_OPTIONS,
      preset: 'unification' as const,
      turns: 48 as const,
      useStratagems: true,
      patrolLowOrder: true,
    };
    const code = encodeAutomationShareCode('火攻北伐流', options);
    expect(code.startsWith(AUTOMATION_SHARE_PREFIX)).toBe(true);
    const schemes = decodeAutomationShareCode(code);
    expect(schemes).toHaveLength(1);
    expect(schemes[0].name).toBe('火攻北伐流');
    expect(schemes[0].options).toEqual(options);

    expect(() => decodeAutomationShareCode('')).toThrow('请输入方略分享码');
    expect(() => decodeAutomationShareCode('QXZ1:abc')).toThrow('QXA1:');
  });
});
