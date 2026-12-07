import { afterEach, describe, expect, it } from 'vitest';
import {
  isValidCustomGeneral, loadStoredCustomGenerals, saveStoredCustomGenerals,
  type CustomGeneralDefinition,
} from './custom-generals';
import { createGameState, executeCommand, getGeneral } from './engine';
import { exportSave, parseImportedSave, validateSave } from './storage';

const SAMPLE_HERO: CustomGeneralDefinition = {
  id: 'custom-1',
  name: '秦子昂',
  affinity: 'unaffiliated',
  born: 150,
  died: 300,
  archetype: 'warlord',
  stats: { warfare: 91, strategy: 89, governance: 85, charisma: 92 },
  traits: ['统御', '远见'],
  skill: '龙骧阵',
  skillDescription: '统率全军破阵冲锋。',
  biography: '玩家自建儒将。',
};

describe('SAN11 PUK custom general system', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('validates custom general schema and rejects historical name collisions', () => {
    expect(isValidCustomGeneral(SAMPLE_HERO)).toBe(true);
    expect(isValidCustomGeneral({ ...SAMPLE_HERO, name: '曹操' })).toBe(false);
    expect(isValidCustomGeneral({ ...SAMPLE_HERO, stats: { warfare: 105, strategy: 80, governance: 80, charisma: 80 } })).toBe(false);
    expect(isValidCustomGeneral({ ...SAMPLE_HERO, id: 'custom-99' })).toBe(false);

    saveStoredCustomGenerals([SAMPLE_HERO]);
    expect(loadStoredCustomGenerals()).toEqual([SAMPLE_HERO]);
  });

  it('supports starting with custom generals, mid-campaign deployment, spawn-custom-god cheat, and strict save roundtrip', () => {
    const startWithCustom = createGameState('three-kingdoms-214', 'shu-han', 2201, 'standard', {
      customGenerals: [SAMPLE_HERO],
    });
    expect(startWithCustom.customGenerals).toHaveLength(1);
    expect(startWithCustom.factions['shu-han'].roster).toContain('custom-1');
    expect(startWithCustom.generals['custom-1'].loyalty).toBe(100);
    expect(getGeneral('custom-1')?.name).toBe('秦子昂');
    expect(validateSave(startWithCustom)).toBe(true);
    expect(parseImportedSave(exportSave(startWithCustom))).toEqual(startWithCustom);

    const midCampaign = createGameState('three-kingdoms-214', 'cao-wei', 2202);
    const deployed = executeCommand(midCampaign, { type: 'DEPLOY_CUSTOM_GENERAL', general: SAMPLE_HERO });
    expect(deployed.error).toBeUndefined();
    expect(deployed.state.cheatUsed).toBeUndefined();
    expect(deployed.state.factions['cao-wei'].roster).toContain('custom-1');
    expect(validateSave(deployed.state)).toBe(true);

    const cheated = executeCommand(deployed.state, { type: 'CHEAT', effect: 'spawn-custom-god', name: '紫微神将' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.customGenerals).toHaveLength(2);
    expect(getGeneral('custom-2')?.stats.warfare).toBe(100);
    expect(validateSave(cheated.state)).toBe(true);
    expect(parseImportedSave(exportSave(cheated.state))).toEqual(cheated.state);
  });
});
