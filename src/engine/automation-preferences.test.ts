import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_AUTOMATION_OPTIONS } from './automation';
import {
  AUTOMATION_LIBRARY_KEY, AUTOMATION_LIBRARY_LIMIT, AUTOMATION_PREFERENCES_KEY,
  mergeAutomationLibraries, normalizeAutomationOptions, parseAutomationLibrary, readAutomationLibrary,
  readAutomationOptions, serializeAutomationLibrary, writeAutomationLibrary, writeAutomationOptions,
  type SavedAutomationScheme,
} from './automation-preferences';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.removeItem(AUTOMATION_PREFERENCES_KEY);
  localStorage.removeItem(AUTOMATION_LIBRARY_KEY);
});

const makeScheme = (id = 'scheme-1', name = '边防备战'): SavedAutomationScheme => ({
  id, name, options: { ...DEFAULT_AUTOMATION_OPTIONS, preset: 'defense', turns: 96, troopCap: 60000 },
});

describe('automation preferences and named schemes', () => {
  it('loads old single-plan preferences and fills options added in later releases', () => {
    localStorage.setItem(AUTOMATION_PREFERENCES_KEY, JSON.stringify({
      preset: 'stewardship', turns: '24', foodReserve: '900', expansion: false,
    }));
    const options = readAutomationOptions();
    expect(options).toEqual({ ...DEFAULT_AUTOMATION_OPTIONS, preset: 'stewardship', turns: 24, foodReserve: 900, expansion: false });
    expect(options).not.toBe(DEFAULT_AUTOMATION_OPTIONS);
    options.governors = false;
    expect(DEFAULT_AUTOMATION_OPTIONS.governors).toBe(true);
  });

  it('keeps treaty breaking disabled for old preferences and accepts the explicit strategy choice', () => {
    expect(normalizeAutomationOptions({ preset: 'balanced', diplomacy: true }).breakTreatiesForObjectives).toBe(false);
    expect(normalizeAutomationOptions({ breakTreatiesForObjectives: true }).breakTreatiesForObjectives).toBe(true);
    expect(normalizeAutomationOptions({ preset: 'balanced' }).developSpecialties).toBe(false);
    expect(normalizeAutomationOptions({ developSpecialties: true }).developSpecialties).toBe(true);
  });

  it('defaults new and older schemes to cautious expansion while preserving an explicit risk choice', () => {
    expect(DEFAULT_AUTOMATION_OPTIONS.expansionRisk).toBe('cautious');
    expect(normalizeAutomationOptions({ preset: 'balanced', turns: 96 }).expansionRisk).toBe('cautious');
    expect(normalizeAutomationOptions({ expansionRisk: 'balanced' }).expansionRisk).toBe('balanced');
  });

  it('persists valid target cities and clears an unknown or inherited target', () => {
    const options = { ...DEFAULT_AUTOMATION_OPTIONS, expansionTargetCityId: 'beihai' };
    expect(normalizeAutomationOptions(options)).toEqual(options);
    expect(normalizeAutomationOptions({ expansionTargetCityId: 'missing-city' }).expansionTargetCityId).toBeNull();
    expect(normalizeAutomationOptions({ expansionTargetCityId: 'constructor' }).expansionTargetCityId).toBeNull();
    expect(writeAutomationOptions(options)).toBe(true);
    expect(readAutomationOptions()).toEqual(options);
    const scheme = { ...makeScheme(), options };
    expect(writeAutomationLibrary([scheme])).toBe(true);
    expect(readAutomationLibrary()).toEqual([scheme]);
  });

  it.each([null, [], 'balanced', 42, true])('uses defaults for a malformed options container: %j', (value) => {
    expect(normalizeAutomationOptions(value)).toEqual(DEFAULT_AUTOMATION_OPTIONS);
  });

  it('rejects inherited preset names, invalid choices and non-boolean policy values without retaining unknown data', () => {
    const value = {
      preset: 'constructor', turns: true, foodReserve: 450, troopCap: 99999,
      expansionRisk: 'reckless', historicalEventPolicy: 'unknown',
      governors: 'false', research: 0, recruitGenerals: null, construction: [],
      recruitTroops: {}, reinforceFronts: undefined, diplomacy: 'true', expansion: 1,
      unknownField: 'not retained',
    };
    expect(normalizeAutomationOptions(value)).toEqual(DEFAULT_AUTOMATION_OPTIONS);
    expect(normalizeAutomationOptions({ preset: '__proto__' }).preset).toBe('balanced');
    expect(normalizeAutomationOptions(Object.create({ preset: 'defense', turns: 96 }))).toEqual(DEFAULT_AUTOMATION_OPTIONS);
  });

  it('writes only normalized current option fields and reads them back', () => {
    const expected = makeScheme().options;
    expect(writeAutomationOptions({ ...expected, injected: 'drop' } as typeof expected)).toBe(true);
    const stored = JSON.parse(localStorage.getItem(AUTOMATION_PREFERENCES_KEY)!);
    expect(stored).toEqual(expected);
    expect(readAutomationOptions()).toEqual(expected);
  });

  it('saves and reloads a versioned library without changing caller data', () => {
    const schemes = [makeScheme()];
    const original = structuredClone(schemes);
    expect(writeAutomationLibrary(schemes)).toBe(true);
    expect(JSON.parse(localStorage.getItem(AUTOMATION_LIBRARY_KEY)!)).toEqual({ version: 1, schemes });
    expect(readAutomationLibrary()).toEqual(schemes);
    expect(schemes).toEqual(original);
    const loaded = readAutomationLibrary();
    loaded[0].options.turns = 1;
    expect(readAutomationLibrary()[0].options.turns).toBe(96);
  });

  it('exports a normalized versioned library and rejects invalid or unsupported files', () => {
    const schemes = [makeScheme()];
    const original = structuredClone(schemes);
    const serialized = serializeAutomationLibrary(schemes);
    expect(JSON.parse(serialized)).toEqual({ version: 1, schemes });
    expect(parseAutomationLibrary(serialized)).toEqual({ schemes, skipped: 0 });
    expect(schemes).toEqual(original);
    expect(() => parseAutomationLibrary('{broken')).toThrow('文件内容不是有效的 JSON');
    expect(() => parseAutomationLibrary(JSON.stringify({ version: 2, schemes }))).toThrow('无法识别这个方略文件版本');
    expect(() => parseAutomationLibrary(JSON.stringify({ version: 1, schemes: [] }))).toThrow('没有可导入的有效方略');
  });

  it('reports invalid and duplicate entries skipped while importing a library', () => {
    const first = makeScheme('first', '第一份');
    const imported = parseAutomationLibrary(JSON.stringify({ version: 1, schemes: [
      first,
      null,
      makeScheme('first', '重复标识'),
      makeScheme('blank-name', '   '),
    ] }));
    expect(imported).toEqual({ schemes: [first], skipped: 3 });
  });

  it('updates matching ids and adds schemes until the library limit without mutating inputs', () => {
    const current = Array.from({ length: 7 }, (_, index) => makeScheme(`scheme-${index}`, `现有 ${index}`));
    const updated = makeScheme('scheme-0', '已更新');
    const imported = [updated, makeScheme('new-1', '新方略一'), makeScheme('new-2', '超出名额')];
    const originalCurrent = structuredClone(current);
    const originalImported = structuredClone(imported);

    const merged = mergeAutomationLibraries(current, imported);

    expect(merged).toEqual({
      schemes: [updated, ...current.slice(1), imported[1]],
      added: 1,
      updated: 1,
      skipped: 1,
    });
    expect(current).toEqual(originalCurrent);
    expect(imported).toEqual(originalImported);
    expect(merged.schemes).toHaveLength(AUTOMATION_LIBRARY_LIMIT);
  });

  it('keeps at most eight valid unique ids while allowing duplicate display names', () => {
    const schemes: unknown[] = [
      null, [], { id: '', name: '空 ID', options: {} },
      { id: 'invalid-options', name: '坏设置', options: [] },
      { id: 'invalid-name', name: '   ', options: {} },
      makeScheme(' same-id ', ' 同名 '), makeScheme('same-id', '重复 ID'),
      makeScheme('different-id', '同名'),
      ...Array.from({ length: 10 }, (_, index) => makeScheme(`scheme-${index}`, `方案 ${index}`)),
    ];
    localStorage.setItem(AUTOMATION_LIBRARY_KEY, JSON.stringify({ version: 1, schemes }));
    const loaded = readAutomationLibrary();
    expect(loaded).toHaveLength(AUTOMATION_LIBRARY_LIMIT);
    expect(loaded[0]).toMatchObject({ id: 'same-id', name: '同名' });
    expect(loaded[1]).toMatchObject({ id: 'different-id', name: '同名' });
    expect(new Set(loaded.map((scheme) => scheme.id)).size).toBe(8);
    expect(loaded.at(-1)?.id).toBe('scheme-5');
  });

  it('trims names to twenty-four characters and normalizes each saved plan', () => {
    const name = `  ${'策'.repeat(23)}🏹超长  `;
    localStorage.setItem(AUTOMATION_LIBRARY_KEY, JSON.stringify({ version: 1, schemes: [{
      id: 'trimmed', name, options: { preset: 'defense', turns: '48', injected: 'drop' },
    }] }));
    const [loaded] = readAutomationLibrary();
    expect(loaded.name).toBe(`${'策'.repeat(23)}🏹`);
    expect(loaded.options).toEqual({ ...DEFAULT_AUTOMATION_OPTIONS, preset: 'defense', turns: 48 });
  });

  it('drops oversized ids on read and write without truncating them into valid ids', () => {
    const id = 'a'.repeat(128);
    const validSchemes = [makeScheme(id, '有效方案'), makeScheme('other')];
    const schemes = [makeScheme(`${id}a`, '过长标识'), makeScheme(` ${id} `, '有效方案'), validSchemes[1]];

    localStorage.setItem(AUTOMATION_LIBRARY_KEY, JSON.stringify({ version: 1, schemes }));
    expect(readAutomationLibrary()).toEqual(validSchemes);

    expect(writeAutomationLibrary(schemes)).toBe(true);
    expect(JSON.parse(localStorage.getItem(AUTOMATION_LIBRARY_KEY)!)).toEqual({ version: 1, schemes: validSchemes });
  });

  it.each([
    '{broken', 'null', '[]', '{}',
    JSON.stringify({ version: 2, schemes: [makeScheme()] }),
    JSON.stringify({ version: 1, schemes: {} }),
  ])('returns an empty library for corrupt or unsupported data: %s', (serialized) => {
    localStorage.setItem(AUTOMATION_LIBRARY_KEY, serialized);
    expect(readAutomationLibrary()).toEqual([]);
  });

  it('returns defaults or empty libraries when reads are unavailable and reports failed writes', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('Storage disabled.'); });
    expect(readAutomationOptions()).toEqual(DEFAULT_AUTOMATION_OPTIONS);
    expect(readAutomationLibrary()).toEqual([]);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Quota exceeded.'); });
    expect(writeAutomationOptions(DEFAULT_AUTOMATION_OPTIONS)).toBe(false);
    expect(writeAutomationLibrary([makeScheme()])).toBe(false);
  });

  it('sanitizes library writes to the same bounded format used by the reader', () => {
    const schemes = Array.from({ length: 12 }, (_, index) => makeScheme(`scheme-${index}`));
    expect(writeAutomationLibrary(schemes)).toBe(true);
    const envelope = JSON.parse(localStorage.getItem(AUTOMATION_LIBRARY_KEY)!);
    expect(envelope.version).toBe(1);
    expect(envelope.schemes).toHaveLength(8);
    expect(readAutomationLibrary()).toEqual(schemes.slice(0, 8));
  });

  it('defaults patrolLowOrder and useStratagems to false and preserves explicit choices', () => {
    expect(DEFAULT_AUTOMATION_OPTIONS.patrolLowOrder).toBe(false);
    expect(DEFAULT_AUTOMATION_OPTIONS.useStratagems).toBe(false);
    expect(normalizeAutomationOptions({ patrolLowOrder: true, useStratagems: true })).toMatchObject({
      patrolLowOrder: true,
      useStratagems: true,
    });
  });
});
