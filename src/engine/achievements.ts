import { CITIES, FACTIONS } from '../data/content';
import type { GameState } from './types';

export const ACHIEVEMENT_STORAGE_KEY = 'qunxiong-zhi:achievements';
export const MAX_HALL_OF_FAME_ENTRIES = 20;

export interface SoloAchievementDef {
  id: string;
  glyph: string;
  title: string;
  description: string;
}

export interface HallOfFameEntry {
  id: string;
  scenarioName: string;
  factionName: string;
  year: number;
  turn: number;
  orthodox: boolean;
  recordedAt: string;
}

export interface AchievementStore {
  unlocked: Record<string, string>;
  hallOfFame: HallOfFameEntry[];
}

export const SOLO_ACHIEVEMENTS: readonly SoloAchievementDef[] = [
  { id: 'first-blood', glyph: '战', title: '初试锋芒', description: '在战局中发起战事或攻拔城池。' },
  { id: 'unifier', glyph: '统', title: '山河一统', description: '达成任意历史剧本战役胜利。' },
  { id: 'orthodox-sage', glyph: '正', title: '正统青史', description: '全程零秘籍完成任意剧本胜利通关。' },
  { id: 'divine-sandbox', glyph: '策', title: '神策纵横', description: '于单机沙盘中开启「神策秘籍」推演奇观。' },
  { id: 'sworn-oath', glyph: '义', title: '桃园金兰', description: '麾下将领焚香缔结金兰之好。' },
  { id: 'treasure-lord', glyph: '宝', title: '传世藏珍', description: '国库或麾下武将佩带传世神兵名宝。' },
  { id: 'imperial-duke', glyph: '爵', title: '位极人臣', description: '晋封「国公」「诸侯王」或「九五至尊」。' },
  { id: 'silver-tongue', glyph: '盟', title: '纵横天下', description: '于外交场合遣使舌战建功或传檄合纵讨伐。' },
  { id: 'custom-founder', glyph: '英', title: '自创英豪', description: '收录或派遣玩家自建新武将登场。' },
  { id: 'grand-prefecture', glyph: '府', title: '百城督府', description: '将 3 级城池设施合建为唯一地区督府。' },
  { id: 'decree-sovereign', glyph: '诏', title: '奉天承运', description: '在朝堂颁布国家大诏策令。' },
  { id: 'challenge-conqueror', glyph: '擂', title: '破局战神', description: '在 QXC1 限时战帖规则下赢得胜利。' },
];

export function emptyAchievementStore(): AchievementStore {
  return { unlocked: {}, hallOfFame: [] };
}

export function loadAchievementStore(): AchievementStore {
  if (typeof localStorage === 'undefined') return emptyAchievementStore();
  try {
    const raw = localStorage.getItem(ACHIEVEMENT_STORAGE_KEY);
    if (!raw) return emptyAchievementStore();
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return emptyAchievementStore();
    const candidate = parsed as Partial<AchievementStore>;
    const validIds = new Set(SOLO_ACHIEVEMENTS.map((item) => item.id));
    const unlocked: Record<string, string> = {};
    if (candidate.unlocked && typeof candidate.unlocked === 'object' && !Array.isArray(candidate.unlocked)) {
      for (const [key, value] of Object.entries(candidate.unlocked)) {
        if (validIds.has(key) && typeof value === 'string') unlocked[key] = value;
      }
    }
    const hallOfFame: HallOfFameEntry[] = Array.isArray(candidate.hallOfFame)
      ? candidate.hallOfFame
        .filter((entry): entry is HallOfFameEntry => Boolean(entry)
          && typeof entry.id === 'string'
          && typeof entry.scenarioName === 'string'
          && typeof entry.factionName === 'string'
          && typeof entry.year === 'number'
          && typeof entry.turn === 'number'
          && typeof entry.orthodox === 'boolean'
          && typeof entry.recordedAt === 'string')
        .slice(0, MAX_HALL_OF_FAME_ENTRIES)
      : [];
    return { unlocked, hallOfFame };
  } catch {
    return emptyAchievementStore();
  }
}

export function saveAchievementStore(store: AchievementStore): AchievementStore {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(ACHIEVEMENT_STORAGE_KEY, JSON.stringify(store));
    } catch {
      // Ignore storage quota errors in restricted browsing contexts.
    }
  }
  return store;
}

