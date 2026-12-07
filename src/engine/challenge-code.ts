import { CITIES, FACTIONS } from '../data/content';
import { createGameState } from './engine';
import { decodeBase64Url, encodeBase64Url } from './share-code';
import { MAX_IMPORT_FILE_SIZE, parseImportedSave } from './storage';
import { IMPERIAL_RANKS, type GameState } from './types';

export const CHALLENGE_SHARE_PREFIX = 'QXC1:';
export const VICTORY_SEAL_PREFIX = 'QXM1:';

export interface BuiltinChallengeDescriptor {
  id: string;
  title: string;
  subtitle: string;
  maxTurns: number;
}

export interface VictorySeal {
  version: 1;
  scenarioName: string;
  factionName: string;
  outcome: 'victory' | 'defeat';
  turnsUsed: number;
  year: number;
  citiesOwned: number;
  renown: number;
  imperialRank: string;
  treasuresCount: number;
  challengeTitle?: string;
  sandbox: boolean;
  sig: string;
}

export const BUILTIN_CHALLENGES: readonly BuiltinChallengeDescriptor[] = [
  { id: 'xiapi-12', title: '下邳孤城 · 十二季破局', subtitle: '讨董联盟剧本 · 蜀汉孤守下邳，限 12 季逐鹿中原', maxTurns: 12 },
  { id: 'red-cliffs-12', title: '江陵烽火 · 赤壁抗曹', subtitle: '赤壁风云剧本 · 蜀汉孤军守江陵，限 12 季夺取三镇', maxTurns: 12 },
  { id: 'dingjun-8', title: '定军奇袭 · 八季夺汉中', subtitle: '三分天下剧本 · 曹魏北疆重兵集结，限 8 季速定汉中荆襄', maxTurns: 8 },
];

function computeSealSignature(payload: Omit<VictorySeal, 'sig'>): string {
  const canonical = JSON.stringify([
    payload.version, payload.scenarioName, payload.factionName, payload.outcome,
    payload.turnsUsed, payload.year, payload.citiesOwned, payload.renown,
    payload.imperialRank, payload.treasuresCount, payload.challengeTitle ?? '', payload.sandbox,
  ]);
  let hash = 0x811c9dc5;
  for (let index = 0; index < canonical.length; index += 1) {
    hash ^= canonical.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36).padStart(7, '0');
}

export function createBuiltinChallengeState(challengeId: string): GameState {
  if (challengeId === 'xiapi-12') {
    const state = createGameState('dong-zhuo-190', 'shu-han', 1301, 'veteran', { eternalRoster: true });
    state.factions['shu-han'].gold = 2200;
    state.factions['shu-han'].food = 3200;
    state.cities.xuzhou.troops = 7200;
    state.challengeGoal = { title: BUILTIN_CHALLENGES[0].title, maxTurns: 12, startTurn: 1 };
    return state;
  }
  if (challengeId === 'red-cliffs-12') {
    const state = createGameState('red-cliffs-208', 'shu-han', 1302, 'veteran');
    state.factions['shu-han'].gold = 2400;
    state.factions['shu-han'].food = 3600;
    state.cities.jiangling.troops = 8400;
    state.challengeGoal = { title: BUILTIN_CHALLENGES[1].title, maxTurns: 12, startTurn: 1 };
    return state;
  }
  const state = createGameState('three-kingdoms-214', 'cao-wei', 1303, 'veteran');
  state.challengeGoal = { title: BUILTIN_CHALLENGES[2].title, maxTurns: 8, startTurn: 1 };
  return state;
}

export function encodeChallengeCode(state: GameState, title: string, maxTurns: number): string {
  const cleanTitle = title.trim().slice(0, 80) || `${state.scenarioName}限时战帖`;
  const boundedTurns = Math.max(1, Math.min(96, Math.round(maxTurns)));
  const stamped: GameState = {
    ...state,
    phase: state.phase === 'ended' ? 'planning' : state.phase,
    outcome: null,
    challengeGoal: { title: cleanTitle, maxTurns: boundedTurns, startTurn: state.turn },
  };
  return `${CHALLENGE_SHARE_PREFIX}${encodeBase64Url(JSON.stringify({ version: 1, state: stamped }))}`;
}

