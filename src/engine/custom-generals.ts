import { GENERAL_TRAIT_DESCRIPTIONS, GENERAL_BY_ID, HISTORICAL_GENERAL_NAMES, type Archetype, type GeneralDefinition } from '../data/content';

export const CUSTOM_GENERAL_STORAGE_KEY = 'qunxiong-zhi:custom-generals';
export const MAX_CUSTOM_GENERALS = 8;
export const CUSTOM_GENERAL_IDS = [
  'custom-1', 'custom-2', 'custom-3', 'custom-4', 'custom-5', 'custom-6', 'custom-7', 'custom-8',
] as const;

export type CustomGeneralId = (typeof CUSTOM_GENERAL_IDS)[number];

export interface CustomGeneralDefinition extends GeneralDefinition {
  biography?: string;
}

const VALID_ARCHETYPES: readonly Archetype[] = ['warlord', 'warrior', 'strategist', 'governor', 'cavalry', 'naval'];
const CUSTOM_GENERAL_KEYS = [
  'id', 'name', 'affinity', 'born', 'died', 'archetype', 'stats', 'traits', 'skill', 'skillDescription', 'biography',
] as const;
const STAT_KEYS = ['warfare', 'strategy', 'governance', 'charisma'] as const;

export const CUSTOM_HERO_TEMPLATES: ReadonlyArray<{
  label: string;
  archetype: Archetype;
  stats: CustomGeneralDefinition['stats'];
  traits: string[];
  skill: string;
  skillDescription: string;
  biography: string;
}> = [
  {
    label: '均衡儒将',
    archetype: 'warlord',
    stats: { warfare: 84, strategy: 86, governance: 82, charisma: 88 },
    traits: ['统御', '远见'],
    skill: '王道龙骧',
    skillDescription: '鼓舞全军重整战阵，大幅提升士气与攻势。',
    biography: '文武兼修、儒雅知兵，自草庐出仕以安天下为志。',
  },
  {
    label: '无双猛将',
    archetype: 'warrior',
    stats: { warfare: 95, strategy: 68, governance: 55, charisma: 79 },
    traits: ['骁勇', '善战'],
    skill: '破阵无双',
    skillDescription: '亲率锐士突入敌阵，重创敌军正面兵锋。',
    biography: '万夫不当之勇，阵前夺旗斩将如入无人之境。',
  },
  {
    label: '王佐奇谋',
    archetype: 'strategist',
    stats: { warfare: 64, strategy: 96, governance: 88, charisma: 85 },
    traits: ['奇谋', '审时'],
    skill: '八阵神机',
    skillDescription: '看破敌军破绽施以火石连环，瓦解敌军锐气。',
    biography: '算无遗策、深通经纬，谈笑间令强虏灰飞烟灭。',
  },
  {
    label: '百政良臣',
    archetype: 'governor',
    stats: { warfare: 62, strategy: 84, governance: 95, charisma: 90 },
    traits: ['勤政', '仁厚'],
    skill: '安民济世',
    skillDescription: '号令三军稳守壁垒，令将士效死不退。',
    biography: '治郡有方、爱民如子，转运粮饷百里不绝。',
  },
];

const SURNAMES = ['秦', '沈', '顾', '谢', '白', '林', '萧', '苏', '穆', '陆', '江', '霍'];
const GIVEN_NAMES = ['子昂', '玄策', '靖川', '云舒', '清晏', '伯安', '长风', '文渊', '明诚', '景行', '承志', '慕白'];

export function createRandomCustomHeroDraft(existing: readonly CustomGeneralDefinition[]): CustomGeneralDefinition {
  const usedIds = new Set(existing.map((item) => item.id));
  const usedNames = new Set(existing.map((item) => item.name));
  const id = CUSTOM_GENERAL_IDS.find((candidate) => !usedIds.has(candidate)) ?? CUSTOM_GENERAL_IDS[0];
  let name = '秦子昂';
  for (let i = 0; i < 40; i += 1) {
    const candidate = `${SURNAMES[Math.floor(Math.random() * SURNAMES.length)]}${GIVEN_NAMES[Math.floor(Math.random() * GIVEN_NAMES.length)]}`;
    if (!usedNames.has(candidate) && !HISTORICAL_GENERAL_NAMES.has(candidate)) {
      name = candidate;
      break;
    }
  }
  const template = CUSTOM_HERO_TEMPLATES[Math.floor(Math.random() * CUSTOM_HERO_TEMPLATES.length)];
  return {
    id,
    name,
    affinity: 'unaffiliated',
    born: 150,
    died: 300,
    archetype: template.archetype,
    stats: { ...template.stats },
    traits: [...template.traits],
    skill: template.skill,
    skillDescription: template.skillDescription,
    biography: template.biography,
  };
}

