import {
  AUTOMATION_PRESETS, AUTOMATION_TURN_CHOICES, AUTOMATION_TROOP_CAP_CHOICES,
  DEFAULT_AUTOMATION_OPTIONS,
  type AutomationOptions,
} from './automation';
import { CITY_BY_ID } from '../data/content';

export const AUTOMATION_PREFERENCES_KEY = 'qunxiong-zhi:automation';
export const AUTOMATION_LIBRARY_KEY = 'qunxiong-zhi:automation-library';
export const AUTOMATION_LIBRARY_LIMIT = 8;
export const AUTOMATION_SCHEME_NAME_LIMIT = 24;
const AUTOMATION_SCHEME_ID_LIMIT = 128;

export interface SavedAutomationScheme {
  id: string;
  name: string;
  options: AutomationOptions;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const ownValue = (value: Record<string, unknown>, key: string): unknown =>
  Object.prototype.hasOwnProperty.call(value, key) ? value[key] : undefined;

function numberChoice<T extends number>(value: unknown, choices: readonly T[], fallback: T): T {
  const numeric = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;
  return choices.includes(numeric as T) ? numeric as T : fallback;
}

function stringChoice<T extends string>(value: unknown, choices: readonly T[], fallback: T): T {
  return typeof value === 'string' && choices.includes(value as T) ? value as T : fallback;
}

export function normalizeAutomationOptions(value: unknown): AutomationOptions {
  const stored = isRecord(value) ? value : {};
  const preset = ownValue(stored, 'preset');
  const expansionTargetCityId = ownValue(stored, 'expansionTargetCityId');
  const flag = (key: keyof AutomationOptions) => {
    const candidate = ownValue(stored, key);
    return typeof candidate === 'boolean' ? candidate : DEFAULT_AUTOMATION_OPTIONS[key] as boolean;
  };
  return {
    preset: typeof preset === 'string' && Object.prototype.hasOwnProperty.call(AUTOMATION_PRESETS, preset)
      ? preset as AutomationOptions['preset'] : DEFAULT_AUTOMATION_OPTIONS.preset,
    expansionTargetCityId: typeof expansionTargetCityId === 'string'
      && Object.prototype.hasOwnProperty.call(CITY_BY_ID, expansionTargetCityId)
      ? expansionTargetCityId : null,
    turns: numberChoice(ownValue(stored, 'turns'), AUTOMATION_TURN_CHOICES, DEFAULT_AUTOMATION_OPTIONS.turns),
    foodReserve: numberChoice(ownValue(stored, 'foodReserve'), [300, 900, 1800] as const, DEFAULT_AUTOMATION_OPTIONS.foodReserve),
    troopCap: numberChoice(ownValue(stored, 'troopCap'), AUTOMATION_TROOP_CAP_CHOICES, DEFAULT_AUTOMATION_OPTIONS.troopCap),
    expansionRisk: stringChoice(ownValue(stored, 'expansionRisk'), ['cautious', 'balanced', 'bold'] as const, DEFAULT_AUTOMATION_OPTIONS.expansionRisk),
    historicalEventPolicy: stringChoice(ownValue(stored, 'historicalEventPolicy'), ['automatic', 'relief', 'mobilize', 'diplomacy', 'pause'] as const, DEFAULT_AUTOMATION_OPTIONS.historicalEventPolicy),
    governors: flag('governors'),
    patrolLowOrder: flag('patrolLowOrder'),
    research: flag('research'),
    recruitGenerals: flag('recruitGenerals'),
    construction: flag('construction'),
    recruitTroops: flag('recruitTroops'),
    reinforceFronts: flag('reinforceFronts'),
    diplomacy: flag('diplomacy'),
    useStratagems: flag('useStratagems'),
    developSpecialties: flag('developSpecialties'),
    breakTreatiesForObjectives: flag('breakTreatiesForObjectives'),
    expansion: flag('expansion'),
  };
}

export function readAutomationOptions(): AutomationOptions {
  try {
    return normalizeAutomationOptions(JSON.parse(localStorage.getItem(AUTOMATION_PREFERENCES_KEY) ?? 'null'));
  } catch {
    return normalizeAutomationOptions(null);
  }
}

export function writeAutomationOptions(options: AutomationOptions): boolean {
  try {
    localStorage.setItem(AUTOMATION_PREFERENCES_KEY, JSON.stringify(normalizeAutomationOptions(options)));
    return true;
  } catch {
    return false;
  }
}

export function normalizeAutomationSchemeName(value: string): string {
  const name = value.trim();
  if (name.length <= AUTOMATION_SCHEME_NAME_LIMIT) return name;

  const characters: string[] = [];
  for (const character of name) {
    characters.push(character);
    if (characters.length === AUTOMATION_SCHEME_NAME_LIMIT) break;
  }
  return characters.join('').trimEnd();
}

function normalizeLibrary(value: unknown): SavedAutomationScheme[] {
  if (!isRecord(value) || ownValue(value, 'version') !== 1 || !Array.isArray(value.schemes)) return [];
  const schemes: SavedAutomationScheme[] = [];
  const ids = new Set<string>();
  for (const candidate of value.schemes) {
    if (!isRecord(candidate) || typeof candidate.id !== 'string' || typeof candidate.name !== 'string'
      || !isRecord(candidate.options)) continue;
    const id = candidate.id.trim();
    if (!id || id.length > AUTOMATION_SCHEME_ID_LIMIT || ids.has(id)) continue;
    const name = normalizeAutomationSchemeName(candidate.name);
    if (!name) continue;
    ids.add(id);
    schemes.push({ id, name, options: normalizeAutomationOptions(candidate.options) });
    if (schemes.length === AUTOMATION_LIBRARY_LIMIT) break;
  }
  return schemes;
}

export function readAutomationLibrary(): SavedAutomationScheme[] {
  try {
    return normalizeLibrary(JSON.parse(localStorage.getItem(AUTOMATION_LIBRARY_KEY) ?? 'null'));
  } catch {
    return [];
  }
}

export function writeAutomationLibrary(schemes: SavedAutomationScheme[]): boolean {
  try {
    const normalized = normalizeLibrary({ version: 1, schemes });
    localStorage.setItem(AUTOMATION_LIBRARY_KEY, JSON.stringify({ version: 1, schemes: normalized }));
    return true;
  } catch {
    return false;
  }
}

export function serializeAutomationLibrary(schemes: SavedAutomationScheme[]): string {
  const normalized = normalizeLibrary({ version: 1, schemes });
  return JSON.stringify({ version: 1, schemes: normalized }, null, 2);
}

export function parseAutomationLibrary(serialized: string): { schemes: SavedAutomationScheme[]; skipped: number } {
  let value: unknown;
  try {
    value = JSON.parse(serialized);
  } catch {
    throw new Error('文件内容不是有效的 JSON。');
  }
  if (!isRecord(value) || ownValue(value, 'version') !== 1 || !Array.isArray(value.schemes)) {
    throw new Error('无法识别这个方略文件版本。');
  }

  const schemes = normalizeLibrary(value);
  if (schemes.length === 0) throw new Error('文件中没有可导入的有效方略。');
  return { schemes, skipped: value.schemes.length - schemes.length };
}

export function mergeAutomationLibraries(
  current: SavedAutomationScheme[],
  imported: SavedAutomationScheme[],
): { schemes: SavedAutomationScheme[]; added: number; updated: number; skipped: number } {
  const schemes = normalizeLibrary({ version: 1, schemes: current });
  const indicesById = new Map(schemes.map((scheme, index) => [scheme.id, index]));
  let added = 0;
  let updated = 0;
  let skipped = 0;

  for (const scheme of normalizeLibrary({ version: 1, schemes: imported })) {
    const existingIndex = indicesById.get(scheme.id);
    if (existingIndex !== undefined) {
      schemes[existingIndex] = scheme;
      updated += 1;
    } else if (schemes.length < AUTOMATION_LIBRARY_LIMIT) {
      indicesById.set(scheme.id, schemes.length);
      schemes.push(scheme);
      added += 1;
    } else {
      skipped += 1;
    }
  }

  return { schemes, added, updated, skipped };
}