export function decodeChallengeCode(input: string): GameState {
  const trimmed = input.trim();
  if (!trimmed) throw new Error('请输入战帖分享码。');
  if (trimmed.length > MAX_IMPORT_FILE_SIZE * 1.5) throw new Error('战帖分享码过长，请检查内容完整性。');
  if (!trimmed.startsWith(CHALLENGE_SHARE_PREFIX)) {
    throw new Error('无法识别战帖分享码格式（应以 QXC1: 开头）。');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(decodeBase64Url(trimmed.slice(CHALLENGE_SHARE_PREFIX.length)));
  } catch {
    throw new Error('战帖分享码损坏，无法解码。');
  }
  if (!parsed || typeof parsed !== 'object' || (parsed as { version?: unknown }).version !== 1) {
    throw new Error('不支持的战帖分享码版本。');
  }
  const candidate = (parsed as { state?: unknown }).state;
  const validated = parseImportedSave(JSON.stringify(candidate));
  if (!validated.challengeGoal) {
    validated.challengeGoal = { title: `${validated.scenarioName}挑战`, maxTurns: 12, startTurn: validated.turn };
  }
  return validated;
}

export function encodeVictorySeal(state: GameState, citiesOwnedOverride?: number): string {
  const faction = state.factions[state.playerFaction];
  const factionName = FACTIONS.find((item) => item.id === state.playerFaction)?.name ?? state.playerFaction;
  const citiesOwned = citiesOwnedOverride
    ?? CITIES.filter((city) => state.cities[city.id]?.owner === state.playerFaction).length;
  const treasuresCount = (faction.treasury?.length ?? 0)
    + faction.roster.reduce((sum, id) => sum + (state.generals[id]?.treasureId ? 1 : 0), 0);
  const startTurn = state.challengeGoal?.startTurn ?? 1;
  const body: Omit<VictorySeal, 'sig'> = {
    version: 1,
    scenarioName: state.scenarioName,
    factionName,
    outcome: state.outcome === 'defeat' ? 'defeat' : 'victory',
    turnsUsed: Math.max(1, state.turn - startTurn + 1),
    year: state.year,
    citiesOwned,
    renown: faction.renown,
    imperialRank: IMPERIAL_RANKS[faction.imperialRank ?? 'prefect'].name,
    treasuresCount,
    ...(state.challengeGoal ? { challengeTitle: state.challengeGoal.title } : {}),
    sandbox: Boolean(state.cheatUsed),
  };
  const seal: VictorySeal = { ...body, sig: computeSealSignature(body) };
  return `${VICTORY_SEAL_PREFIX}${encodeBase64Url(JSON.stringify(seal))}`;
}

export function decodeVictorySeal(input: string): VictorySeal {
  const trimmed = input.trim();
  if (!trimmed) throw new Error('请输入捷报铭文。');
  if (!trimmed.startsWith(VICTORY_SEAL_PREFIX)) {
    throw new Error('无法识别捷报铭文格式（应以 QXM1: 开头）。');
  }
  let parsed: VictorySeal;
  try {
    parsed = JSON.parse(decodeBase64Url(trimmed.slice(VICTORY_SEAL_PREFIX.length))) as VictorySeal;
  } catch {
    throw new Error('捷报铭文损坏，无法解码。');
  }
  if (!parsed || typeof parsed !== 'object' || parsed.version !== 1 || typeof parsed.sig !== 'string') {
    throw new Error('无效的捷报铭文结构。');
  }
  const { sig, ...rest } = parsed;
  if (computeSealSignature(rest) !== sig) {
    throw new Error('捷报铭文校验码不符，疑遭篡改或残缺。');
  }
  return parsed;
}