export function evaluateAchievementsForState(state: Readonly<GameState>, customHeroCount = 0): string[] {
  const earned = new Set<string>();
  const player = state.factions[state.playerFaction];
  if (state.battle || state.log.some((entry) => entry.kind === 'battle' && (entry.text.includes('大捷') || entry.text.includes('发起进攻') || entry.text.includes('克复') || entry.text.includes('攻占')))) {
    earned.add('first-blood');
  }
  if (state.outcome === 'victory') {
    earned.add('unifier');
    earned.add('first-blood');
    if (!state.cheatUsed) earned.add('orthodox-sage');
    if (state.challengeGoal) earned.add('challenge-conqueror');
  }
  if (state.cheatUsed) earned.add('divine-sandbox');
  if (player.roster.some((id) => Boolean(state.generals[id]?.swornId))) earned.add('sworn-oath');
  if ((player.treasury?.length ?? 0) > 0 || player.roster.some((id) => Boolean(state.generals[id]?.treasureId))) {
    earned.add('treasure-lord');
  }
  if (player.imperialRank === 'duke' || player.imperialRank === 'prince' || player.imperialRank === 'emperor') {
    earned.add('imperial-duke');
  }
  if (state.log.some((entry) => entry.kind === 'diplomacy' && (entry.text.includes('舌战') || entry.text.includes('合纵讨伐')))) {
    earned.add('silver-tongue');
  }
  if ((state.customGenerals?.length ?? 0) > 0 || customHeroCount > 0) earned.add('custom-founder');
  if (CITIES.some((def) => {
    const city = state.cities[def.id];
    return city?.owner === state.playerFaction && Boolean(city.specialty);
  })) {
    earned.add('grand-prefecture');
  }
  if (state.lastDecreeTurn !== undefined || state.campaignEffects?.some((effect) => effect.sourceEventId?.startsWith('decree-'))) {
    earned.add('decree-sovereign');
  }
  return [...earned];
}

export function syncAchievementsFromState(
  current: AchievementStore,
  state: Readonly<GameState>,
  customHeroCount = 0,
): { store: AchievementStore; newlyUnlocked: SoloAchievementDef[]; changed: boolean } {
  const now = new Date().toISOString();
  const nextUnlocked = { ...current.unlocked };
  const newlyUnlocked: SoloAchievementDef[] = [];
  for (const id of evaluateAchievementsForState(state, customHeroCount)) {
    if (!nextUnlocked[id]) {
      nextUnlocked[id] = now;
      const def = SOLO_ACHIEVEMENTS.find((item) => item.id === id);
      if (def) newlyUnlocked.push(def);
    }
  }
  let hallOfFame = current.hallOfFame;
  let hallAdded = false;
  if (state.outcome === 'victory') {
    const entryId = `${state.scenarioId}-${state.playerFaction}-${state.turn}-${state.rngSeed}`;
    if (!hallOfFame.some((entry) => entry.id === entryId)) {
      const factionName = FACTIONS.find((f) => f.id === state.playerFaction)?.name ?? state.playerFaction;
      const entry: HallOfFameEntry = {
        id: entryId,
        scenarioName: state.scenarioName,
        factionName,
        year: state.year,
        turn: state.turn,
        orthodox: !state.cheatUsed,
        recordedAt: now,
      };
      hallOfFame = [entry, ...hallOfFame].slice(0, MAX_HALL_OF_FAME_ENTRIES);
      hallAdded = true;
    }
  }
  if (newlyUnlocked.length === 0 && !hallAdded) {
    return { store: current, newlyUnlocked: [], changed: false };
  }
  const store = saveAchievementStore({ unlocked: nextUnlocked, hallOfFame });
  return { store, newlyUnlocked, changed: true };
}

export function unlockAllAchievements(): AchievementStore {
  const current = loadAchievementStore();
  const now = new Date().toISOString();
  const nextUnlocked = { ...current.unlocked };
  for (const item of SOLO_ACHIEVEMENTS) {
    nextUnlocked[item.id] ??= now;
  }
  return saveAchievementStore({ ...current, unlocked: nextUnlocked });
}