export function isValidCustomGeneral(value: unknown): value is CustomGeneralDefinition {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  if (!Object.keys(candidate).every((key) => (CUSTOM_GENERAL_KEYS as readonly string[]).includes(key))) return false;
  if (typeof candidate.id !== 'string' || !(CUSTOM_GENERAL_IDS as readonly string[]).includes(candidate.id)) return false;
  if (typeof candidate.name !== 'string') return false;
  const trimmedName = candidate.name.trim();
  if (!trimmedName || trimmedName !== candidate.name || trimmedName.length > 12 || HISTORICAL_GENERAL_NAMES.has(trimmedName)) {
    return false;
  }
  if (candidate.affinity !== 'unaffiliated' || candidate.born !== 150 || candidate.died !== 300) return false;
  if (typeof candidate.archetype !== 'string' || !(VALID_ARCHETYPES as readonly string[]).includes(candidate.archetype)) {
    return false;
  }
  if (typeof candidate.stats !== 'object' || candidate.stats === null || Array.isArray(candidate.stats)) return false;
  const stats = candidate.stats as Record<string, unknown>;
  if (!Object.keys(stats).every((key) => (STAT_KEYS as readonly string[]).includes(key))) return false;
  for (const key of STAT_KEYS) {
    const score = stats[key];
    if (typeof score !== 'number' || !Number.isInteger(score) || score < 30 || score > 100) return false;
  }
  if (!Array.isArray(candidate.traits) || candidate.traits.length > 3) return false;
  if (candidate.traits.some((trait) => typeof trait !== 'string' || !Object.hasOwn(GENERAL_TRAIT_DESCRIPTIONS, trait))) return false;
  if (new Set(candidate.traits).size !== candidate.traits.length) return false;
  if (typeof candidate.skill !== 'string' || !candidate.skill.trim() || candidate.skill.length > 12) return false;
  if (typeof candidate.skillDescription !== 'string' || !candidate.skillDescription.trim() || candidate.skillDescription.length > 80) {
    return false;
  }
  if (candidate.biography !== undefined && (typeof candidate.biography !== 'string' || candidate.biography.length > 160)) {
    return false;
  }
  return true;
}

export function registerRuntimeCustomGenerals(list: readonly CustomGeneralDefinition[] | undefined) {
  if (!list?.length) return;
  for (const item of list) {
    if (isValidCustomGeneral(item)) {
      GENERAL_BY_ID[item.id] = item;
    }
  }
}

export function loadStoredCustomGenerals(): CustomGeneralDefinition[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CUSTOM_GENERAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seenIds = new Set<string>();
    const seenNames = new Set<string>();
    const valid: CustomGeneralDefinition[] = [];
    for (const item of parsed) {
      if (!isValidCustomGeneral(item) || seenIds.has(item.id) || seenNames.has(item.name)) continue;
      seenIds.add(item.id);
      seenNames.add(item.name);
      valid.push(item);
      if (valid.length >= MAX_CUSTOM_GENERALS) break;
    }
    registerRuntimeCustomGenerals(valid);
    return valid;
  } catch {
    return [];
  }
}

export function saveStoredCustomGenerals(list: readonly CustomGeneralDefinition[]): CustomGeneralDefinition[] {
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const sanitized: CustomGeneralDefinition[] = [];
  for (const item of list) {
    if (!isValidCustomGeneral(item) || seenIds.has(item.id) || seenNames.has(item.name)) continue;
    seenIds.add(item.id);
    seenNames.add(item.name);
    sanitized.push(item);
    if (sanitized.length >= MAX_CUSTOM_GENERALS) break;
  }
  registerRuntimeCustomGenerals(sanitized);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(CUSTOM_GENERAL_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // Ignore storage quota errors in restricted browsing contexts.
    }
  }
  return sanitized;
}
