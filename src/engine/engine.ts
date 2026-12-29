import {
  CITIES, CITY_BY_ID, FACTIONS, FACTION_IDS, GENERALS, GENERAL_BY_ID, PUK_SECRET_TRAITS, SCENARIOS, TREASURES, TREASURE_BY_ID,
  getGeneralRoster, getGeneralTraitEffects, getScenarioLeader, isCanonicalGeneral, isGeneralAvailable,
  type FactionId,
  type FactionTemperament,
  type GeneralDefinition,
  type ScenarioDefinition,
  type Terrain,
} from '../data/content';
import {
  DEFAULT_HISTORICAL_EVENT_PROFILE, HISTORICAL_EVENT_PROFILES_BY_ID,
  HISTORICAL_EVENT_PROFILES_BY_TITLE,
} from '../data/historical-events';
import {
  ACTIONS_PER_TURN, BUILDING_COSTS, CHEAT_INCREMENT_LIMIT, CHEAT_STOCK_LIMIT, CITY_SPECIALTIES, COALITION_CRUSADE_COST, DEBATE_CARDS,
  DECREE_COOLDOWN_TURNS, DECREE_DEFS, DECREE_GOLD_COST, DIPLOMACY_EXCHANGE_COSTS, DUEL_STANCES, GENERAL_RECRUIT_COST, GENERAL_STAT_LABELS, GRANT_TRAIT_COST,
  IMPERIAL_RANKS, IMPERIAL_RANK_ORDER, MAX_CITY_RECRUITMENT_TROOPS, MUSTER_DEFENSE_BONUS, MUSTER_DURATION, MUSTER_GOLD_COST, PATROL_COST, RELIEF_COST, PERSUADE_PRISONER_COST,
  REWARD_GENERAL_COST, SEARCH_TREASURE_COST, STRATAGEM_COSTS, SWORN_OATH_COST, TRADE_AMOUNT_LIMIT,
  TRAIN_GENERAL_COST, TRAIN_TROOPS_COST, DRILL_COST, REST_COST, FORAGE_MIN_MORALE, FORAGE_MIN_TROOPS, FORAGE_MORALE_DROP, FORAGE_YIELD, FORT_CAP, REPAIR_COST, BORDER_MARKET_COST, SETTLE_COST, TRIBUTE_CHEAT_RENOWN, TRIBUTE_COST, MOUNT_CHEAT_TROOPS, MOUNT_COST, HARASS_COST, DREDGE_COST, LEVY_COST, DISBAND_COST, SURVEY_COST, GOVERN_COST, DAREDEVIL_CHEAT_TROOPS, DAREDEVIL_COST, MINT_COST, OXEN_COST, SALT_COST, FARM_COST, HERB_COST, BEACON_COST, GRAIN_SALE, ARCHERY_COST, COURTESY_COST, DEVELOP_CAP, DEVELOP_COST, TARIFF_COST, HUNT_COST, VOLUNTEER_COST, FISH_COST, BANQUET_COST, FEAST_COST, TRIAGE_COST, GRANARY_CAP, GRANARY_DEPOSIT, GRANARY_RESERVE, TROOP_RECRUIT_COST, CONSCRIPT_CHEAT_AMOUNT, CONSCRIPT_COST, UNIT_FORMATIONS, SCOUT_ATTACK_BONUS, SCOUT_DURATION, SCOUT_GOLD_COST, TAX_POLICIES,
  type BattleSide, type BattleState, type CampaignEffect, type CityBuilding, type CitySpecialty, type CityState,
  type CommandResult, type DebateCard, type DecreeKind, type DuelStance, type FactionState, type GameCommand, type GameDifficulty,
  type GameLogEntry, type GameState, type GeneralStatKey, type HistoricalEventChoice, type ImperialRank, type Order,
  type PendingHistoricalEvent, type StratagemKind, type TaxPolicy, type UnitFormation,
} from './types';
import {
  CUSTOM_GENERAL_IDS, isValidCustomGeneral, MAX_CUSTOM_GENERALS, registerRuntimeCustomGenerals,
  type CustomGeneralDefinition,
} from './custom-generals';

const MAX_LOG = 90;
const NEUTRAL_GARRISON = 260;
const MAX_SAFE_GAME_VALUE = Number.MAX_SAFE_INTEGER;
const MAX_DIPLOMATIC_RELATION = 100;
export const MAX_SIEGE_PRESSURE = 3;
// Match hold's incoming-damage reduction to its outgoing order-factor reduction.
const HOLD_DAMAGE_RECEIVED_MULTIPLIER = 0.86 / 1.16;
const clamp = (n: number, min = 0, max = 100) => Math.max(min, Math.min(max, n));
function safeIncrease(current: number, amount: number) {
  return current + Math.min(amount, MAX_SAFE_GAME_VALUE - current);
}
function safeTroopTotal(cities: CityState[]) {
  return cities.reduce((total, city) => safeIncrease(total, city.troops), 0);
}
const INJURY_BATTLE_PENALTY_PER_POINT = 0.003;
const SEASONAL_INJURY_RECOVERY = 8;
const AI_ATTACK_THRESHOLD_ADJUSTMENT: Record<FactionTemperament, number> = {
  ambitious: -0.14,
  cautious: 0.1,
  diplomatic: 0.18,
  unyielding: -0.05,
};
const clone = (state: GameState): GameState => structuredClone(state);
// General trait definitions are static, so share one immutable calculation per general.
const GENERAL_TRAIT_EFFECTS_BY_ID = new Map(
  GENERALS.map((general) => [general.id, Object.freeze(getGeneralTraitEffects(general.traits))] as const),
);
const EMPTY_GENERAL_TRAIT_EFFECTS = Object.freeze(getGeneralTraitEffects([]));
const PUK_TRAIT_BY_ID = new Map<string, (typeof PUK_SECRET_TRAITS)[number]>(PUK_SECRET_TRAITS.map((item) => [item.id, item]));
function getGeneralTraitEffectsById(generalId: string | undefined) {
  if (!generalId) return EMPTY_GENERAL_TRAIT_EFFECTS;
  const cached = GENERAL_TRAIT_EFFECTS_BY_ID.get(generalId);
  if (cached) return cached;
  const dynamic = GENERAL_BY_ID[generalId];
  return dynamic ? getGeneralTraitEffects(dynamic.traits) : EMPTY_GENERAL_TRAIT_EFFECTS;
}
function getTrainedGeneralStats(state: Readonly<GameState>, general: GeneralDefinition): GeneralDefinition['stats'] {
  const bonuses = state.generals[general.id]?.statBonuses;
  if (!bonuses) return general.stats;
  return {
    warfare: Math.min(100, general.stats.warfare + (bonuses.warfare ?? 0)),
    strategy: Math.min(100, general.stats.strategy + (bonuses.strategy ?? 0)),
    governance: Math.min(100, general.stats.governance + (bonuses.governance ?? 0)),
    charisma: Math.min(100, general.stats.charisma + (bonuses.charisma ?? 0)),
  };
}
export function getEffectiveGeneralStats(state: Readonly<GameState>, general: GeneralDefinition): GeneralDefinition['stats'] {
  const trained = getTrainedGeneralStats(state, general);
  const treasureId = state.generals[general.id]?.treasureId;
  const treasure = treasureId ? TREASURE_BY_ID[treasureId] : undefined;
  if (!treasure) return trained;
  return {
    warfare: Math.min(108, trained.warfare + (treasure.stats.warfare ?? 0)),
    strategy: Math.min(108, trained.strategy + (treasure.stats.strategy ?? 0)),
    governance: Math.min(108, trained.governance + (treasure.stats.governance ?? 0)),
    charisma: Math.min(108, trained.charisma + (treasure.stats.charisma ?? 0)),
  };
}
export function getFactionMaxActions(faction?: Readonly<FactionState>): number {
  return faction?.imperialRank ? IMPERIAL_RANKS[faction.imperialRank].maxActions : ACTIONS_PER_TURN;
}
export function getNextImperialRank(state: Readonly<GameState>, factionId = state.playerFaction, ownedCityCount?: number): ImperialRank | undefined {
  const faction = state.factions[factionId];
  if (!faction?.active) return undefined;
  const currentRank = faction.imperialRank ?? 'prefect';
  const currentIndex = IMPERIAL_RANK_ORDER.indexOf(currentRank);
  const owned = ownedCityCount ?? Object.values(state.cities).filter((city) => city.owner === factionId).length;
  let eligible: ImperialRank | undefined;
  for (let index = currentIndex + 1; index < IMPERIAL_RANK_ORDER.length; index += 1) {
    const candidate = IMPERIAL_RANK_ORDER[index];
    const req = IMPERIAL_RANKS[candidate];
    if (owned >= req.minCities && faction.renown >= req.minRenown) eligible = candidate;
  }
  return eligible;
}
function hasActiveSwornSibling(state: Readonly<GameState>, generalId: string | undefined): boolean {
  if (!generalId) return false;
  const officer = state.generals[generalId];
  if (!officer?.alive || officer.capturedBy || !officer.faction || !officer.swornId) return false;
  const partner = state.generals[officer.swornId];
  return Boolean(partner?.alive && !partner.capturedBy && partner.faction === officer.faction
    && state.factions[officer.faction]?.roster.includes(officer.swornId));
}
function getUnitCommandStats(state: Readonly<GameState>, side: BattleSide) {
  const commander = side.commanderId ? GENERAL_BY_ID[side.commanderId] : undefined;
  const commanderStats = commander ? getEffectiveGeneralStats(state, commander) : undefined;
  const lieutenant = side.lieutenantId ? GENERAL_BY_ID[side.lieutenantId] : undefined;
  const lieutenantStats = lieutenant ? getEffectiveGeneralStats(state, lieutenant) : undefined;
  if (!lieutenantStats) {
    return { warfare: commanderStats?.warfare ?? 42, strategy: commanderStats?.strategy ?? 35 };
  }
  const cmdWar = commanderStats?.warfare ?? 42;
  const cmdStr = commanderStats?.strategy ?? 35;
  return {
    warfare: Math.min(110, Math.max(cmdWar, Math.round(lieutenantStats.warfare * 0.92)) + 4),
    strategy: Math.min(110, Math.max(cmdStr, Math.round(lieutenantStats.strategy * 0.95))),
  };
}
function getUnitSwornMultiplier(state: Readonly<GameState>, side: BattleSide): number {
  if (side.commanderId && side.lieutenantId && state.generals[side.commanderId]?.swornId === side.lieutenantId) {
    const lieutenant = state.generals[side.lieutenantId];
    if (lieutenant?.alive && !lieutenant.capturedBy) return 1.12;
  }
  return hasActiveSwornSibling(state, side.commanderId) ? 1.08 : 1;
}
function getGeneralTreasure(state: Readonly<GameState>, generalId: string | undefined) {
  if (!generalId) return undefined;
  const officer = state.generals[generalId];
  if (!officer?.alive || officer.capturedBy || !officer.treasureId) return undefined;
  return TREASURE_BY_ID[officer.treasureId];
}
export function getEffectiveGeneralTraits(state: Readonly<GameState>, general: GeneralDefinition): string[] {
  const custom = state.generals[general.id]?.customTrait;
  if (!custom || general.traits.includes(custom)) return general.traits;
  return [...general.traits, custom];
}
function getOfficerTraitEffects(state: Readonly<GameState>, generalId: string | undefined) {
  if (!generalId) return EMPTY_GENERAL_TRAIT_EFFECTS;
  const custom = state.generals[generalId]?.customTrait;
  if (!custom) return getGeneralTraitEffectsById(generalId);
  const general = GENERAL_BY_ID[generalId];
  return general ? getGeneralTraitEffects(getEffectiveGeneralTraits(state, general)) : EMPTY_GENERAL_TRAIT_EFFECTS;
}
const FACTION_BY_ID = new Map(FACTIONS.map((faction) => [faction.id, faction]));
const SCENARIO_BY_ID = new Map(SCENARIOS.map((scenario) => [scenario.id, scenario]));
const cityCount = (state: GameState, faction: FactionId) => Object.values(state.cities).filter((city) => city.owner === faction).length;
const ownedCities = (state: GameState, faction: FactionId) => Object.values(state.cities).filter((city) => city.owner === faction);
const factionRoster = (state: GameState, faction: FactionId) => state.factions[faction]?.roster ?? [];
const hasPact = (state: GameState, a: FactionId, b: FactionId, type?: 'alliance' | 'ceasefire') => {
  const treaties = state.factions[a]?.treaties[b] ?? [];
  return type ? treaties.includes(type) : treaties.length > 0;
};
const factionName = (faction: FactionId) => FACTION_BY_ID.get(faction)?.name ?? faction;

export function getAvailableCommanders(state: GameState, faction = state.playerFaction) {
  return livingRoster(state, faction).map((id) => GENERAL_BY_ID[id]).filter(Boolean);
}

function getCommander(state: GameState, faction: FactionId): string {
  let bestId = '';
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const generalId of livingRoster(state, faction)) {
    const person = GENERAL_BY_ID[generalId];
    if (!person) continue;
    const { warfare, strategy, charisma } = getEffectiveGeneralStats(state, person);
    const injury = state.generals[person.id].injury;
    const score = warfare * 0.65 + strategy * 0.25 + charisma * 0.1 - injury * 0.32;
    if (score > bestScore) {
      bestId = person.id;
      bestScore = score;
    }
  }
  return bestId;
}
function generalLoyaltyFactor(state: GameState, generalId: string) {
  const loyalty = state.generals[generalId]?.loyalty ?? 68;
  return 0.85 + clamp(loyalty) * 0.0015;
}
function getEffectiveGovernance(
  state: GameState,
  general: GeneralDefinition,
  effects = getOfficerTraitEffects(state, general.id),
) {
  return getEffectiveGeneralStats(state, general).governance * generalLoyaltyFactor(state, general.id) * (1 + effects.governanceBonus);
}

function addLog(state: GameState, text: string, kind: GameLogEntry['kind'] = 'system') {
  const prefix = `${state.turn}-log-`;
  const previous = state.log[0]?.id;
  const sequence = previous?.startsWith(prefix) ? Number(previous.slice(prefix.length)) + 1 : 1;
  state.log.unshift({ id: `${prefix}${sequence}`, turn: state.turn, kind, text });
  if (state.log.length > MAX_LOG) state.log.length = MAX_LOG;
}
function nextRandom(state: GameState): number {
  state.rngSeed = (Math.imul(state.rngSeed, 1664525) + 1013904223) >>> 0;
  return state.rngSeed / 0x1_0000_0000;
}
function spendAction(state: GameState, faction: FactionId): boolean {
  const actor = state.factions[faction];
  if (!actor || actor.actionPoints <= 0) return false;
  actor.actionPoints -= 1;
  return true;
}
function canAfford(faction: FactionState, gold: number, food = 0) {
  return faction.gold >= gold && faction.food >= food;
}
function livingRoster(state: GameState, faction: FactionId) {
  return factionRoster(state, faction).filter((id) => {
    const officer = state.generals[id];
    return officer?.alive && officer.faction === faction && !officer.capturedBy;
  });
}
function clearGovernorship(state: GameState, generalId: string) {
  const officer = state.generals[generalId];
  if (!officer?.governorCityId) return;
  const city = state.cities[officer.governorCityId];
  if (city?.governorId === generalId) city.governorId = null;
  officer.governorCityId = null;
}
function createCityState(id: string, owner: FactionId | null, troops: number): CityState {
  const def = CITY_BY_ID[id];
  return {
    id, owner, troops, morale: owner ? 72 : 58, fort: def?.fortBase ?? 1,
    prosperity: def?.prosperity ?? 45, order: owner ? 72 : 55, development: 1, governorId: null,
    buildings: { farm: 0, market: 0, barracks: 0, wall: 0, academy: 0 }, siege: 0,
  };
}
function initialGeneralState(id: string) {
  return { id, faction: null, loyalty: 68, injury: 0, capturedBy: null, governorCityId: null, usedThisBattle: false, alive: true } as const;
}
function makeFactionState(id: FactionId, active: boolean, gold: number, food: number): FactionState {
  return {
    id, gold: active ? gold : 0, food: active ? food : 0, actionPoints: active ? ACTIONS_PER_TURN : 0,
    roster: [], relations: {}, treaties: {}, technology: { logistics: 0, warfare: 0, administration: 0 }, renown: 0, active,
  };
}

export function createGameState(
  scenarioOrId: ScenarioDefinition | string,
  playerFaction: FactionId,
  seed = Date.now(),
  difficulty: GameDifficulty = 'standard',
  options?: { eternalRoster?: boolean; customGenerals?: CustomGeneralDefinition[] },
): GameState {
  const scenario = typeof scenarioOrId === 'string' ? SCENARIO_BY_ID.get(scenarioOrId) : scenarioOrId;
  if (!scenario) throw new Error('找不到该战役剧本。');
  if (!scenario.activeFactions.includes(playerFaction)) throw new Error('所选势力不属于该剧本。');
  const eternalRoster = Boolean(options?.eternalRoster);
  const owners: Record<string, FactionId> = {};
  for (const [faction, ids] of Object.entries(scenario.holdings)) {
    for (const cityId of ids ?? []) {
      if (!CITY_BY_ID[cityId]) throw new Error(`剧本数据含未知城池：${cityId}`);
      if (owners[cityId]) throw new Error(`剧本中 ${cityId} 被重复分配。`);
      owners[cityId] = faction as FactionId;
    }
  }
  const ownedCounts = Object.fromEntries(scenario.activeFactions.map((id) => [id, (scenario.holdings[id] ?? []).length])) as Record<string, number>;
  const cities: Record<string, CityState> = {};
  for (const city of CITIES) {
    const owner = owners[city.id] ?? null;
    const count = owner ? Math.max(1, ownedCounts[owner] ?? 1) : 1;
    const garrison = owner ? Math.max(320, Math.round(scenario.startingTroops / count)) : NEUTRAL_GARRISON + Math.round(city.prosperity * 1.45);
    cities[city.id] = createCityState(city.id, owner, garrison);
  }
  const active = new Set(scenario.activeFactions);
  const factions = Object.fromEntries(FACTION_IDS.map((id) => [id, makeFactionState(id, active.has(id), scenario.startingGold, scenario.startingFood)])) as Record<FactionId, FactionState>;
  for (const faction of FACTION_IDS) {
    for (const other of FACTION_IDS) if (faction !== other) factions[faction].relations[other] = active.has(faction) && active.has(other) ? -8 : 0;
  }
  const generals = Object.fromEntries(GENERALS.map((general) => [general.id, {
    ...initialGeneralState(general.id),
    alive: eternalRoster ? true : general.died >= scenario.year,
  }])) as GameState['generals'];
  for (const faction of scenario.activeFactions) {
    let roster: GeneralDefinition[];
    if (eternalRoster) {
      const pool = GENERALS.filter((general) => general.affinity === faction && isCanonicalGeneral(general));
      const leader = getScenarioLeader(scenario, faction);
      roster = (leader && isCanonicalGeneral(leader) ? [leader, ...pool.filter((g) => g.id !== leader.id)] : pool).slice(0, 8);
    } else {
      roster = getGeneralRoster(faction, scenario.year, scenario).slice(0, 8);
    }
    for (const general of roster) {
      factions[faction].roster.push(general.id);
      generals[general.id].faction = faction;
    }
  }
  const customRoster: CustomGeneralDefinition[] = [];
  if (options?.customGenerals?.length) {
    const seenIds = new Set<string>();
    const seenNames = new Set<string>();
    for (const hero of options.customGenerals) {
      if (!isValidCustomGeneral(hero) || seenIds.has(hero.id) || seenNames.has(hero.name)) continue;
      seenIds.add(hero.id);
      seenNames.add(hero.name);
      customRoster.push(structuredClone(hero));
      if (customRoster.length >= MAX_CUSTOM_GENERALS) break;
    }
    registerRuntimeCustomGenerals(customRoster);
    for (const hero of customRoster) {
      generals[hero.id] = { ...initialGeneralState(hero.id), faction: playerFaction, loyalty: 100, alive: true };
      factions[playerFaction].roster.push(hero.id);
    }
  }
  const firstCity = CITIES.find((city) => cities[city.id].owner === playerFaction)?.id ?? CITIES[0].id;
  return {
    schemaVersion: 1, scenarioId: scenario.id, scenarioName: scenario.name, playerFaction, difficulty, turn: 1, year: scenario.year, season: 0,
    phase: 'planning', outcome: null, cities, factions, generals, battle: null, selectedCityId: firstCity,
    log: [{ id: 'opening', turn: 1, kind: 'event', text: `${scenario.era} · ${scenario.description}${eternalRoster ? '（跨时空英杰集结）' : ''}${customRoster.length ? ` · 携自建新将 ${customRoster.length} 位出仕` : ''}` }],
    eventIndex: 0, rngSeed: seed >>> 0, pendingEvent: null, campaignEffects: [],
    ...(eternalRoster ? { eternalRoster: true } : {}),
    ...(customRoster.length ? { customGenerals: customRoster } : {}),
  };
}

export const AUTOMATED_ALLIANCE_ACCEPTANCE_THRESHOLD = 60;

export function getDiplomacyAcceptanceChance(state: GameState, actorFaction: FactionId, target: FactionId, offer: 'alliance' | 'ceasefire', relation: number) {
  const actorLeader = livingRoster(state, actorFaction)
    .map((id) => {
      const def = GENERAL_BY_ID[id];
      return def ? getEffectiveGeneralStats(state, def).charisma : 50;
    })
    .sort((a, b) => b - a)[0] ?? 50;
  const strengthRatio = getFactionPower(state, actorFaction) / Math.max(1, getFactionPower(state, target));
  const strengthBonus = clamp((strengthRatio - 1) * 10, -10, 15);
  return clamp((offer === 'alliance' ? 25 : 58) + relation * 0.55 + actorLeader * 0.15 + strengthBonus, 8, 92);
}

export function getDiplomacyRelationCapReason(actor: FactionState, target: FactionState) {
  if ((actor.relations[target.id] ?? 0) >= MAX_DIPLOMATIC_RELATION
    && (target.relations[actor.id] ?? 0) >= MAX_DIPLOMATIC_RELATION) return '双方关系已达上限。';
  return undefined;
}

function resolveOffer(state: GameState, actorFaction: FactionId, target: FactionId, offer: 'improve' | 'alliance' | 'ceasefire' | 'break') {
  const actor = state.factions[actorFaction];
  const other = state.factions[target];
  if (!actor?.active || !other?.active || target === actorFaction) return '无法与该势力交涉。';
  if (cityCount(state, target) === 0) return '该势力已失去全部城池，无法交涉。';
  const actorName = actorFaction === state.playerFaction ? '我方' : factionName(actorFaction);
  const targetName = factionName(target);
  if (offer === 'improve') {
    const capReason = getDiplomacyRelationCapReason(actor, other);
    if (capReason) return capReason;
    const cost = 120;
    if (actor.gold < cost) return '金钱不足，无法派遣使者。';
    actor.gold -= cost;
    actor.relations[target] = clamp((actor.relations[target] ?? 0) + 20, -MAX_DIPLOMATIC_RELATION, MAX_DIPLOMATIC_RELATION);
    other.relations[actorFaction] = clamp((other.relations[actorFaction] ?? 0) + 14, -MAX_DIPLOMATIC_RELATION, MAX_DIPLOMATIC_RELATION);
    addLog(state, `使者往来后，${actorName}与${targetName}的关系有所改善。`, 'diplomacy');
    return undefined;
  }
  if (offer === 'break') {
    if (!hasPact(state, actorFaction, target)) return '双方尚无可解除的约定。';
    actor.treaties[target] = [];
    other.treaties[actorFaction] = [];
    actor.relations[target] = clamp((actor.relations[target] ?? 0) - 35, -100, 100);
    other.relations[actorFaction] = clamp((other.relations[actorFaction] ?? 0) - 35, -100, 100);
    addLog(state, `${actorName}撕毁与${targetName}的约定。`, 'diplomacy');
    return undefined;
  }
  if (actor.treaties[target]?.includes(offer)) return '该约定已经生效。';
  const isAlliance = offer === 'alliance';
  const relation = other.relations[actorFaction] ?? -20;
  const cost = isAlliance ? 260 : 150;
  if (actor.gold < cost) return '金钱不足，无法完成外交提案。';
  if (isAlliance && relation < 5) return '双方关系尚浅，需先派使者改善关系。';
  if (!isAlliance && relation < -35) return '敌意太深，对方拒绝停战提议。';
  actor.gold -= cost;
  const chance = getDiplomacyAcceptanceChance(state, actorFaction, target, offer, relation);
  if (nextRandom(state) * 100 < chance) {
    const treaty: 'alliance' | 'ceasefire' = isAlliance ? 'alliance' : 'ceasefire';
    actor.treaties[target] = [...new Set([...(actor.treaties[target] ?? []), treaty])];
    other.treaties[actorFaction] = [...new Set([...(other.treaties[actorFaction] ?? []), treaty])];
    actor.relations[target] = clamp((actor.relations[target] ?? 0) + 18, -100, 100);
    other.relations[actorFaction] = clamp(relation + 14, -100, 100);
    addLog(state, `${targetName}接受了${actorName}的${isAlliance ? '结盟' : '停战'}提议。`, 'diplomacy');
  } else {
    actor.relations[target] = clamp((actor.relations[target] ?? 0) - 5, -100, 100);
    addLog(state, `${targetName}婉拒了${actorName}的外交提议。`, 'diplomacy');
  }
  return undefined;
}

export function getDefenderFormation(state: Readonly<GameState>, targetCityId: string, commanderId: string): UnitFormation {
  const terrain = CITY_BY_ID[targetCityId]?.terrain ?? 'plain';
  const city = state.cities[targetCityId];
  const general = commanderId ? GENERAL_BY_ID[commanderId] : undefined;
  if (terrain === 'river' || terrain === 'coast' || general?.archetype === 'naval') return 'crossbow';
  if (general?.archetype === 'cavalry' && terrain === 'plain') return 'cavalry';
  if ((city?.fort ?? 0) >= 3 || terrain === 'mountain' || terrain === 'pass') return 'halberd';
  if (general?.archetype === 'warrior') return 'spear';
  return 'standard';
}

export function getFormationOutfittingCost(state: Readonly<GameState>, cityId: string, formation: UnitFormation = 'standard'): number {
  if (formation === 'standard') return 0;
  if (state.cities[cityId]?.specialty === 'armory') return 0;
  const baseGold = UNIT_FORMATIONS[formation]?.baseGold ?? 0;
  const barracks = state.cities[cityId]?.buildings.barracks ?? 0;
  const discount = Math.max(0.7, 1 - barracks * 0.1);
  return Math.round(baseGold * discount);
}

const FORMATION_COUNTERS: Partial<Record<UnitFormation, UnitFormation>> = {
  spear: 'cavalry',
  cavalry: 'halberd',
  halberd: 'spear',
};

export function getFormationModifiers(
  formation: UnitFormation | undefined,
  opponentFormation: UnitFormation | undefined,
  terrain: Terrain,
  isSiege: boolean,
): { power: number; damageTaken: number; counterRelation: 'advantage' | 'disadvantage' | 'neutral' } {
  if (!formation) return { power: 1, damageTaken: 1, counterRelation: 'neutral' };
  let power = 1;
  let damageTaken = 1;
  let counterRelation: 'advantage' | 'disadvantage' | 'neutral' = 'neutral';
  if (opponentFormation && FORMATION_COUNTERS[formation] === opponentFormation) {
    power += 0.18;
    counterRelation = 'advantage';
  } else if (opponentFormation && FORMATION_COUNTERS[opponentFormation] === formation) {
    power -= 0.08;
    counterRelation = 'disadvantage';
  }
  if (formation === 'spear' && terrain === 'plain') power += 0.06;
  else if (formation === 'halberd') {
    damageTaken = 0.9;
    if (terrain === 'mountain' || terrain === 'pass') power += 0.08;
  } else if (formation === 'cavalry') {
    if (terrain === 'plain') power += 0.12;
    else if (terrain === 'mountain' || terrain === 'river') power -= 0.1;
  } else if (formation === 'crossbow') {
    power += 0.12;
    if (terrain === 'river' || terrain === 'coast') power += 0.12;
  } else if (formation === 'siege') {
    power += isSiege ? 0.22 : -0.12;
  }
  return { power: Math.max(0.5, power), damageTaken, counterRelation };
}

export function getBattlefieldTacticInfo(terrain: Terrain) {
  if (terrain === 'river' || terrain === 'coast') {
    return { name: '水计决堤', description: '借江河水势决堤漫灌，重创敌军并挫伤士气。' };
  }
  if (terrain === 'mountain' || terrain === 'pass') {
    return { name: '落石火攻', description: '凭高险扼道滚木礌石兼以火矢焚营。' };
  }
  return { name: '业火奇袭', description: '趁风纵火焚袭敌寨，动摇阵脚与军心。' };
}

function prepareBattle(
  state: Readonly<GameState>,
  sourceId: string,
  targetId: string,
  amount: number,
  commanderId: string,
  attackerFaction: FactionId,
  formation?: UnitFormation,
  lieutenantId?: string,
): BattleState | string {
  if (typeof sourceId !== 'string' || typeof targetId !== 'string') return '找不到出征城池。';
  if (formation !== undefined && (typeof formation !== 'string' || !Object.hasOwn(UNIT_FORMATIONS, formation))) return '请选择有效的出征兵科。';
  const source = state.cities[sourceId];
  const target = state.cities[targetId];
  const sourceDef = CITY_BY_ID[sourceId];
  if (!source || !target || !sourceDef) return '找不到出征城池。';
  if (source.owner !== attackerFaction) return '只能从己方城池出征。';
  if (!sourceDef.neighbors.includes(targetId)) return '目标城池并不相邻。';
  if (target.owner === attackerFaction) return '目标已在我方控制之下。';
  if (target.owner && hasPact(state, attackerFaction, target.owner)) return '双方仍有生效中的盟约或停战约定，不能直接进攻。';
  const eligible = livingRoster(state, attackerFaction);
  if (commanderId ? !eligible.includes(commanderId) : eligible.length > 0) return '所选主将当前不可出征。';
  const cleanLieutenant = lieutenantId && lieutenantId.length > 0 ? lieutenantId : undefined;
  if (cleanLieutenant !== undefined && (typeof cleanLieutenant !== 'string' || cleanLieutenant === commanderId || !eligible.includes(cleanLieutenant))) {
    return '所选副将当前不可随军出征。';
  }
  if (!Number.isInteger(amount) || amount < 300 || amount > source.troops - 200) return '出征至少需要 300 名士兵，并须为城池留下至少 200 守军。';
  if (formation && formation !== 'standard') {
    const outfittingCost = getFormationOutfittingCost(state, sourceId, formation);
    if (state.factions[attackerFaction].gold < outfittingCost) {
      return `金钱不足，整备${UNIT_FORMATIONS[formation].name}需 ${outfittingCost} 金。`;
    }
  }
  const eligibleGovernor = target.owner && target.governorId && livingRoster(state, target.owner).includes(target.governorId);
  const defenderCommander = eligibleGovernor ? target.governorId! : target.owner ? getCommander(state, target.owner) : '';
  const specialized = Boolean(formation && formation !== 'standard');
  const attackerSide: BattleSide & { faction: FactionId } = {
    faction: attackerFaction, troops: amount, morale: source.morale, commanderId, order: 'charge', skillCooldown: 0, skillBoost: 0, rallyCooldown: 0,
    ...(cleanLieutenant ? { lieutenantId: cleanLieutenant } : {}),
    ...(specialized ? { formation } : {}),
  };
  const defenderSide: BattleSide = {
    faction: target.owner, troops: target.troops, morale: target.morale, commanderId: defenderCommander, order: target.owner ? 'hold' : 'charge', skillCooldown: 0, skillBoost: 0, rallyCooldown: 0,
    ...(specialized ? { formation: getDefenderFormation(state, targetId, defenderCommander) } : {}),
  };
  return {
    id: `${state.turn}-${sourceId}-${targetId}-${state.rngSeed}`,
    sourceCityId: sourceId, targetCityId: targetId,
    attacker: attackerSide,
    defender: defenderSide,
    originalAttacker: amount, originalDefender: target.troops, elapsedTicks: 0, isSiege: target.fort >= 2, paused: true, speed: 1, outcome: null, logs: [],
  };
}
function beginBattle(state: GameState, battle: BattleState) {
  const { attacker, defender, sourceCityId, targetCityId } = battle;
  if (attacker.commanderId) state.generals[attacker.commanderId].usedThisBattle = true;
  if (attacker.lieutenantId && state.generals[attacker.lieutenantId]) state.generals[attacker.lieutenantId].usedThisBattle = true;
  if (defender.commanderId) state.generals[defender.commanderId].usedThisBattle = true;
  if (defender.lieutenantId && state.generals[defender.lieutenantId]) state.generals[defender.lieutenantId].usedThisBattle = true;
  if (attacker.formation && attacker.formation !== 'standard') {
    const outfittingCost = getFormationOutfittingCost(state, sourceCityId, attacker.formation);
    state.factions[attacker.faction].gold = Math.max(0, state.factions[attacker.faction].gold - outfittingCost);
  }
  state.cities[sourceCityId].troops -= battle.originalAttacker;
  if (defender.faction) {
    const actor = state.factions[attacker.faction];
    const target = state.factions[defender.faction];
    actor.relations[defender.faction] = clamp((actor.relations[defender.faction] ?? 0) - 22, -100, 100);
    target.relations[attacker.faction] = clamp((target.relations[attacker.faction] ?? 0) - 22, -100, 100);
  }
  state.battle = battle;
  state.phase = 'battle';
  const formationNote = attacker.formation && attacker.formation !== 'standard' ? `（整备${UNIT_FORMATIONS[attacker.formation].name}）` : '';
  addLog(state, `${factionName(attacker.faction)}自${CITY_BY_ID[sourceCityId].name}${formationNote}向${CITY_BY_ID[targetCityId].name}发起${defender.faction ? '进攻' : '讨伐中立军'}。`, 'battle');
}
function orderFactor(order: Order, terrain: string, isDefender: boolean, isSiege: boolean) {
  const base: Record<Order, number> = { charge: 1.16, hold: 0.86, flank: 1.05, rally: 0.78 };
  let result = base[order];
  if (order === 'hold' && isDefender) result += 0.24;
  if (order === 'flank' && terrain === 'plain') result += 0.16;
  if (order === 'flank' && terrain === 'mountain') result -= 0.12;
  if (order === 'charge' && isSiege && isDefender) result += 0.05;
  return result;
}
function triggerRally(side: BattleSide, nextOrder: Order, logs?: string[]) {
  if ((side.rallyCooldown ?? 0) > 0 || side.morale >= 88) return false;
  side.morale = clamp(side.morale + 14);
  side.rallyCooldown = 45;
  side.order = nextOrder;
  if (logs && side.commanderId) {
    const name = GENERAL_BY_ID[side.commanderId]?.name ?? '将领';
    logs.unshift(`${name}整顿军心，士气恢复 14。`);
    logs.length = Math.min(logs.length, 8);
  }
  return true;
}
export function getSiegeDefenseMultiplier(fort: number) {
  return 1.16 + fort * 0.025;
}
export function getSiegePressureMultiplier(pressure: number) {
  return 1 + clamp(pressure, 0, MAX_SIEGE_PRESSURE) * 0.08;
}
export function getActiveScout(state: Readonly<GameState>, factionId: FactionId | null, cityId: string) {
  if (!factionId || !state.scouts?.length) return undefined;
  return state.scouts.find((scout) => scout.cityId === cityId && scout.factionId === factionId && scout.untilTurn >= state.turn);
}
export function getScoutDepartureCity(state: Readonly<GameState>, targetId: string, factionId = state.playerFaction) {
  const definition = CITY_BY_ID[targetId];
  if (!definition) return undefined;
  let chosen: string | undefined;
  let troops = -1;
  for (const neighborId of definition.neighbors) {
    const city = state.cities[neighborId];
    if (!city || city.owner !== factionId || city.troops <= troops) continue;
    troops = city.troops;
    chosen = neighborId;
  }
  return chosen;
}
function scoutAttackFactor(state: Readonly<GameState>, factionId: FactionId | null, cityId: string) {
  return getActiveScout(state, factionId, cityId) ? 1 + SCOUT_ATTACK_BONUS : 1;
}
export function getActiveMuster(state: Readonly<GameState>, factionId: FactionId | null, cityId: string) {
  if (!factionId || !state.musters?.length) return undefined;
  return state.musters.find((muster) => muster.cityId === cityId && muster.factionId === factionId && muster.untilTurn >= state.turn);
}
function musterDefenseFactor(state: Readonly<GameState>, isDefender: boolean, factionId: FactionId | null, cityId: string) {
  if (!isDefender) return 1;
  return getActiveMuster(state, factionId, cityId) ? 1 + MUSTER_DEFENSE_BONUS : 1;
}
function sidePower(state: Readonly<GameState>, battle: BattleState, side: BattleSide, isDefender: boolean) {
  const general = GENERAL_BY_ID[side.commanderId];
  const factionTech = side.faction ? state.factions[side.faction]?.technology.warfare ?? 0 : 0;
  const { warfare, strategy } = getUnitCommandStats(state, side);
  const targetTerrain = CITY_BY_ID[battle.targetCityId]?.terrain ?? 'plain';
  const opponent = isDefender ? battle.attacker : battle.defender;
  const formationPower = getFormationModifiers(side.formation, opponent.formation, targetTerrain, battle.isSiege).power;
  const terrainBoost = isDefender && battle.isSiege
    ? getSiegeDefenseMultiplier(state.cities[battle.targetCityId].fort)
    : targetTerrain === 'mountain' || targetTerrain === 'pass' ? 0.93 : 1;
  const citadelDefense = isDefender && state.cities[battle.targetCityId].specialty === 'citadel' ? 1.22 : 1;
  const effects = getOfficerTraitEffects(state, general?.id);
  const traitPower = 1 + effects.battlePowerBonus + (side.order === 'flank' ? effects.flankPowerBonus : 0);
  const swornBonus = getUnitSwornMultiplier(state, side);
  const treasure = getGeneralTreasure(state, general?.id);
  const treasureBattleBonus = (treasure?.id === 'fangtian' && side.order === 'charge' ? 1.1 : 1)
    * (treasure?.id === 'zhangba' && side.formation === 'spear' ? 1.08 : 1);
  const loyalty = general ? generalLoyaltyFactor(state, general.id) : 1;
  const injury = general ? clamp(state.generals[general.id]?.injury ?? 0) : 0;
  const injuryFactor = 1 - injury * INJURY_BATTLE_PENALTY_PER_POINT;
  const siegePressureBonus = !isDefender && battle.isSiege
    ? getSiegePressureMultiplier(state.cities[battle.targetCityId].siege)
    : 1;
  const campaignDefenseBonus = isDefender && side.faction
    ? Math.min(0.5, (state.campaignEffects ?? []).reduce((sum, effect) =>
      effect.kind === 'defense-power' && effect.factionId === side.faction && effect.cityIds.includes(battle.targetCityId)
        ? sum + effect.amount
        : sum, 0))
    : 0;
  const power = Math.max(0.2, (0.44 + warfare / 150 + strategy / 500 + factionTech * 0.055) * (side.morale / 100) * orderFactor(side.order, targetTerrain, isDefender, battle.isSiege) * terrainBoost * citadelDefense * formationPower * (1 + side.skillBoost) * traitPower * swornBonus * treasureBattleBonus * loyalty * injuryFactor * siegePressureBonus * (1 + campaignDefenseBonus));
  const scoutFactor = isDefender ? 1 : scoutAttackFactor(state, side.faction, battle.targetCityId);
  const defenseFactor = musterDefenseFactor(state, isDefender, side.faction, battle.targetCityId);
  return scoutFactor === 1 && defenseFactor === 1 ? power : Math.max(0.2, power * scoutFactor * defenseFactor);
}
type BattlePowerCalculator = (side: BattleSide) => number;
function createBattlePowerCalculator(state: Readonly<GameState>, battle: BattleState, side: BattleSide, isDefender: boolean): BattlePowerCalculator {
  const general = GENERAL_BY_ID[side.commanderId];
  const factionTech = side.faction ? state.factions[side.faction]?.technology.warfare ?? 0 : 0;
  const terrain = CITY_BY_ID[battle.targetCityId]?.terrain ?? 'plain';
  const opponent = isDefender ? battle.attacker : battle.defender;
  const formationPower = getFormationModifiers(side.formation, opponent.formation, terrain, battle.isSiege).power;
  const terrainBoost = isDefender && battle.isSiege
    ? getSiegeDefenseMultiplier(state.cities[battle.targetCityId].fort)
    : terrain === 'mountain' || terrain === 'pass' ? 0.93 : 1;
  const citadelDefense = isDefender && state.cities[battle.targetCityId].specialty === 'citadel' ? 1.22 : 1;
  const effects = getOfficerTraitEffects(state, general?.id);
  const swornBonus = getUnitSwornMultiplier(state, side);
  const treasure = getGeneralTreasure(state, general?.id);
  const zhangbaBonus = treasure?.id === 'zhangba' && side.formation === 'spear' ? 1.08 : 1;
  const fangtianChargeBonus = treasure?.id === 'fangtian' ? 1.1 : 1;
  const stats = getUnitCommandStats(state, side);
  const loyalty = general ? generalLoyaltyFactor(state, general.id) : 1;
  const injury = general ? clamp(state.generals[general.id]?.injury ?? 0) : 0;
  const siegePressureBonus = !isDefender && battle.isSiege
    ? getSiegePressureMultiplier(state.cities[battle.targetCityId].siege)
    : 1;
  const campaignDefenseBonus = isDefender && side.faction
    ? Math.min(0.5, (state.campaignEffects ?? []).reduce((sum, effect) =>
      effect.kind === 'defense-power' && effect.factionId === side.faction && effect.cityIds.includes(battle.targetCityId)
        ? sum + effect.amount
        : sum, 0))
    : 0;
  const basePower = (0.44 + stats.warfare / 150 + stats.strategy / 500 + factionTech * 0.055)
    * terrainBoost
    * citadelDefense
    * formationPower
    * swornBonus
    * zhangbaBonus
    * loyalty
    * (1 - injury * INJURY_BATTLE_PENALTY_PER_POINT)
    * siegePressureBonus
    * (1 + campaignDefenseBonus);
  const orderPower: Record<Order, number> = {
    charge: basePower * (1 + effects.battlePowerBonus) * fangtianChargeBonus * orderFactor('charge', terrain, isDefender, battle.isSiege),
    hold: basePower * (1 + effects.battlePowerBonus) * orderFactor('hold', terrain, isDefender, battle.isSiege),
    flank: basePower * (1 + effects.battlePowerBonus + effects.flankPowerBonus) * orderFactor('flank', terrain, isDefender, battle.isSiege),
    rally: basePower * (1 + effects.battlePowerBonus) * orderFactor('rally', terrain, isDefender, battle.isSiege),
  };
  const scoutFactor = isDefender ? 1 : scoutAttackFactor(state, side.faction, battle.targetCityId);
  if (scoutFactor !== 1) {
    orderPower.charge *= scoutFactor;
    orderPower.hold *= scoutFactor;
    orderPower.flank *= scoutFactor;
    orderPower.rally *= scoutFactor;
  }
  const defenseFactor = musterDefenseFactor(state, isDefender, side.faction, battle.targetCityId);
  if (defenseFactor !== 1) {
    orderPower.charge *= defenseFactor;
    orderPower.hold *= defenseFactor;
    orderPower.flank *= defenseFactor;
    orderPower.rally *= defenseFactor;
  }
  return (currentSide) => Math.max(0.2, orderPower[currentSide.order] * (currentSide.morale / 100) * (1 + currentSide.skillBoost));
}
function casualties(
  power: number,
  strikingTroops: number,
  receivingTroops: number,
  isSiege: boolean,
  isCityDefender: boolean,
  receivingOrder: Order,
  receivingDamageMultiplier = 1,
) {
  if (strikingTroops <= 0 || receivingTroops <= 0) return 0;
  const siegeHold = isCityDefender && isSiege ? 0.82 : 1;
  const orderProtection = !isCityDefender && receivingOrder === 'hold' ? HOLD_DAMAGE_RECEIVED_MULTIPLIER : 1;
  // Ordinary damage scales with the force delivering it. Bound the actual loss
  // before calculating morale, including the last few soldiers in either army.
  return Math.min(receivingTroops, strikingTroops, 800, Math.max(1,
    Math.round(strikingTroops * 0.015 * power * siegeHold * orderProtection * receivingDamageMultiplier)));
}
function injureRoutedCommander(state: GameState, side: BattleSide) {
  const officer = state.generals[side.commanderId];
  if (!officer) return;
  const penalty = officer.treasureId === 'chitu' ? 11 : 22;
  officer.injury = clamp(officer.injury + penalty, 0, 100);
}
function getOccupyingTroops(battle: BattleState, outcome: BattleState['outcome']): number | null {
  return outcome === 'attacker' && battle.attacker.troops > 0 ? Math.round(battle.attacker.troops) : null;
}
function finishBattle(state: GameState, outcome: 'attacker' | 'defender', retreated = false) {
  const battle = state.battle;
  if (!battle) return;
  const source = state.cities[battle.sourceCityId];
  const target = state.cities[battle.targetCityId];
  const occupyingTroops = retreated ? null : getOccupyingTroops(battle, outcome);
  const attackerFaction = battle.attacker.faction;
  const defenderFaction = battle.defender.faction;
  if (battle.attacker.commanderId) state.generals[battle.attacker.commanderId].usedThisBattle = false;
  if (battle.attacker.lieutenantId && state.generals[battle.attacker.lieutenantId]) state.generals[battle.attacker.lieutenantId].usedThisBattle = false;
  if (battle.defender.commanderId && state.generals[battle.defender.commanderId]) state.generals[battle.defender.commanderId].usedThisBattle = false;
  if (battle.defender.lieutenantId && state.generals[battle.defender.lieutenantId]) state.generals[battle.defender.lieutenantId].usedThisBattle = false;
  if (occupyingTroops !== null) {
    const previousOwner = target.owner;
    if (target.governorId) clearGovernorship(state, target.governorId);
    if (battle.defender.commanderId) clearGovernorship(state, battle.defender.commanderId);
    target.owner = attackerFaction;
    target.troops = occupyingTroops;
    target.morale = clamp(Math.round(battle.attacker.morale), 25, 95);
    target.order = clamp(target.order - 12, 20, 100);
    target.fort = Math.max(0, target.fort - (battle.isSiege ? 1 : 0));
    target.siege = 0;
    if (battle.attacker.commanderId) clearGovernorship(state, battle.attacker.commanderId);
    state.factions[attackerFaction].renown = safeIncrease(state.factions[attackerFaction].renown, 28);
    addLog(state, `${CITY_BY_ID[battle.targetCityId].name}易手，${factionName(attackerFaction)}以 ${occupyingTroops.toLocaleString()} 人占领城池。`, 'battle');
    if (battle.defender.troops <= 0 || battle.defender.morale <= 12) injureRoutedCommander(state, battle.defender);
    if (previousOwner && cityCount(state, previousOwner) === 0) {
      state.factions[previousOwner].active = false;
      addLog(state, `${factionName(previousOwner)}已失去全部城池，退出群雄之争。`, 'event');
    }
    if (defenderFaction && battle.defender.commanderId
      && state.generals[battle.defender.commanderId]?.treasureId !== 'chitu'
      && state.generals[battle.defender.commanderId]?.treasureId !== 'dilu'
      && nextRandom(state) < 0.12) {
      const prisoner = state.generals[battle.defender.commanderId];
      if (prisoner && prisoner.alive) {
        clearGovernorship(state, prisoner.id);
        prisoner.capturedBy = attackerFaction;
        addLog(state, `${GENERAL_BY_ID[prisoner.id]?.name ?? '敌将'}被俘，可在武将名册中招降或释放。`, 'battle');
      }
    }
  } else {
    target.troops = Math.max(0, Math.round(battle.defender.troops));
    target.morale = clamp(Math.round(battle.defender.morale), 10, 100);
    const survivingTroops = Math.max(0, Math.round(battle.attacker.troops));
    const returnedTroops = Math.min(survivingTroops, MAX_SAFE_GAME_VALUE - source.troops);
    source.troops = safeIncrease(source.troops, survivingTroops);
    source.morale = clamp(Math.min(source.morale, battle.attacker.morale));
    if (battle.attacker.troops <= 0 || battle.attacker.morale <= 12) {
      if (battle.attacker.commanderId && state.generals[battle.attacker.commanderId]) {
        injureRoutedCommander(state, battle.attacker);
        const officer = state.generals[battle.attacker.commanderId];
        if (defenderFaction && officer.treasureId !== 'chitu' && officer.treasureId !== 'dilu' && nextRandom(state) < 0.08) {
          clearGovernorship(state, officer.id);
          officer.capturedBy = defenderFaction;
        }
      }
    }
    const retreatReport = retreated
      ? `${factionName(attackerFaction)}自${CITY_BY_ID[battle.targetCityId].name}有序撤退，幸存部队返回${CITY_BY_ID[battle.sourceCityId].name}。`
      : `${CITY_BY_ID[battle.targetCityId].name}守军击退${factionName(attackerFaction)}的进攻，幸存部队返回出发城。`;
    const capacityReport = returnedTroops < survivingTroops
      ? `受驻军数值上限影响，仅有 ${returnedTroops.toLocaleString()} 人归营。`
      : '';
    addLog(state, `${retreatReport}${capacityReport}`, 'battle');
    if (!retreated && battle.isSiege) {
      const siegeArmor = battle.attacker.formation === 'siege';
      const nextSiege = Math.max(0, Math.floor(target.siege) + (siegeArmor ? 2 : 1));
      if (target.siege >= MAX_SIEGE_PRESSURE || (siegeArmor && nextSiege > MAX_SIEGE_PRESSURE)) {
        target.siege = 0;
        target.fort = Math.max(0, target.fort - 1);
        addLog(state, `${CITY_BY_ID[battle.targetCityId].name}围城压力达到极限，城防被攻破一级。`, 'battle');
      } else {
        target.siege = Math.min(MAX_SIEGE_PRESSURE, nextSiege) as CityState['siege'];
        addLog(state, `${CITY_BY_ID[battle.targetCityId].name}围城压力升至 ${target.siege}/${MAX_SIEGE_PRESSURE}。`, 'battle');
      }
    }
  }
  state.battle = null;
  state.phase = 'planning';
  checkOutcome(state);
}
function checkBattleRout(battle: BattleState): boolean {
  if (battle.attacker.troops <= 0 || battle.attacker.morale <= 13) battle.outcome = 'defender';
  else if (battle.defender.troops <= 0 || battle.defender.morale <= 13) battle.outcome = 'attacker';
  return battle.outcome !== null;
}
function resolveBattleTick(state: Readonly<GameState>, battle: BattleState, automaticPower?: {
  attacker: BattlePowerCalculator;
  defender: BattlePowerCalculator;
}) {
  // An empty or already routed army cannot launch skills or inflict casualties.
  if (battle.outcome || checkBattleRout(battle)) return;
  if (battle.elapsedTicks % 15 === 0) {
    if (automaticPower) {
      const attackerOrder = battle.elapsedTicks % 30 === 0 ? 'flank' : 'charge';
      const attackerRallied = battle.attacker.morale < 35
        && triggerRally(battle.attacker, attackerOrder, battle.logs);
      if (!attackerRallied) battle.attacker.order = attackerOrder;
    }
    const defenderOrder: Order = battle.isSiege ? 'hold' : 'charge';
    const defenderRallied = battle.defender.morale < 38
      && triggerRally(battle.defender, defenderOrder, battle.logs);
    if (!defenderRallied) battle.defender.order = defenderOrder;
    if (automaticPower) {
      activateSkill(state, battle, battle.attacker, battle.defender);
      if (checkBattleRout(battle)) return;
    }
    activateSkill(state, battle, battle.defender, battle.attacker);
    if (checkBattleRout(battle)) return;
  }
  const attackPower = automaticPower?.attacker(battle.attacker) ?? sidePower(state, battle, battle.attacker, false);
  const defendPower = automaticPower?.defender(battle.defender) ?? sidePower(state, battle, battle.defender, true);
  const targetTerrain = CITY_BY_ID[battle.targetCityId]?.terrain ?? 'plain';
  const attackerDamageTaken = getFormationModifiers(battle.attacker.formation, battle.defender.formation, targetTerrain, battle.isSiege).damageTaken;
  const defenderDamageTaken = getFormationModifiers(battle.defender.formation, battle.attacker.formation, targetTerrain, battle.isSiege).damageTaken;
  const attackerLoss = casualties(
    defendPower, battle.defender.troops, battle.attacker.troops, battle.isSiege, false, battle.attacker.order, attackerDamageTaken,
  );
  const defenderLoss = casualties(
    attackPower, battle.attacker.troops, battle.defender.troops, battle.isSiege, true, battle.defender.order, defenderDamageTaken,
  );
  const attackerMoraleResistance = getOfficerTraitEffects(state, battle.attacker.commanderId).moraleLossReduction;
  const defenderMoraleResistance = getOfficerTraitEffects(state, battle.defender.commanderId).moraleLossReduction;
  const attackerMoraleLoss = (0.28 + (attackerLoss / Math.max(1, battle.attacker.troops)) * 11) * (1 - attackerMoraleResistance);
  const defenderMoraleLoss = (0.28 + (defenderLoss / Math.max(1, battle.defender.troops)) * 11) * (1 - defenderMoraleResistance);
  battle.attacker.troops = Math.max(0, battle.attacker.troops - attackerLoss);
  battle.defender.troops = Math.max(0, battle.defender.troops - defenderLoss);
  battle.attacker.morale = clamp(battle.attacker.morale - attackerMoraleLoss);
  battle.defender.morale = clamp(battle.defender.morale - defenderMoraleLoss);
  battle.attacker.rallyCooldown = Math.max(0, (battle.attacker.rallyCooldown ?? 0) - 1);
  battle.defender.rallyCooldown = Math.max(0, (battle.defender.rallyCooldown ?? 0) - 1);
  battle.attacker.skillCooldown = Math.max(0, battle.attacker.skillCooldown - 1);
  battle.defender.skillCooldown = Math.max(0, battle.defender.skillCooldown - 1);
  battle.attacker.skillBoost = Math.max(0, battle.attacker.skillBoost - 0.035);
  battle.defender.skillBoost = Math.max(0, battle.defender.skillBoost - 0.035);
  battle.elapsedTicks += 1;
  if (battle.elapsedTicks % 18 === 0) {
    battle.logs.unshift(`第 ${Math.ceil(battle.elapsedTicks / 18)} 阵交锋：我军 ${Math.round(battle.attacker.troops).toLocaleString()}，敌军 ${Math.round(battle.defender.troops).toLocaleString()}。`);
    battle.logs.length = Math.min(battle.logs.length, 8);
  }
  if (checkBattleRout(battle)) return;
  if (battle.elapsedTicks >= 180) {
    const attackerScore = battle.attacker.troops * (0.5 + battle.attacker.morale / 200);
    const defenderScore = battle.defender.troops * (0.5 + battle.defender.morale / 200);
    battle.outcome = attackerScore > defenderScore ? 'attacker' : 'defender';
  }
}
function activateSkill(state: Readonly<GameState>, battle: BattleState, side: BattleSide, opponent: BattleSide) {
  const general = GENERAL_BY_ID[side.commanderId];
  if (!general || state.generals[general.id]?.capturedBy || side.skillCooldown > 0) return;
  const terrain = CITY_BY_ID[battle.targetCityId]?.terrain;
  if (general.archetype === 'warlord') {
    side.morale = clamp(side.morale + 14);
    side.skillBoost = 0.36;
  } else if (general.archetype === 'warrior') {
    opponent.troops = Math.max(0, opponent.troops - Math.round(getEffectiveGeneralStats(state, general).warfare * 0.48));
    opponent.morale = clamp(opponent.morale - 8);
    side.skillBoost = 0.42;
  } else if (general.archetype === 'strategist') {
    opponent.morale = clamp(opponent.morale - 15);
    side.skillBoost = 0.3;
  } else if (general.archetype === 'governor') {
    side.morale = clamp(side.morale + 19);
    side.skillBoost = 0.28;
  } else if (general.archetype === 'cavalry') {
    side.skillBoost = terrain === 'plain' ? 0.8 : 0.4;
  } else {
    side.skillBoost = terrain === 'river' || terrain === 'coast' ? 0.72 : 0.35;
  }
  const sunziBonus = getGeneralTreasure(state, general.id)?.id === 'sunzi' ? 6 : 0;
  side.skillCooldown = Math.max(1, 38 - getOfficerTraitEffects(state, general.id).skillCooldownReduction - sunziBonus);
  battle.logs.unshift(`${general.name}发动「${general.skill}」，士气与攻势为之一振。`);
  battle.logs.length = Math.min(battle.logs.length, 8);
}
function resolveAutomaticCombat(state: Readonly<GameState>, battle: BattleState): BattleState['outcome'] {
  battle.paused = false;
  if (battle.outcome) return null;
  const powerCalculators = {
    attacker: createBattlePowerCalculator(state, battle, battle.attacker, false),
    defender: createBattlePowerCalculator(state, battle, battle.defender, true),
  };
  for (let index = 0; index < 181 && !battle.outcome; index += 1) {
    resolveBattleTick(state, battle, powerCalculators);
  }
  return battle.outcome;
}
function runAutoBattle(state: GameState, battle: BattleState) {
  const outcome = resolveAutomaticCombat(state, battle);
  if (outcome) finishBattle(state, outcome);
}

export function getRecruitTroopCost(state: GameState, cityId: string, amount: number) {
  const city = Object.hasOwn(state.cities, cityId) ? state.cities[cityId] : undefined;
  if (!city || !Number.isInteger(amount) || amount < 100 || amount > 1500 || amount % 100 !== 0) return { gold: 0, food: 0 };
  const barracksDiscount = Math.max(0.7, 1 - city.buildings.barracks * 0.1);
  const trainingDiscount = barracksDiscount * (city.specialty === 'armory' ? 0.8 : 1);
  return {
    gold: Math.ceil(TROOP_RECRUIT_COST.gold * amount / TROOP_RECRUIT_COST.amount * trainingDiscount),
    food: Math.ceil(TROOP_RECRUIT_COST.food * amount / TROOP_RECRUIT_COST.amount * trainingDiscount),
  };
}

export function getCityIncome(state: GameState, cityId: string) {
  return calculateCityIncome(state, cityId, state.cities[cityId]?.governorId ?? null);
}

export function getCityIncomeWithGovernor(state: GameState, cityId: string, generalId: string) {
  return calculateCityIncome(state, cityId, generalId);
}

export function isCityAtDevelopmentLimit(city: CityState) {
  return Object.values(city.buildings).every((level) => level >= 3)
    && city.fort >= 7
    && city.order >= 100
    && city.morale >= 100
    && city.prosperity >= 100
    && city.development >= 6;
}

function calculateCityIncome(state: GameState, cityId: string, governorId: string | null) {
  const city = state.cities[cityId];
  if (!city?.owner) return { gold: 0, food: 0 };
  const faction = state.factions[city.owner];
  const governor = governorId ? GENERAL_BY_ID[governorId] : undefined;
  const governorEffects = getOfficerTraitEffects(state, governor?.id);
  const governance = governor ? getEffectiveGovernance(state, governor, governorEffects) : 40;
  const governanceBonus = Math.max(0, governance - 40) * 0.0012;
  const orderEfficiency = getCityOrderEfficiency(city.order);
  let gold = (36 + city.prosperity * 1.15 + city.buildings.market * 95 + city.development * 12 + governance * 0.18)
    * orderEfficiency
    * (1 + governanceBonus);
  let food = (35 + city.prosperity * 0.95 + city.buildings.farm * 125 + city.development * 8)
    * orderEfficiency;
  gold *= 1 + governorEffects.goldIncomeBonus;
  food *= 1 + governorEffects.foodIncomeBonus;
  if (hasActiveSwornSibling(state, governor?.id)) {
    gold *= 1.08;
    food *= 1.08;
  }
  if (city.specialty === 'mint') gold *= 1.32;
  if (city.specialty === 'granary') food *= 1.32;
  const administeredGold = gold * (1 + faction.technology.administration * 0.08);
  if (!faction.taxPolicy) return { gold: administeredGold, food };
  return { gold: administeredGold * TAX_POLICIES[faction.taxPolicy].goldRate, food };
}

export function getHighestGoldIncomeCity(state: GameState, candidates: readonly CityState[]): CityState | undefined {
  let bestCity = candidates[0];
  if (!bestCity || candidates.length === 1) return bestCity;

  let bestGold = getCityIncome(state, bestCity.id).gold;
  for (let index = 1; index < candidates.length; index += 1) {
    const city = candidates[index];
    const { gold } = getCityIncome(state, city.id);
    if (gold > bestGold) {
      bestCity = city;
      bestGold = gold;
    }
  }
  return bestCity;
}

export interface FactionEconomy {
  currentGold: number;
  currentFood: number;
  cityCount: number;
  troops: number;
  goldIncome: number;
  cityFoodIncome: number;
  eventFoodIncome: number;
  foodIncome: number;
  upkeep: number;
  netFood: number;
  projectedGold: number;
  projectedFood: number;
  wouldStarve: boolean;
  /** Complete seasons affordable if the current deficit stays unchanged; null means no deficit. */
  foodSeasonsRemaining: number | null;
}

export function getFactionEconomy(state: GameState, factionId = state.playerFaction): FactionEconomy {
  return calculateFactionEconomy(state, factionId, ownedCities(state, factionId));
}

function calculateFactionEconomy(state: GameState, factionId: FactionId, cities: CityState[]): FactionEconomy {
  const faction = state.factions[factionId];
  const troops = safeTroopTotal(cities);
  let cityGoldIncome = 0;
  let cityFoodIncome = 0;
  let eventFoodIncome = 0;
  let upkeep = 0;
  if (faction.active && cities.length) {
    for (const city of cities) {
      const income = getCityIncome(state, city.id);
      cityGoldIncome += income.gold;
      cityFoodIncome += income.food;
    }
    if (faction.imperialRank) cityGoldIncome += IMPERIAL_RANKS[faction.imperialRank].goldBonus;
    eventFoodIncome = (state.campaignEffects ?? []).reduce((total, effect) =>
      effect.kind === 'food-income' && effect.factionId === factionId && effect.remainingSeasons > 0
        ? safeIncrease(total, effect.amount) : total, 0);
    upkeep = Math.max(20, Math.ceil(troops * (0.024 - faction.technology.logistics * 0.003)));
  }
  let stored = 0;
  for (const city of cities) if (city.granary) stored += city.granary;
  const goldIncome = Math.round(cityGoldIncome);
  const foodIncome = Math.round(cityFoodIncome + eventFoodIncome);
  const netFood = foodIncome - upkeep;
  const wouldStarve = safeIncrease(faction.food, foodIncome) + stored < upkeep;
  return {
    currentGold: faction.gold, currentFood: faction.food,
    cityCount: cities.length, troops, goldIncome, cityFoodIncome, eventFoodIncome, foodIncome, upkeep, netFood,
    projectedGold: safeIncrease(faction.gold, goldIncome),
    projectedFood: netFood >= 0 ? safeIncrease(faction.food, netFood) : Math.max(0, faction.food + netFood + stored),
    wouldStarve,
    foodSeasonsRemaining: netFood < 0 ? Math.floor((faction.food + stored) / -netFood) : null,
  };
}

export function getCityOrderEfficiency(order: number) {
  return 0.55 + Math.min(60, clamp(order)) / 60 * 0.45;
}

function payForBuilding(city: CityState, building: CityBuilding, actor: FactionState): string | undefined {
  const definition = BUILDING_COSTS[building];
  const level = city.buildings[building];
  if (level >= 3) return '该设施已达到最高等级。';
  const gold = definition.gold * (level + 1);
  const food = definition.food * (level + 1);
  if (!canAfford(actor, gold, food)) return '资源不足，无法完成建设。';
  actor.gold -= gold;
  actor.food -= food;
  city.buildings[building] += 1;
  city.development = Math.min(6, city.development + 1);
  if (building === 'wall') city.fort = Math.min(7, city.fort + 1);
  if (building === 'market') city.prosperity = Math.min(100, city.prosperity + 5);
  if (building === 'academy') city.order = Math.min(100, city.order + 8);
  return undefined;
}
function raiseTroops(state: GameState, factionId: FactionId, cityId: string, amount: number): string | undefined {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池募兵。';
  if (!Number.isInteger(amount) || amount < 100 || amount > 1500 || amount % 100 !== 0) return '募兵数量需为 100 至 1,500 的整百数。';
  if (city.troops + amount > MAX_CITY_RECRUITMENT_TROOPS) return `本次募兵后会超过 ${MAX_CITY_RECRUITMENT_TROOPS.toLocaleString()} 人的驻军募兵上限。`;
  if (amount > MAX_SAFE_GAME_VALUE - city.troops) return '本城已达到可安全记录的驻军上限。';
  const { gold, food } = getRecruitTroopCost(state, cityId, amount);
  if (!canAfford(actor, gold, food)) return `资源不足：需要 ${gold} 金、${food} 粮。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= gold;
  actor.food -= food;
  city.troops = safeIncrease(city.troops, amount);
  city.morale = Math.min(100, city.morale + 3);
  addLog(state, `${CITY_BY_ID[cityId].name}新募 ${amount.toLocaleString()} 名士卒。`, 'economy');
  return undefined;
}
function conscriptCity(state: GameState, factionId: FactionId, cityId: string) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池强征。';
  if (city.troops + CONSCRIPT_COST.amount > MAX_CITY_RECRUITMENT_TROOPS) return `强征后会超过 ${MAX_CITY_RECRUITMENT_TROOPS.toLocaleString()} 人的驻军上限。`;
  if (city.morale - CONSCRIPT_COST.moraleDrop < CONSCRIPT_COST.minMorale) return '军心过低，不宜强征乡勇。';
  if (city.order - CONSCRIPT_COST.orderDrop < CONSCRIPT_COST.minOrder) return '民心过低，强征恐生变乱。';
  if (actor.gold < CONSCRIPT_COST.gold || actor.food < CONSCRIPT_COST.food) {
    return `资源不足：强征乡勇需 ${CONSCRIPT_COST.gold} 金、${CONSCRIPT_COST.food} 粮。`;
  }
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= CONSCRIPT_COST.gold;
  actor.food -= CONSCRIPT_COST.food;
  city.troops = safeIncrease(city.troops, CONSCRIPT_COST.amount);
  city.morale = clamp(city.morale - CONSCRIPT_COST.moraleDrop);
  city.order = clamp(city.order - CONSCRIPT_COST.orderDrop);
  addLog(state, `${CITY_BY_ID[cityId].name}强征乡勇 ${CONSCRIPT_COST.amount} 人，军心降至 ${Math.round(city.morale)}，民心降至 ${Math.round(city.order)}。`, 'economy');
  return undefined;
}
function doDevelop(state: GameState, cityId: string, building: CityBuilding, factionId: FactionId) {
  if (typeof building !== 'string' || !Object.hasOwn(BUILDING_COSTS, building)) return '请选择有效的建设项目。';
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池建设。';
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  const error = payForBuilding(city, building, actor);
  if (error) actor.actionPoints += 1;
  else addLog(state, `${CITY_BY_ID[cityId].name}建成${BUILDING_COSTS[building].name}（${city.buildings[building]} 级）。`, 'economy');
  return error;
}
function appointGovernor(state: GameState, cityId: string, generalId: string | null, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  if (!city || city.owner !== factionId) return '只能任命己方城池的太守。';
  if (generalId !== null) {
    if (typeof generalId !== 'string' || !Object.hasOwn(state.generals, generalId)) return '该武将当前不可任命。';
    const officer = state.generals[generalId];
    if (!state.factions[factionId].roster.includes(generalId) || !officer.alive || officer.capturedBy) return '该武将当前不可任命。';
  }
  if (generalId && state.generals[generalId].governorCityId && state.generals[generalId].governorCityId !== cityId) return '该武将已在另一座城任职，请先调任。';
  if (city.governorId === generalId) return '该城太守未发生变化。';
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  if (city.governorId) state.generals[city.governorId].governorCityId = null;
  city.governorId = generalId;
  if (generalId) state.generals[generalId].governorCityId = cityId;
  addLog(state, `${CITY_BY_ID[cityId].name}${generalId ? `任命${GENERAL_BY_ID[generalId]?.name ?? '武将'}为太守` : '撤换了太守'}。`, 'economy');
  return undefined;
}
function doResearch(state: GameState, branch: 'logistics' | 'warfare' | 'administration', factionId: FactionId) {
  if (branch !== 'logistics' && branch !== 'warfare' && branch !== 'administration') return '请选择有效的研究项目。';
  const actor = state.factions[factionId];
  const level = actor.technology[branch];
  if (level >= 3) return '该科技已达到最高等级。';
  const cost = 480 + level * 360;
  if (!canAfford(actor, cost)) return `金钱不足，需要 ${cost} 金。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= cost;
  actor.technology[branch] += 1;
  const names = { logistics: '军需调度', warfare: '阵法演练', administration: '政务制度' };
  addLog(state, `${factionName(factionId)}完成「${names[branch]}」研究，当前 ${level + 1} 级。`, 'economy');
  return undefined;
}
function recruitGeneral(state: GameState, cityId: string, generalId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  if (typeof generalId !== 'string' || !Object.hasOwn(GENERAL_BY_ID, generalId) || !Object.hasOwn(state.generals, generalId)) return '该武将已归属其他势力或暂不可招募。';
  const city = state.cities[cityId];
  const person = state.generals[generalId];
  if (!city || city.owner !== factionId) return '只能在己方城池招贤。';
  const recruitmentBlockReason = getGeneralRecruitmentBlockReason(state, generalId, factionId);
  if (recruitmentBlockReason) return recruitmentBlockReason;
  const actor = state.factions[factionId];
  if (!canAfford(actor, GENERAL_RECRUIT_COST.gold)) return `金钱不足，需要 ${GENERAL_RECRUIT_COST.gold} 金。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= GENERAL_RECRUIT_COST.gold;
  if (person.faction && person.faction !== factionId) state.factions[person.faction].roster = state.factions[person.faction].roster.filter((id) => id !== generalId);
  clearGovernorship(state, generalId);
  actor.roster.push(generalId);
  person.faction = factionId;
  person.capturedBy = null;
  person.loyalty = clamp(55 + Math.round((actor.renown - 20) / 5), 35, 86);
  addLog(state, `${GENERAL_BY_ID[generalId].name}接受招揽，加入${factionName(factionId)}。`, 'event');
  return undefined;
}
function applyCheatEffect(state: GameState, command: Extract<GameCommand, { type: 'CHEAT' }>) {
  const factionId = state.playerFaction;
  const faction = state.factions[factionId];
  if (state.phase !== 'planning') return '秘籍工具只能在战略阶段使用。';
  switch (command.effect) {
    case 'supplies': {
      if (command.resource !== 'gold' && command.resource !== 'food') return '秘籍只能添加金钱或粮草。';
      if (!Number.isSafeInteger(command.amount) || command.amount < 1 || command.amount > CHEAT_INCREMENT_LIMIT) return `资源增量必须是 1 至 ${CHEAT_INCREMENT_LIMIT.toLocaleString()} 的整数。`;
      const current = faction[command.resource];
      if (current >= CHEAT_STOCK_LIMIT) return `${command.resource === 'gold' ? '金钱' : '粮草'}已达到秘籍上限。`;
      const next = Math.min(CHEAT_STOCK_LIMIT, current + command.amount);
      faction[command.resource] = next;
      addLog(state, `秘籍工具为${factionName(factionId)}增加 ${command.resource === 'gold' ? '金钱' : '粮草'} ${next - current}。`, 'system');
      return undefined;
    }
    case 'troops': {
      if (typeof command.cityId !== 'string' || !Object.hasOwn(state.cities, command.cityId)) return '找不到该城池。';
      const city = state.cities[command.cityId];
      if (!city || city.owner !== factionId) return '只能为己方城池添加兵力。';
      if (!Number.isSafeInteger(command.amount) || command.amount < 1 || command.amount > CHEAT_INCREMENT_LIMIT) return `兵力增量必须是 1 至 ${CHEAT_INCREMENT_LIMIT.toLocaleString()} 的整数。`;
      if (city.troops >= CHEAT_STOCK_LIMIT) return '该城驻军已达到秘籍上限。';
      const added = Math.min(command.amount, CHEAT_STOCK_LIMIT - city.troops);
      city.troops += added;
      addLog(state, `秘籍工具为${CITY_BY_ID[city.id].name}添加 ${added.toLocaleString()} 名士卒。`, 'system');
      return undefined;
    }
    case 'restore-actions': {
      const maxActions = getFactionMaxActions(faction);
      if (faction.actionPoints >= maxActions) return '本回合军令已满。';
      faction.actionPoints = maxActions;
      addLog(state, '秘籍工具已恢复本回合全部军令。', 'system');
      return undefined;
    }
    case 'develop-city': {
      if (typeof command.cityId !== 'string' || !Object.hasOwn(state.cities, command.cityId)) return '找不到该城池。';
      const city = state.cities[command.cityId];
      if (!city || city.owner !== factionId) return '只能强化己方城池。';
      if (isCityAtDevelopmentLimit(city)) return '此城各项已达秘籍上限。';
      for (const building of Object.keys(city.buildings) as CityBuilding[]) city.buildings[building] = Math.max(3, city.buildings[building]);
      city.fort = Math.max(7, city.fort);
      city.order = Math.max(100, city.order);
      city.morale = Math.max(100, city.morale);
      city.prosperity = Math.max(100, city.prosperity);
      city.development = Math.max(6, city.development);
      addLog(state, `秘籍工具已将${CITY_BY_ID[city.id].name}的设施、城防、民心、士气、繁荣度和发展值升至上限。`, 'system');
      return undefined;
    }
    case 'recruit-general': {
      if (typeof command.cityId !== 'string' || !Object.hasOwn(state.cities, command.cityId)) return '找不到该城池。';
      if (typeof command.generalId !== 'string' || !Object.hasOwn(GENERAL_BY_ID, command.generalId) || !Object.hasOwn(state.generals, command.generalId)) return '该武将当前不可通过秘籍招募。';
      const city = state.cities[command.cityId];
      const definition = GENERAL_BY_ID[command.generalId];
      const person = state.generals[command.generalId];
      if (!city || city.owner !== factionId) return '只能在己方城池招募武将。';
      if (!definition || !person || !person.alive
        || !getAvailableGeneralCandidates(state).some((general) => general.id === command.generalId)) return '该武将当前不可通过秘籍招募。';
      if (faction.roster.some((id) => GENERAL_BY_ID[id]?.name === definition.name)) return '同名武将已经在我方名册中。';
      clearGovernorship(state, command.generalId);
      faction.roster.push(command.generalId);
      person.faction = factionId;
      person.capturedBy = null;
      person.loyalty = 100;
      addLog(state, `秘籍工具使${definition.name}立即加入${factionName(factionId)}。`, 'event');
      return undefined;
    }
    case 'technology':
      if (Object.values(faction.technology).every((level) => level >= 3)) return '全部科技已达秘籍上限。';
      faction.technology = { logistics: 3, warfare: 3, administration: 3 };
      addLog(state, '秘籍工具已将全部科技提升至最高等级。', 'system');
      return undefined;
    case 'develop-all-cities': {
      const owned = ownedCities(state, factionId);
      const targets = owned.filter((city) => !isCityAtDevelopmentLimit(city));
      if (!targets.length) return owned.length ? '己方所有城池均已达秘籍上限。' : '当前没有己方城池。';
      for (const city of targets) {
        for (const building of Object.keys(city.buildings) as CityBuilding[]) city.buildings[building] = Math.max(3, city.buildings[building]);
        city.fort = Math.max(7, city.fort);
        city.order = Math.max(100, city.order);
        city.morale = Math.max(100, city.morale);
        city.prosperity = Math.max(100, city.prosperity);
        city.development = Math.max(6, city.development);
      }
      addLog(state, `秘籍工具已将全部 ${targets.length} 座己方城池升至上限。`, 'system');
      return undefined;
    }
    case 'heal-roster': {
      let changed = 0;
      for (const id of faction.roster) {
        const person = state.generals[id];
        if (!person?.alive || person.capturedBy) continue;
        if (person.loyalty < 100 || person.injury > 0) {
          person.loyalty = 100;
          person.injury = 0;
          changed += 1;
        }
      }
      if (!changed) return '在阵武将均已满忠诚且无伤势。';
      addLog(state, `秘籍工具使 ${changed} 位武将恢复满忠诚与全盛状态。`, 'system');
      return undefined;
    }
    case 'max-relations': {
      let changed = 0;
      for (const otherId of FACTION_IDS) {
        if (otherId === factionId || !state.factions[otherId]?.active) continue;
        const other = state.factions[otherId];
        if ((faction.relations[otherId] ?? 0) < MAX_DIPLOMATIC_RELATION || (other.relations[factionId] ?? 0) < MAX_DIPLOMATIC_RELATION) {
          faction.relations[otherId] = MAX_DIPLOMATIC_RELATION;
          other.relations[factionId] = MAX_DIPLOMATIC_RELATION;
          changed += 1;
        }
      }
      if (!changed) return '与诸侯势力的关系均已达上限。';
      addLog(state, '秘籍工具已将与在世诸侯的关系提升至亲善上限。', 'diplomacy');
      return undefined;
    }
    case 'capture-city': {
      if (typeof command.cityId !== 'string' || !Object.hasOwn(state.cities, command.cityId)) return '找不到该城池。';
      const city = state.cities[command.cityId];
      if (!city || city.owner === factionId) return '该城池已在我方掌控之中。';
      const previousOwner = city.owner;
      if (city.governorId) clearGovernorship(state, city.governorId);
      city.owner = factionId;
      city.siege = 0;
      city.order = Math.max(city.order, 75);
      city.morale = Math.max(city.morale, 80);
      city.troops = Math.max(city.troops, 3000);
      if (previousOwner && cityCount(state, previousOwner) === 0) {
        state.factions[previousOwner].active = false;
        addLog(state, `${factionName(previousOwner)}已失去全部城池，退出群雄之争。`, 'event');
      }
      addLog(state, `秘籍工具使${factionName(factionId)}立即掌控${CITY_BY_ID[city.id].name}。`, 'event');
      checkOutcome(state);
      return undefined;
    }
    case 'weaken-city': {
      if (typeof command.cityId !== 'string' || !Object.hasOwn(state.cities, command.cityId)) return '找不到该城池。';
      const city = state.cities[command.cityId];
      if (!city || city.owner === factionId) return '只能削弱非己方城池。';
      if (city.troops <= 100 && city.fort === 0 && city.morale <= 30 && city.siege === 3) return '该城守备已降至最低。';
      city.troops = Math.min(city.troops, 100);
      city.fort = 0;
      city.morale = Math.min(city.morale, 30);
      city.siege = 3;
      addLog(state, `秘籍工具已削弱${CITY_BY_ID[city.id].name}的城防与守军。`, 'system');
      return undefined;
    }
    case 'add-renown': {
      if (!Number.isSafeInteger(command.amount) || command.amount < 1 || command.amount > 10_000) return '声望增量必须是 1 至 10,000 的整数。';
      faction.renown = safeIncrease(faction.renown, command.amount);
      addLog(state, `秘籍工具使${factionName(factionId)}声望提升 ${command.amount} 点。`, 'system');
      return undefined;
    }
    case 'buff-general': {
      if (typeof command.generalId !== 'string' || !Object.hasOwn(state.generals, command.generalId) || !Object.hasOwn(GENERAL_BY_ID, command.generalId)) {
        return '找不到该武将。';
      }
      const person = state.generals[command.generalId];
      const def = GENERAL_BY_ID[command.generalId];
      if (!person.alive || person.faction !== factionId || person.capturedBy || !faction.roster.includes(command.generalId)) {
        return '只能强化我方在阵武将。';
      }
      const nextBonuses: Partial<Record<GeneralStatKey, number>> = {};
      let bonusChanged = false;
      for (const key of ['warfare', 'strategy', 'governance', 'charisma'] as const) {
        const current = person.statBonuses?.[key] ?? 0;
        const targetBonus = Math.min(75, Math.max(current, 100 - def.stats[key]));
        if (targetBonus >= 1) {
          nextBonuses[key] = targetBonus;
          if (targetBonus !== current) bonusChanged = true;
        }
      }
      const preferredOrder = def.stats.warfare >= def.stats.strategy
        ? ['飞将', '霸王', '神算', '名声']
        : ['神算', '名声', '飞将', '霸王'];
      const grantedTrait = preferredOrder.find((trait) => !def.traits.includes(trait)) ?? preferredOrder[0];
      const needsHeal = person.loyalty < 100 || person.injury > 0;
      const needsTrait = !person.customTrait;
      if (!bonusChanged && !needsHeal && !needsTrait) return '该武将已臻神将之境。';
      if (Object.keys(nextBonuses).length > 0) person.statBonuses = nextBonuses;
      person.loyalty = 100;
      person.injury = 0;
      if (needsTrait) person.customTrait = grantedTrait;
      addLog(state, `秘籍工具将${def.name}锻造为无双神将，四维暴涨并领悟秘传特技。`, 'system');
      return undefined;
    }
    case 'unlock-all-puk': {
      const allTraits = PUK_SECRET_TRAITS.map((item) => item.id);
      const owned = ownedCities(state, factionId);
      const alreadyTraitsFull = (faction.unlockedTraits?.length ?? 0) === allTraits.length
        && allTraits.every((trait) => faction.unlockedTraits?.includes(trait));
      const pendingCities = owned.filter((city) => !city.specialty);
      if (alreadyTraitsFull && pendingCities.length === 0) return '秘传特技与城池督府均已全开。';
      faction.unlockedTraits = allTraits;
      const specialtyOrder: CitySpecialty[] = ['granary', 'mint', 'armory', 'citadel', 'academy_hall'];
      pendingCities.forEach((city, index) => {
        const spec = specialtyOrder[index % specialtyOrder.length];
        city.buildings[CITY_SPECIALTIES[spec].building] = 3;
        city.specialty = spec;
        city.development = Math.min(6, city.development + 1);
        city.prosperity = Math.min(100, city.prosperity + 6);
      });
      addLog(state, '秘籍工具已解锁全部六大秘传特技，并为麾下城池落成督府建制。', 'system');
      return undefined;
    }
    case 'pacify-all': {
      let changed = 0;
      for (const otherId of FACTION_IDS) {
        if (otherId === factionId || !state.factions[otherId]?.active) continue;
        const other = state.factions[otherId];
        const missingTreaty = !(faction.treaties[otherId]?.includes('ceasefire') && faction.treaties[otherId]?.includes('alliance'))
          || !(other.treaties[factionId]?.includes('ceasefire') && other.treaties[factionId]?.includes('alliance'));
        const lowerRelations = (faction.relations[otherId] ?? 0) < MAX_DIPLOMATIC_RELATION
          || (other.relations[factionId] ?? 0) < MAX_DIPLOMATIC_RELATION;
        if (missingTreaty || lowerRelations) {
          faction.relations[otherId] = MAX_DIPLOMATIC_RELATION;
          other.relations[factionId] = MAX_DIPLOMATIC_RELATION;
          faction.treaties[otherId] = [...new Set([...(faction.treaties[otherId] ?? []), ...(['ceasefire', 'alliance'] as const)])];
          other.treaties[factionId] = [...new Set([...(other.treaties[factionId] ?? []), ...(['ceasefire', 'alliance'] as const)])];
          changed += 1;
        }
      }
      for (const city of ownedCities(state, factionId)) {
        if (city.siege > 0) {
          city.siege = 0;
          changed += 1;
        }
      }
      if (!changed) return '天下诸侯均已缔结盟好。';
      addLog(state, '秘籍工具促成四海盟好，诸侯尽皆亲善缔盟并解除围城。', 'diplomacy');
      return undefined;
    }
    case 'instant-victory': {
      for (const cityDef of CITIES) {
        const city = state.cities[cityDef.id];
        if (city.owner !== factionId) {
          if (city.governorId) clearGovernorship(state, city.governorId);
          city.owner = factionId;
          city.siege = 0;
          city.troops = Math.max(city.troops, 3000);
          city.order = Math.max(city.order, 80);
          city.morale = Math.max(city.morale, 85);
        } else if (city.siege > 0) {
          city.siege = 0;
        }
      }
      for (const otherId of FACTION_IDS) {
        if (otherId !== factionId) state.factions[otherId].active = false;
      }
      addLog(state, `秘籍工具天命所归，${factionName(factionId)}一统天下！`, 'event');
      checkOutcome(state);
      return undefined;
    }
    case 'grant-all-treasures': {
      const allIds = TREASURES.map((item) => item.id);
      const ownedTreasureSet = new Set<string>(faction.treasury ?? []);
      for (const officerId of faction.roster) {
        const equipped = state.generals[officerId]?.treasureId;
        if (equipped) ownedTreasureSet.add(equipped);
      }
      const alreadyHasAll = ownedTreasureSet.size === allIds.length && faction.imperialRank === 'emperor';
      if (alreadyHasAll) return '名宝与九五至尊尊位均已全开。';
      for (const otherId of FACTION_IDS) {
        if (otherId === factionId) continue;
        const other = state.factions[otherId];
        if (other.treasury) other.treasury = [];
      }
      for (const person of Object.values(state.generals)) {
        if (person.faction !== factionId && person.treasureId) delete person.treasureId;
      }
      const equippedByPlayer = new Set(faction.roster.map((id) => state.generals[id]?.treasureId).filter(Boolean) as string[]);
      faction.treasury = allIds.filter((id) => !equippedByPlayer.has(id));
      faction.imperialRank = 'emperor';
      faction.actionPoints = getFactionMaxActions(faction);
      addLog(state, '秘籍工具显化：传世十二名宝尽入国库，受禅登临九五至尊！', 'system');
      return undefined;
    }
    case 'toggle-eternal': {
      if (state.eternalRoster) {
        delete state.eternalRoster;
        addLog(state, '秘籍工具：已关闭跨时空英杰模式，恢复历史年寿流转。', 'system');
      } else {
        state.eternalRoster = true;
        for (const person of Object.values(state.generals)) {
          if (!person.alive && !person.faction) person.alive = true;
        }
        addLog(state, '秘籍工具：开启跨时空英杰模式，各代未仕名将皆可访聘且群雄长生！', 'system');
      }
      return undefined;
    }
    case 'swear-top-generals': {
      const candidates = faction.roster.filter((id) => {
        const officer = state.generals[id];
        return officer?.alive && !officer.capturedBy && !officer.swornId;
      });
      if (candidates.length < 2) return '麾下至少需要两位尚未结义的在阵武将。';
      const [firstId, secondId] = candidates;
      state.generals[firstId].swornId = secondId;
      state.generals[secondId].swornId = firstId;
      state.generals[firstId].loyalty = 100;
      state.generals[secondId].loyalty = 100;
      addLog(state, `秘籍工具：${GENERAL_BY_ID[firstId].name}与${GENERAL_BY_ID[secondId].name}立即焚香结义，忠义满格！`, 'event');
      return undefined;
    }
    case 'spawn-custom-god': {
      const existing = state.customGenerals ?? [];
      if (existing.length >= MAX_CUSTOM_GENERALS) return '本局自建武将席位已满（上限 8 位）。';
      const usedIds = new Set(existing.map((item) => item.id));
      const freeId = CUSTOM_GENERAL_IDS.find((id) => !usedIds.has(id));
      if (!freeId) return '暂无可用自建武将编号。';
      const rawName = typeof command.name === 'string' ? command.name.trim().slice(0, 12) : '';
      const baseName = rawName || '天命星君';
      const usedNames = new Set(existing.map((item) => item.name));
      let heroName = baseName;
      let suffix = 1;
      while (usedNames.has(heroName) || Object.values(GENERAL_BY_ID).some((g) => g.name === heroName)) {
        heroName = `${baseName.slice(0, 10)}${suffix}`;
        suffix += 1;
      }
      const godHero: CustomGeneralDefinition = {
        id: freeId,
        name: heroName,
        affinity: 'unaffiliated',
        born: 150,
        died: 300,
        archetype: 'warlord',
        stats: { warfare: 100, strategy: 100, governance: 100, charisma: 100 },
        traits: ['霸王', '飞将', '神算'],
        skill: '天命破军',
        skillDescription: '神将降世统御六军，攻守皆臻化境。',
        biography: '秘籍召请降世之绝代英杰。',
      };
      if (!isValidCustomGeneral(godHero)) return '生成神将模板失败。';
      registerRuntimeCustomGenerals([godHero]);
      state.customGenerals = [...existing, godHero];
      state.generals[freeId] = { ...initialGeneralState(freeId), faction: state.playerFaction, loyalty: 100, alive: true };
      faction.roster.push(freeId);
      addLog(state, `秘籍工具：天降绝代神将「${heroName}」（四维全 100 · 三神技）投效麾下！`, 'event');
      return undefined;
    }
    case 'free-decree': {
      delete state.lastDecreeTurn;
      if (command.decree) {
        return issueImperialDecree(state, command.decree, state.playerFaction, true);
      }
      for (const kind of ['tuntian', 'jianbi', 'anmin', 'dayue'] as const) {
        const err = issueImperialDecree(state, kind, state.playerFaction, true);
        if (err) return err;
      }
      addLog(state, '秘籍工具：连降四道天子诏令，全境屯田坚壁、大阅安民并举！', 'event');
      return undefined;
    }
    case 'scout-all': {
      const reports = Object.values(state.cities)
        .filter((city) => city.owner !== state.playerFaction)
        .map((city) => ({ cityId: city.id, factionId: state.playerFaction, untilTurn: state.turn + 7 }));
      if (!reports.length) return '天下已无他方城池可探。';
      state.scouts = reports;
      addLog(state, '秘籍工具：斥候遍布天下，八季内攻取他城战力提高 8%。', 'event');
      return undefined;
    }
    case 'set-tax': {
      if (command.policy !== 'light' && command.policy !== 'standard' && command.policy !== 'heavy') return '请选择有效的赋税。';
      return applyTaxPolicy(state, state.playerFaction, command.policy, true);
    }
    case 'relieve-all': {
      const cities = Object.values(state.cities).filter((city) => city.owner === state.playerFaction && city.order < 100);
      if (!cities.length) return '己方城池民心已满。';
      for (const city of cities) city.order = 100;
      addLog(state, '秘籍工具：开仓遍赈，己方城池民心均升至 100。', 'event');
      return undefined;
    }
    case 'muster-all': {
      const reports = Object.values(state.cities)
        .filter((city) => city.owner === state.playerFaction)
        .map((city) => ({ cityId: city.id, factionId: state.playerFaction, untilTurn: state.turn + 7 }));
      if (!reports.length) return '没有己方城池可以戒严。';
      state.musters = reports;
      addLog(state, '秘籍工具：全境戒严，八季内己方城池守城战力提高 12%。', 'event');
      return undefined;
    }
    case 'conscript-fill': {
      let added = 0;
      for (const city of Object.values(state.cities)) {
        if (city.owner !== state.playerFaction) continue;
        const room = Math.min(CONSCRIPT_CHEAT_AMOUNT, MAX_CITY_RECRUITMENT_TROOPS - city.troops);
        if (room <= 0) continue;
        city.troops = safeIncrease(city.troops, room);
        added += room;
      }
      if (!added) return '己方城池已达驻军上限。';
      addLog(state, `秘籍工具：强征令下，己方城池共增兵 ${added.toLocaleString()} 人，军心民心不变。`, 'event');
      return undefined;
    }
    case 'feast-all': {
      const cities = Object.values(state.cities).filter((city) => city.owner === state.playerFaction && city.troops > 0 && city.morale < 100);
      if (!cities.length) return '己方有兵城池的军心已满。';
      for (const city of cities) city.morale = 100;
      addLog(state, '秘籍工具：遍设酒宴，己方有兵城池军心均升至 100。', 'event');
      return undefined;
    }
    case 'fill-granary': {
      const cities = Object.values(state.cities).filter((city) => city.owner === state.playerFaction);
      if (!cities.length) return '没有己方城池可存粮。';
      for (const city of cities) city.granary = GRANARY_CAP;
      addLog(state, `秘籍工具：各城义仓满储 ${GRANARY_CAP.toLocaleString()} 粮。`, 'event');
      return undefined;
    }
    case 'comfort-all': {
      const cities = Object.values(state.cities).filter((city) => city.owner === state.playerFaction && city.troops > 0 && (city.morale < 100 || city.order < 100));
      if (!cities.length) return '己方有兵城池的军心与民心已满。';
      for (const city of cities) {
        if (city.troops > 0) {
          city.morale = 100;
          city.order = 100;
        }
      }
      addLog(state, '秘籍工具：抚恤全军，己方有兵城池军心与民心均升至 100。', 'event');
      return undefined;
    }
    case 'drill-all': {
      const cities = Object.values(state.cities).filter((city) => city.owner === state.playerFaction && city.troops >= DRILL_COST.minTroops && city.morale < 100);
      if (!cities.length) return '没有军心未满的驻军可以操练。';
      for (const city of cities) city.morale = 100;
      addLog(state, '秘籍工具：全军操练，达标驻军的军心升至 100。', 'event');
      return undefined;
    }
    case 'rest-all': {
      const cities = Object.values(state.cities).filter((city) => city.owner === state.playerFaction && city.troops >= REST_COST.minTroops && city.morale < 100);
      if (!cities.length) return '没有可以休整的驻军。';
      for (const city of cities) city.morale = clamp(city.morale + REST_COST.moraleGain);
      addLog(state, '秘籍工具：全军休整，达标驻军军心各升 6。', 'event');
      return undefined;
    }
    case 'forage-all': {
      const cities = Object.values(state.cities).filter((city) => city.owner === state.playerFaction && city.troops >= FORAGE_MIN_TROOPS);
      if (!cities.length) return '没有可以就地征粮的驻军。';
      let gained = 0;
      for (const city of cities) {
        const yieldFood = FORAGE_YIELD[state.season];
        if (MAX_SAFE_GAME_VALUE - state.factions[state.playerFaction].food < yieldFood) break;
        state.factions[state.playerFaction].food += yieldFood;
        city.morale = clamp(city.morale - FORAGE_MORALE_DROP, FORAGE_MIN_MORALE, 100);
        gained += yieldFood;
      }
      if (!gained) return '国库粮草已达安全上限。';
      addLog(state, `秘籍工具：就地征粮，共得 ${gained.toLocaleString()} 粮，军心不低于 ${FORAGE_MIN_MORALE}。`, 'event');
      return undefined;
    }
    case 'repair-all': {
      const cities = Object.values(state.cities).filter((city) => city.owner === state.playerFaction && city.fort < FORT_CAP);
      if (!cities.length) return '己方城防已达上限。';
      for (const city of cities) city.fort = FORT_CAP;
      addLog(state, '秘籍工具：全境修缮，己方城防均升至 7 级。', 'event');
      return undefined;
    }
    case 'border-market': {
      let gained = 0;
      for (const city of Object.values(state.cities)) {
        if (city.owner !== state.playerFaction) continue;
        const borders = CITY_BY_ID[city.id]?.neighbors.some((id) => state.cities[id]?.owner !== state.playerFaction);
        if (!borders) continue;
        if (MAX_SAFE_GAME_VALUE - state.factions[state.playerFaction].food < BORDER_MARKET_COST.friendlyFood) break;
        state.factions[state.playerFaction].food += BORDER_MARKET_COST.friendlyFood;
        gained += BORDER_MARKET_COST.friendlyFood;
      }
      if (!gained) return '没有边境城池可以互市。';
      addLog(state, `秘籍工具：边境互市，共得 ${gained.toLocaleString()} 粮。`, 'event');
      return undefined;
    }
    case 'settle-all': {
      const cities = Object.values(state.cities).filter((city) => city.owner === state.playerFaction && city.prosperity < 100);
      if (!cities.length) return '己方城池繁荣已满。';
      for (const city of cities) {
        city.prosperity = clamp(city.prosperity + SETTLE_COST.prosperityGain, 10, 100);
        city.order = clamp(city.order + SETTLE_COST.orderGain);
      }
      addLog(state, '秘籍工具：安置流民，己方未满城池繁荣各升 4。', 'event');
      return undefined;
    }
    case 'tribute': {
      const actor = state.factions[state.playerFaction];
      actor.renown = safeIncrease(actor.renown, TRIBUTE_CHEAT_RENOWN);
      addLog(state, `秘籍工具：献捷请封，声望增加 ${TRIBUTE_CHEAT_RENOWN}。`, 'event');
      return undefined;
    }
    case 'buy-mounts': {
      let added = 0;
      for (const city of Object.values(state.cities)) {
        if (city.owner !== state.playerFaction) continue;
        const room = Math.min(MOUNT_CHEAT_TROOPS, MAX_CITY_RECRUITMENT_TROOPS - city.troops);
        if (room <= 0) continue;
        city.troops = safeIncrease(city.troops, room);
        added += room;
      }
      if (!added) return '己方城池已达驻军上限。';
      addLog(state, `秘籍工具：购马补军，己方城池共增兵 ${added.toLocaleString()} 人。`, 'event');
      return undefined;
    }
    case 'harass-borders': {
      let hits = 0;
      const actor = state.factions[state.playerFaction];
      for (const city of Object.values(state.cities)) {
        if (!city.owner || city.owner === state.playerFaction) continue;
        const bordersUs = (CITY_BY_ID[city.id]?.neighbors ?? []).some((id) => state.cities[id]?.owner === state.playerFaction);
        if (!bordersUs || city.morale <= HARASS_COST.floor) continue;
        city.morale = clamp(city.morale - HARASS_COST.moraleDrop, HARASS_COST.floor, 100);
        city.order = clamp(city.order - HARASS_COST.orderDrop, HARASS_COST.floor, 100);
        hits += 1;
      }
      if (!hits) return '没有可以袭扰的邻境敌军。';
      actor.renown = safeIncrease(actor.renown, hits);
      addLog(state, `秘籍工具：袭扰邻境 ${hits} 城，军心民心下降。`, 'event');
      return undefined;
    }
    case 'dredge-all': {
      const cities = Object.values(state.cities).filter((city) => city.owner === state.playerFaction
        && (CITY_BY_ID[city.id]?.terrain === 'river' || CITY_BY_ID[city.id]?.terrain === 'coast')
        && city.prosperity < 100);
      if (!cities.length) return '没有还能疏浚的江河城。';
      for (const city of cities) {
        city.prosperity = clamp(city.prosperity + DREDGE_COST.prosperityGain, 10, 100);
        city.order = clamp(city.order + DREDGE_COST.orderGain);
      }
      addLog(state, '秘籍工具：疏浚河渠，江河城池繁荣各升 3。', 'event');
      return undefined;
    }
    case 'levy-labor': {
      const cities = Object.values(state.cities).filter((city) => city.owner === state.playerFaction && city.order - LEVY_COST.orderDrop >= LEVY_COST.minOrder);
      if (!cities.length) return '没有民心足够征发徭役的城池。';
      let gained = 0;
      const actor = state.factions[state.playerFaction];
      for (const city of cities) {
        if (MAX_SAFE_GAME_VALUE - actor.gold < LEVY_COST.goldGain) break;
        city.order = clamp(city.order - LEVY_COST.orderDrop);
        actor.gold += LEVY_COST.goldGain;
        gained += LEVY_COST.goldGain;
      }
      if (!gained) return '金钱已达安全上限。';
      addLog(state, `秘籍工具：征发徭役，共得 ${gained.toLocaleString()} 金。`, 'event');
      return undefined;
    }
    case 'disband-troops': {
      let returned = 0;
      const actor = state.factions[state.playerFaction];
      for (const city of Object.values(state.cities)) {
        if (city.owner !== state.playerFaction || city.troops < DISBAND_COST.minTroops) continue;
        const cut = Math.min(DISBAND_COST.troops, city.troops - 200);
        if (cut < 100) continue;
        if (MAX_SAFE_GAME_VALUE - actor.food < DISBAND_COST.foodGain) break;
        city.troops -= cut;
        city.morale = clamp(city.morale + DISBAND_COST.moraleGain);
        actor.food += DISBAND_COST.foodGain;
        returned += DISBAND_COST.foodGain;
      }
      if (!returned) return '没有可以遣散的多余驻军。';
      addLog(state, `秘籍工具：遣散归农，共收回 ${returned.toLocaleString()} 粮。`, 'event');
      return undefined;
    }
    case 'survey-fields': {
      const cities = Object.values(state.cities).filter((city) => city.owner === state.playerFaction && city.prosperity < 100);
      if (!cities.length) return '己方城池繁荣已满。';
      for (const city of cities) {
        city.prosperity = clamp(city.prosperity + SURVEY_COST.prosperityGain, 10, 100);
        city.order = clamp(city.order + SURVEY_COST.orderGain);
      }
      addLog(state, '秘籍工具：清丈田亩，未满城池繁荣各升 2。', 'event');
      return undefined;
    }
    case 'govern-all': {
      const cities = Object.values(state.cities).filter((city) => city.owner === state.playerFaction && city.order < 100);
      if (!cities.length) return '己方城池民心已满。';
      for (const city of cities) city.order = clamp(city.order + GOVERN_COST.orderGain);
      addLog(state, '秘籍工具：亲理民政，未满城池民心各升 6。', 'event');
      return undefined;
    }
    case 'raise-daredevils': {
      let added = 0;
      for (const city of Object.values(state.cities)) {
        if (city.owner !== state.playerFaction) continue;
        const room = Math.min(DAREDEVIL_CHEAT_TROOPS, MAX_CITY_RECRUITMENT_TROOPS - city.troops);
        if (room <= 0) continue;
        city.troops = safeIncrease(city.troops, room);
        added += room;
      }
      if (!added) return '己方城池已达驻军上限。';
      addLog(state, `秘籍工具：募死士，己方城池共增兵 ${added.toLocaleString()} 人。`, 'event');
      return undefined;
    }
    case 'mint-coin': {
      const cities = Object.values(state.cities).filter((city) => city.owner === state.playerFaction && city.prosperity - MINT_COST.prosperityDrop >= MINT_COST.minProsperity);
      if (!cities.length) return '没有繁荣足够铸钱的城池。';
      let gained = 0;
      const actor = state.factions[state.playerFaction];
      for (const city of cities) {
        if (MAX_SAFE_GAME_VALUE - actor.gold < MINT_COST.goldGain) break;
        city.prosperity = clamp(city.prosperity - MINT_COST.prosperityDrop, 10, 100);
        actor.gold += MINT_COST.goldGain;
        gained += MINT_COST.goldGain;
      }
      if (!gained) return '金钱已达安全上限。';
      addLog(state, `秘籍工具：开炉铸钱，共得 ${gained.toLocaleString()} 金。`, 'event');
      return undefined;
    }
    case 'buy-oxen': {
      const cities = Object.values(state.cities).filter((city) => city.owner === state.playerFaction && city.prosperity < 100);
      if (!cities.length) return '己方城池繁荣已满。';
      for (const city of cities) city.prosperity = clamp(city.prosperity + OXEN_COST.prosperityGain, 10, 100);
      addLog(state, '秘籍工具：买牛耕田，未满城池繁荣各升 3。', 'event');
      return undefined;
    }
    case 'boil-salt': {
      const cities = Object.values(state.cities).filter((city) => city.owner === state.playerFaction && CITY_BY_ID[city.id]?.terrain === 'coast');
      if (!cities.length) return '没有可以煮盐的沿海城池。';
      let gained = 0;
      const actor = state.factions[state.playerFaction];
      for (let index = 0; index < cities.length; index += 1) {
        if (MAX_SAFE_GAME_VALUE - actor.food < SALT_COST.foodGain) break;
        actor.food += SALT_COST.foodGain;
        gained += SALT_COST.foodGain;
      }
      if (!gained) return '粮草已达安全上限。';
      addLog(state, `秘籍工具：沿海煮盐，共得 ${gained.toLocaleString()} 粮。`, 'event');
      return undefined;
    }
    case 'farm-fields': {
      const cities = Object.values(state.cities).filter((city) => city.owner === state.playerFaction && CITY_BY_ID[city.id]?.terrain === 'plain');
      if (!cities.length) return '没有可以屯田的平原城池。';
      let gained = 0;
      const actor = state.factions[state.playerFaction];
      for (let index = 0; index < cities.length; index += 1) {
        if (MAX_SAFE_GAME_VALUE - actor.food < FARM_COST.foodGain) break;
        actor.food += FARM_COST.foodGain;
        gained += FARM_COST.foodGain;
      }
      if (!gained) return '粮草已达安全上限。';
      addLog(state, `秘籍工具：平原屯田，共得 ${gained.toLocaleString()} 粮。`, 'event');
      return undefined;
    }
    case 'gather-herbs': {
      const cities = Object.values(state.cities).filter((city) => city.owner === state.playerFaction && CITY_BY_ID[city.id]?.terrain === 'mountain' && city.troops >= HERB_COST.minTroops && city.morale < 100);
      if (!cities.length) return '没有可以采药的山地城池。';
      for (const city of cities) city.morale = clamp(city.morale + HERB_COST.moraleGain);
      addLog(state, '秘籍工具：山地采药，有兵城池军心各升 5。', 'event');
      return undefined;
    }
    case 'light-beacons': {
      const cities = Object.values(state.cities).filter((city) => city.owner === state.playerFaction && CITY_BY_ID[city.id]?.terrain === 'pass' && city.troops >= BEACON_COST.minTroops && (city.order < 100 || city.morale < 100));
      if (!cities.length) return '没有可以设烽的关隘城池。';
      for (const city of cities) {
        city.order = clamp(city.order + BEACON_COST.orderGain);
        city.morale = clamp(city.morale + BEACON_COST.moraleGain);
      }
      addLog(state, '秘籍工具：关隘设烽，有兵城池民心各升 3、军心各升 2。', 'event');
      return undefined;
    }
    case 'sell-grain': {
      const cities = Object.values(state.cities).filter((city) => city.owner === state.playerFaction);
      if (!cities.length) return '没有可以粜粮的城池。';
      let gained = 0;
      const actor = state.factions[state.playerFaction];
      for (let index = 0; index < cities.length; index += 1) {
        if (MAX_SAFE_GAME_VALUE - actor.gold < GRAIN_SALE.goldGain) break;
        actor.gold += GRAIN_SALE.goldGain;
        gained += GRAIN_SALE.goldGain;
      }
      if (!gained) return '金钱已达安全上限。';
      addLog(state, `秘籍工具：开市粜粮，共得 ${gained.toLocaleString()} 金。`, 'event');
      return undefined;
    }
    case 'drill-archery': {
      const cities = Object.values(state.cities).filter((city) => city.owner === state.playerFaction && city.troops >= ARCHERY_COST.minTroops && city.morale < 100);
      if (!cities.length) return '没有可以习射的城池。';
      for (const city of cities) city.morale = clamp(city.morale + ARCHERY_COST.moraleGain);
      addLog(state, '秘籍工具：全军习射，有兵城池军心各升 4。', 'event');
      return undefined;
    }
    case 'courtesy-governors': {
      const seen = new Set<string>();
      let raised = 0;
      for (const city of Object.values(state.cities)) {
        if (city.owner !== state.playerFaction || !city.governorId || seen.has(city.governorId)) continue;
        const person = state.generals[city.governorId];
        if (!person?.alive || person.faction !== state.playerFaction || person.loyalty >= 100) continue;
        person.loyalty = clamp(person.loyalty + COURTESY_COST.loyaltyGain);
        seen.add(city.governorId);
        raised += 1;
      }
      if (!raised) return '没有可以礼遇的太守。';
      addLog(state, `秘籍工具：礼遇太守，${raised} 名在任太守忠诚各升 6。`, 'event');
      return undefined;
    }
    case 'develop-cities': {
      const cities = Object.values(state.cities).filter((city) => city.owner === state.playerFaction && city.development < DEVELOP_CAP);
      if (!cities.length) return '己方城池发展已满。';
      for (const city of cities) city.development = Math.min(DEVELOP_CAP, city.development + 1);
      addLog(state, '秘籍工具：兴修里巷，未满城池发展各升 1。', 'event');
      return undefined;
    }
    case 'collect-tariffs': {
      const cities = Object.values(state.cities).filter((city) => city.owner === state.playerFaction && city.prosperity >= TARIFF_COST.minProsperity && city.order - TARIFF_COST.orderDrop >= TARIFF_COST.minOrder);
      if (!cities.length) return '没有可以征商税的城池。';
      let gained = 0;
      const actor = state.factions[state.playerFaction];
      for (const city of cities) {
        if (MAX_SAFE_GAME_VALUE - actor.gold < TARIFF_COST.goldGain) break;
        city.order = clamp(city.order - TARIFF_COST.orderDrop);
        actor.gold += TARIFF_COST.goldGain;
        gained += TARIFF_COST.goldGain;
      }
      if (!gained) return '金钱已达安全上限。';
      addLog(state, `秘籍工具：征商税，共得 ${gained.toLocaleString()} 金。`, 'event');
      return undefined;
    }
    case 'stage-hunts': {
      const cities = Object.values(state.cities).filter((city) => city.owner === state.playerFaction && city.troops >= HUNT_COST.minTroops && (city.morale < 100 || city.order < 100));
      if (!cities.length) return '没有可以校猎的城池。';
      for (const city of cities) {
        city.morale = clamp(city.morale + HUNT_COST.moraleGain);
        city.order = clamp(city.order + HUNT_COST.orderGain);
      }
      addLog(state, '秘籍工具：校猎讲武，有兵城池军心各升 3、民心各升 1。', 'event');
      return undefined;
    }
    case 'raise-volunteers': {
      let added = 0;
      for (const city of Object.values(state.cities)) {
        if (city.owner !== state.playerFaction) continue;
        if (city.order - VOLUNTEER_COST.orderDrop < VOLUNTEER_COST.minOrder) continue;
        if (city.troops + VOLUNTEER_COST.troops > MAX_CITY_RECRUITMENT_TROOPS) continue;
        city.troops = safeIncrease(city.troops, VOLUNTEER_COST.troops);
        city.order = clamp(city.order - VOLUNTEER_COST.orderDrop);
        added += VOLUNTEER_COST.troops;
      }
      if (!added) return '没有可以募义从的城池。';
      addLog(state, `秘籍工具：募义从，己方城池共增兵 ${added.toLocaleString()} 人。`, 'event');
      return undefined;
    }
    case 'cast-nets': {
      const cities = Object.values(state.cities).filter((city) => city.owner === state.playerFaction && CITY_BY_ID[city.id]?.terrain === 'river');
      if (!cities.length) return '没有可以网鱼的江河城池。';
      let gained = 0;
      const actor = state.factions[state.playerFaction];
      for (let index = 0; index < cities.length; index += 1) {
        if (MAX_SAFE_GAME_VALUE - actor.food < FISH_COST.foodGain) break;
        actor.food += FISH_COST.foodGain;
        gained += FISH_COST.foodGain;
      }
      if (!gained) return '粮草已达安全上限。';
      addLog(state, `秘籍工具：江河网鱼，共得 ${gained.toLocaleString()} 粮。`, 'event');
      return undefined;
    }
    case 'host-banquets': {
      const seen = new Set<string>();
      let raised = 0;
      for (const city of Object.values(state.cities)) {
        if (city.owner !== state.playerFaction || !city.governorId || seen.has(city.governorId)) continue;
        const person = state.generals[city.governorId];
        if (!person?.alive || person.faction !== state.playerFaction || person.loyalty >= 100) continue;
        person.loyalty = clamp(person.loyalty + BANQUET_COST.loyaltyGain);
        seen.add(city.governorId);
        raised += 1;
      }
      if (!raised) return '没有可以宴请的太守。';
      addLog(state, `秘籍工具：宴请太守，${raised} 名在任太守忠诚各升 4。`, 'event');
      return undefined;
    }
    default:
      return '无法识别该秘籍。';
  }
}
function applyCheat(state: GameState, command: Extract<GameCommand, { type: 'CHEAT' }>) {
  const error = applyCheatEffect(state, command);
  if (!error) state.cheatUsed = true;
  return error;
}
const SEASONAL_GRAIN_PRICES = [1.0, 1.15, 0.85, 1.1] as const;
export function getSeasonalGrainPrice(season: GameState['season']): number {
  return SEASONAL_GRAIN_PRICES[season] ?? 1.0;
}
export function getTradeQuote(season: GameState['season'], action: 'buy-food', amount: number): { goldCost: number; foodGain: number; price: number };
export function getTradeQuote(season: GameState['season'], action: 'sell-food', amount: number): { foodCost: number; goldGain: number; price: number };
export function getTradeQuote(season: GameState['season'], action: 'buy-food' | 'sell-food', amount: number) {
  const price = getSeasonalGrainPrice(season);
  return action === 'buy-food'
    ? { goldCost: Math.ceil(amount * price * 1.08), foodGain: amount, price }
    : { foodCost: amount, goldGain: Math.floor(amount * price * 0.92), price };
}
function trainTroops(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池练兵。';
  if (city.troops <= 0) return '当前城池没有驻军，无法练兵。';
  if (city.morale >= 100) return '该城军心已达上限。';
  if (!canAfford(actor, TRAIN_TROOPS_COST.gold)) return `金钱不足，练兵整训需 ${TRAIN_TROOPS_COST.gold} 金。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= TRAIN_TROOPS_COST.gold;
  const governorDef = city.governorId ? GENERAL_BY_ID[city.governorId] : undefined;
  let warfare = governorDef ? getEffectiveGeneralStats(state, governorDef).warfare : 0;
  if (!warfare) {
    warfare = 50;
    for (const id of livingRoster(state, factionId)) {
      const def = GENERAL_BY_ID[id];
      const value = def ? getEffectiveGeneralStats(state, def).warfare : 0;
      if (value > warfare) warfare = value;
    }
  }
  const gain = clamp(Math.round(12 + warfare / 16 + actor.technology.warfare * 2), 12, 20);
  city.morale = clamp(city.morale + gain);
  addLog(state, `${CITY_BY_ID[cityId].name}大阅练兵，全军士气升至 ${Math.round(city.morale)}。`, 'economy');
  return undefined;
}
function drillCity(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池操练。';
  if (city.troops < DRILL_COST.minTroops) return `驻军不足 ${DRILL_COST.minTroops} 人，无法操练。`;
  if (city.morale >= 100) return '该城军心已达上限。';
  if (actor.food < DRILL_COST.food) return `粮草不足，操练士卒需 ${DRILL_COST.food} 粮。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.food -= DRILL_COST.food;
  city.morale = clamp(city.morale + DRILL_COST.moraleGain);
  addLog(state, `${CITY_BY_ID[cityId].name}操练士卒，军心升至 ${Math.round(city.morale)}。`, 'economy');
  return undefined;
}
function restCity(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池休整。';
  if (city.troops < REST_COST.minTroops) return `驻军不足 ${REST_COST.minTroops} 人，无法休整。`;
  if (city.morale >= 100) return '该城军心已达上限。';
  if (actor.food < REST_COST.food) return `粮草不足，休整需 ${REST_COST.food} 粮。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.food -= REST_COST.food;
  city.morale = clamp(city.morale + REST_COST.moraleGain);
  addLog(state, `${CITY_BY_ID[cityId].name}休整，军心升至 ${Math.round(city.morale)}。`, 'economy');
  return undefined;
}
function forageCity(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池征粮。';
  if (city.troops < FORAGE_MIN_TROOPS) return `驻军不足 ${FORAGE_MIN_TROOPS} 人，无法就地征粮。`;
  if (city.morale - FORAGE_MORALE_DROP < FORAGE_MIN_MORALE) return '军心过低，再征粮会涣散。';
  const yieldFood = FORAGE_YIELD[state.season];
  if (MAX_SAFE_GAME_VALUE - actor.food < yieldFood) return '国库粮草已达安全上限。';
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.food += yieldFood;
  city.morale = clamp(city.morale - FORAGE_MORALE_DROP);
  const seasonName = ['春', '夏', '秋', '冬'][state.season];
  addLog(state, `${CITY_BY_ID[cityId].name}${seasonName}季就地征粮 ${yieldFood}，军心降至 ${Math.round(city.morale)}。`, 'economy');
  return undefined;
}
function repairWall(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能修缮己方城池。';
  if (city.fort >= FORT_CAP) return '城防已达上限。';
  if (actor.gold < REPAIR_COST.gold) return `金钱不足，修缮城防需 ${REPAIR_COST.gold} 金。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= REPAIR_COST.gold;
  city.fort = Math.min(FORT_CAP, city.fort + 1);
  addLog(state, `${CITY_BY_ID[cityId].name}修缮城防，现为 ${city.fort} 级。`, 'economy');
  return undefined;
}
function borderMarket(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池开市。';
  const neighbors = CITY_BY_ID[cityId]?.neighbors ?? [];
  let partner: FactionId | null = null;
  let partnerRelation = -101;
  for (const neighborId of neighbors) {
    const owner = state.cities[neighborId]?.owner ?? null;
    if (owner === factionId) continue;
    const relation = owner ? actor.relations[owner] ?? 0 : -1;
    if (!partner || relation > partnerRelation) {
      partner = owner;
      partnerRelation = relation;
    }
  }
  if (partner === null && !neighbors.some((id) => state.cities[id]?.owner !== factionId)) return '此城不临他境，无法互市。';
  if (actor.gold < BORDER_MARKET_COST.gold) return `金钱不足，边境互市需 ${BORDER_MARKET_COST.gold} 金。`;
  const friendly = partnerRelation >= 0;
  const foodGain = friendly ? BORDER_MARKET_COST.friendlyFood : BORDER_MARKET_COST.coldFood;
  if (MAX_SAFE_GAME_VALUE - actor.food < foodGain) return '粮草已达安全库存上限。';
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= BORDER_MARKET_COST.gold;
  actor.food += foodGain;
  if (partner && partnerRelation < 0) {
    const next = Math.min(100, partnerRelation + BORDER_MARKET_COST.relationGain);
    actor.relations[partner] = next;
    const other = state.factions[partner];
    other.relations[factionId] = Math.min(100, (other.relations[factionId] ?? 0) + BORDER_MARKET_COST.relationGain);
  }
  const partnerName = partner ? factionName(partner) : '中立商旅';
  addLog(state, `${CITY_BY_ID[cityId].name}与${partnerName}边境互市，得粮 ${foodGain}。`, 'diplomacy');
  return undefined;
}
function settleRefugees(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池安置流民。';
  if (city.prosperity >= 100) return '该城繁荣已达上限。';
  if (actor.food < SETTLE_COST.food) return `粮草不足，安置流民需 ${SETTLE_COST.food} 粮。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.food -= SETTLE_COST.food;
  city.prosperity = clamp(city.prosperity + SETTLE_COST.prosperityGain, 10, 100);
  city.order = clamp(city.order + SETTLE_COST.orderGain);
  addLog(state, `${CITY_BY_ID[cityId].name}安置流民，繁荣升至 ${Math.round(city.prosperity)}%。`, 'economy');
  return undefined;
}
function presentTribute(state: GameState, factionId: FactionId) {
  const actor = state.factions[factionId];
  if (!actor) return '找不到献捷的势力。';
  if (actor.gold < TRIBUTE_COST.gold) return `金钱不足，献捷需 ${TRIBUTE_COST.gold} 金。`;
  if (MAX_SAFE_GAME_VALUE - actor.renown < TRIBUTE_COST.renown) return '声望已达安全上限。';
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= TRIBUTE_COST.gold;
  actor.renown = safeIncrease(actor.renown, TRIBUTE_COST.renown);
  addLog(state, `献捷请封，声望升至 ${actor.renown}。`, 'diplomacy');
  return undefined;
}
function buyMounts(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能为己方城池购马。';
  if (city.troops + MOUNT_COST.troops > MAX_CITY_RECRUITMENT_TROOPS) return '购马后会超过驻军上限。';
  if (actor.gold < MOUNT_COST.gold) return `金钱不足，购马需 ${MOUNT_COST.gold} 金。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= MOUNT_COST.gold;
  city.troops = safeIncrease(city.troops, MOUNT_COST.troops);
  city.morale = clamp(city.morale + MOUNT_COST.moraleGain);
  addLog(state, `${CITY_BY_ID[cityId].name}购马 ${MOUNT_COST.troops} 匹，驻军升至 ${city.troops.toLocaleString()}。`, 'economy');
  return undefined;
}
function harassBorder(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能从己方城池袭扰。';
  const neighbors = CITY_BY_ID[cityId]?.neighbors ?? [];
  let targetId: string | undefined;
  let targetMorale = -1;
  for (const neighborId of neighbors) {
    const neighbor = state.cities[neighborId];
    if (!neighbor || neighbor.owner === factionId || neighbor.owner === null) continue;
    if (neighbor.morale <= HARASS_COST.floor) continue;
    if (neighbor.morale > targetMorale) {
      targetId = neighborId;
      targetMorale = neighbor.morale;
    }
  }
  if (!targetId) return '邻境没有还能袭扰的敌军。';
  if (actor.gold < HARASS_COST.gold) return `金钱不足，袭扰需 ${HARASS_COST.gold} 金。`;
  if (MAX_SAFE_GAME_VALUE - actor.renown < HARASS_COST.renown) return '声望已达安全上限。';
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  const target = state.cities[targetId];
  actor.gold -= HARASS_COST.gold;
  actor.renown = safeIncrease(actor.renown, HARASS_COST.renown);
  target.morale = clamp(target.morale - HARASS_COST.moraleDrop, HARASS_COST.floor, 100);
  target.order = clamp(target.order - HARASS_COST.orderDrop, HARASS_COST.floor, 100);
  addLog(state, `${CITY_BY_ID[cityId].name}袭扰${CITY_BY_ID[targetId].name}，敌军心降至 ${Math.round(target.morale)}。`, 'battle');
  return undefined;
}
function dredgeCity(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  const terrain = CITY_BY_ID[cityId]?.terrain;
  if (!city || city.owner !== factionId) return '只能疏浚己方城池。';
  if (terrain !== 'river' && terrain !== 'coast') return '只有江河或沿海城池可以疏浚。';
  if (city.prosperity >= 100) return '该城繁荣已达上限。';
  if (actor.gold < DREDGE_COST.gold) return `金钱不足，疏浚河渠需 ${DREDGE_COST.gold} 金。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= DREDGE_COST.gold;
  city.prosperity = clamp(city.prosperity + DREDGE_COST.prosperityGain, 10, 100);
  city.order = clamp(city.order + DREDGE_COST.orderGain);
  addLog(state, `${CITY_BY_ID[cityId].name}疏浚河渠，繁荣升至 ${Math.round(city.prosperity)}%。`, 'economy');
  return undefined;
}
function levyLabor(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池征发徭役。';
  if (city.order - LEVY_COST.orderDrop < LEVY_COST.minOrder) return `民心将低于 ${LEVY_COST.minOrder}，不宜征发。`;
  if (MAX_SAFE_GAME_VALUE - actor.gold < LEVY_COST.goldGain) return '金钱已达安全上限。';
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  city.order = clamp(city.order - LEVY_COST.orderDrop);
  actor.gold += LEVY_COST.goldGain;
  addLog(state, `${CITY_BY_ID[cityId].name}征发徭役，得金 ${LEVY_COST.goldGain}，民心降至 ${Math.round(city.order)}。`, 'economy');
  return undefined;
}
function disbandTroops(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能遣散己方城池的驻军。';
  if (city.troops < DISBAND_COST.minTroops) return `驻军不足 ${DISBAND_COST.minTroops} 人，不能遣散。`;
  if (city.troops - DISBAND_COST.troops < 200) return '须为城池留下至少 200 守军。';
  if (MAX_SAFE_GAME_VALUE - actor.food < DISBAND_COST.foodGain) return '粮草已达安全库存上限。';
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  city.troops -= DISBAND_COST.troops;
  city.morale = clamp(city.morale + DISBAND_COST.moraleGain);
  actor.food += DISBAND_COST.foodGain;
  addLog(state, `${CITY_BY_ID[cityId].name}遣散 ${DISBAND_COST.troops} 人归农，收回 ${DISBAND_COST.foodGain} 粮。`, 'economy');
  return undefined;
}
function surveyFields(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能清丈己方城池。';
  if (city.prosperity >= 100) return '该城繁荣已达上限。';
  if (actor.gold < SURVEY_COST.gold) return `金钱不足，清丈田亩需 ${SURVEY_COST.gold} 金。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= SURVEY_COST.gold;
  city.prosperity = clamp(city.prosperity + SURVEY_COST.prosperityGain, 10, 100);
  city.order = clamp(city.order + SURVEY_COST.orderGain);
  addLog(state, `${CITY_BY_ID[cityId].name}清丈田亩，繁荣升至 ${Math.round(city.prosperity)}%。`, 'economy');
  return undefined;
}
function governCity(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能治理己方城池。';
  if (city.order >= 100) return '该城民心已达上限。';
  if (actor.gold < GOVERN_COST.gold) return `金钱不足，亲理民政需 ${GOVERN_COST.gold} 金。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= GOVERN_COST.gold;
  city.order = clamp(city.order + GOVERN_COST.orderGain);
  addLog(state, `${CITY_BY_ID[cityId].name}亲理民政，民心升至 ${Math.round(city.order)}。`, 'economy');
  return undefined;
}
function raiseDaredevils(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池募死士。';
  if (city.troops + DAREDEVIL_COST.troops > MAX_CITY_RECRUITMENT_TROOPS) return '募死士后会超过驻军上限。';
  if (city.morale - DAREDEVIL_COST.moraleDrop < DAREDEVIL_COST.minMorale) return '军心过低，不宜募死士。';
  if (actor.gold < DAREDEVIL_COST.gold || actor.food < DAREDEVIL_COST.food) {
    return `资源不足：募死士需 ${DAREDEVIL_COST.gold} 金、${DAREDEVIL_COST.food} 粮。`;
  }
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= DAREDEVIL_COST.gold;
  actor.food -= DAREDEVIL_COST.food;
  city.troops = safeIncrease(city.troops, DAREDEVIL_COST.troops);
  city.morale = clamp(city.morale - DAREDEVIL_COST.moraleDrop);
  addLog(state, `${CITY_BY_ID[cityId].name}募死士 ${DAREDEVIL_COST.troops} 人，驻军升至 ${city.troops.toLocaleString()}。`, 'economy');
  return undefined;
}
function mintCoin(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池铸钱。';
  if (city.prosperity - MINT_COST.prosperityDrop < MINT_COST.minProsperity) return `繁荣将低于 ${MINT_COST.minProsperity}%，不宜铸钱。`;
  if (MAX_SAFE_GAME_VALUE - actor.gold < MINT_COST.goldGain) return '金钱已达安全上限。';
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  city.prosperity = clamp(city.prosperity - MINT_COST.prosperityDrop, 10, 100);
  actor.gold += MINT_COST.goldGain;
  addLog(state, `${CITY_BY_ID[cityId].name}开炉铸钱，得金 ${MINT_COST.goldGain}，繁荣降至 ${Math.round(city.prosperity)}%。`, 'economy');
  return undefined;
}
function buyOxen(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能为己方城池买牛。';
  if (city.prosperity >= 100) return '该城繁荣已达上限。';
  if (actor.gold < OXEN_COST.gold) return `金钱不足，买牛需 ${OXEN_COST.gold} 金。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= OXEN_COST.gold;
  city.prosperity = clamp(city.prosperity + OXEN_COST.prosperityGain, 10, 100);
  addLog(state, `${CITY_BY_ID[cityId].name}买牛耕田，繁荣升至 ${Math.round(city.prosperity)}%。`, 'economy');
  return undefined;
}
function boilSalt(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池煮盐。';
  if (CITY_BY_ID[cityId]?.terrain !== 'coast') return '只有沿海城池可以煮盐。';
  if (actor.gold < SALT_COST.gold) return `金钱不足，煮盐需 ${SALT_COST.gold} 金。`;
  if (MAX_SAFE_GAME_VALUE - actor.food < SALT_COST.foodGain) return '粮草已达安全库存上限。';
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= SALT_COST.gold;
  actor.food += SALT_COST.foodGain;
  addLog(state, `${CITY_BY_ID[cityId].name}煮盐，得粮 ${SALT_COST.foodGain}。`, 'economy');
  return undefined;
}
function farmFields(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池屯田。';
  if (CITY_BY_ID[cityId]?.terrain !== 'plain') return '只有平原城池可以屯田。';
  if (actor.gold < FARM_COST.gold) return `金钱不足，屯田需 ${FARM_COST.gold} 金。`;
  if (MAX_SAFE_GAME_VALUE - actor.food < FARM_COST.foodGain) return '粮草已达安全库存上限。';
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= FARM_COST.gold;
  actor.food += FARM_COST.foodGain;
  addLog(state, `${CITY_BY_ID[cityId].name}屯田，得粮 ${FARM_COST.foodGain}。`, 'economy');
  return undefined;
}
function gatherHerbs(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池采药。';
  if (CITY_BY_ID[cityId]?.terrain !== 'mountain') return '只有山地城池可以采药。';
  if (city.troops < HERB_COST.minTroops) return `驻军不足 ${HERB_COST.minTroops} 人，无人采药。`;
  if (city.morale >= 100) return '该城军心已达上限。';
  if (actor.gold < HERB_COST.gold) return `金钱不足，采药需 ${HERB_COST.gold} 金。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= HERB_COST.gold;
  city.morale = clamp(city.morale + HERB_COST.moraleGain);
  addLog(state, `${CITY_BY_ID[cityId].name}采药，军心升至 ${Math.round(city.morale)}。`, 'economy');
  return undefined;
}
function lightBeacon(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池设烽。';
  if (CITY_BY_ID[cityId]?.terrain !== 'pass') return '只有关隘城池可以设烽。';
  if (city.troops < BEACON_COST.minTroops) return `驻军不足 ${BEACON_COST.minTroops} 人，无人守烽。`;
  if (city.order >= 100 && city.morale >= 100) return '民心与军心都已达上限。';
  if (actor.gold < BEACON_COST.gold) return `金钱不足，设烽需 ${BEACON_COST.gold} 金。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= BEACON_COST.gold;
  city.order = clamp(city.order + BEACON_COST.orderGain);
  city.morale = clamp(city.morale + BEACON_COST.moraleGain);
  addLog(state, `${CITY_BY_ID[cityId].name}设烽，民心升至 ${Math.round(city.order)}，军心升至 ${Math.round(city.morale)}。`, 'economy');
  return undefined;
}
function sellGrain(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池粜粮。';
  if (actor.food < GRAIN_SALE.food) return `粮草不足，粜粮需 ${GRAIN_SALE.food} 粮。`;
  if (MAX_SAFE_GAME_VALUE - actor.gold < GRAIN_SALE.goldGain) return '金钱已达安全上限。';
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.food -= GRAIN_SALE.food;
  actor.gold += GRAIN_SALE.goldGain;
  addLog(state, `${CITY_BY_ID[cityId].name}粜粮，售出 ${GRAIN_SALE.food} 粮，得金 ${GRAIN_SALE.goldGain}。`, 'economy');
  return undefined;
}
function drillArchery(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池习射。';
  if (city.troops < ARCHERY_COST.minTroops) return `驻军不足 ${ARCHERY_COST.minTroops} 人，无法习射。`;
  if (city.morale >= 100) return '该城军心已达上限。';
  if (actor.gold < ARCHERY_COST.gold || actor.food < ARCHERY_COST.food) {
    return `资源不足：习射需 ${ARCHERY_COST.gold} 金、${ARCHERY_COST.food} 粮。`;
  }
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= ARCHERY_COST.gold;
  actor.food -= ARCHERY_COST.food;
  city.morale = clamp(city.morale + ARCHERY_COST.moraleGain);
  addLog(state, `${CITY_BY_ID[cityId].name}习射，军心升至 ${Math.round(city.morale)}。`, 'economy');
  return undefined;
}
function courtesyGovernor(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能礼遇己方城池的太守。';
  if (!city.governorId || !Object.hasOwn(state.generals, city.governorId)) return '该城没有太守，无从礼遇。';
  const person = state.generals[city.governorId];
  if (!person.alive || person.faction !== factionId) return '太守不在任上。';
  if (person.loyalty >= 100) return '太守忠诚已满。';
  if (actor.gold < COURTESY_COST.gold) return `金钱不足，礼遇太守需 ${COURTESY_COST.gold} 金。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= COURTESY_COST.gold;
  person.loyalty = clamp(person.loyalty + COURTESY_COST.loyaltyGain);
  const name = GENERAL_BY_ID[city.governorId]?.name ?? '太守';
  addLog(state, `${CITY_BY_ID[cityId].name}礼遇太守${name}，忠诚升至 ${Math.round(person.loyalty)}。`, 'economy');
  return undefined;
}
function improveWards(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能兴修己方城池。';
  if (city.development >= DEVELOP_CAP) return '该城发展已达上限。';
  if (actor.gold < DEVELOP_COST.gold) return `金钱不足，兴修需 ${DEVELOP_COST.gold} 金。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= DEVELOP_COST.gold;
  city.development = Math.min(DEVELOP_CAP, city.development + 1);
  addLog(state, `${CITY_BY_ID[cityId].name}兴修里巷，发展升至 ${city.development}。`, 'economy');
  return undefined;
}
function collectTariff(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池征商税。';
  if (city.prosperity < TARIFF_COST.minProsperity) return `繁荣不足 ${TARIFF_COST.minProsperity}，商税无着。`;
  if (city.order - TARIFF_COST.orderDrop < TARIFF_COST.minOrder) return `民心将低于 ${TARIFF_COST.minOrder}，不宜征商税。`;
  if (MAX_SAFE_GAME_VALUE - actor.gold < TARIFF_COST.goldGain) return '金钱已达安全上限。';
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  city.order = clamp(city.order - TARIFF_COST.orderDrop);
  actor.gold += TARIFF_COST.goldGain;
  addLog(state, `${CITY_BY_ID[cityId].name}征商税，得金 ${TARIFF_COST.goldGain}，民心降至 ${Math.round(city.order)}。`, 'economy');
  return undefined;
}
function stageHunt(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池校猎。';
  if (city.troops < HUNT_COST.minTroops) return `驻军不足 ${HUNT_COST.minTroops} 人，无法校猎。`;
  if (city.morale >= 100 && city.order >= 100) return '军心与民心都已达上限。';
  if (actor.food < HUNT_COST.food) return `粮草不足，校猎需 ${HUNT_COST.food} 粮。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.food -= HUNT_COST.food;
  city.morale = clamp(city.morale + HUNT_COST.moraleGain);
  city.order = clamp(city.order + HUNT_COST.orderGain);
  addLog(state, `${CITY_BY_ID[cityId].name}校猎，军心升至 ${Math.round(city.morale)}，民心升至 ${Math.round(city.order)}。`, 'economy');
  return undefined;
}
function raiseVolunteers(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池募义从。';
  if (city.troops + VOLUNTEER_COST.troops > MAX_CITY_RECRUITMENT_TROOPS) return '募义从后会超过驻军上限。';
  if (city.order - VOLUNTEER_COST.orderDrop < VOLUNTEER_COST.minOrder) return `民心将低于 ${VOLUNTEER_COST.minOrder}，不宜募义从。`;
  if (actor.gold < VOLUNTEER_COST.gold) return `金钱不足，募义从需 ${VOLUNTEER_COST.gold} 金。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= VOLUNTEER_COST.gold;
  city.troops = safeIncrease(city.troops, VOLUNTEER_COST.troops);
  city.order = clamp(city.order - VOLUNTEER_COST.orderDrop);
  addLog(state, `${CITY_BY_ID[cityId].name}募义从 ${VOLUNTEER_COST.troops} 人，驻军升至 ${city.troops.toLocaleString()}，民心降至 ${Math.round(city.order)}。`, 'economy');
  return undefined;
}
function castNet(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池网鱼。';
  if (CITY_BY_ID[cityId]?.terrain !== 'river') return '只有江河城池可以网鱼。';
  if (actor.gold < FISH_COST.gold) return `金钱不足，网鱼需 ${FISH_COST.gold} 金。`;
  if (MAX_SAFE_GAME_VALUE - actor.food < FISH_COST.foodGain) return '粮草已达安全库存上限。';
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= FISH_COST.gold;
  actor.food += FISH_COST.foodGain;
  addLog(state, `${CITY_BY_ID[cityId].name}网鱼，得粮 ${FISH_COST.foodGain}。`, 'economy');
  return undefined;
}
function hostBanquet(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能宴请己方城池的太守。';
  if (!city.governorId || !Object.hasOwn(state.generals, city.governorId)) return '该城没有太守，无从宴请。';
  const person = state.generals[city.governorId];
  if (!person.alive || person.faction !== factionId) return '太守不在任上。';
  if (person.loyalty >= 100) return '太守忠诚已满。';
  if (actor.food < BANQUET_COST.food) return `粮草不足，宴请太守需 ${BANQUET_COST.food} 粮。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.food -= BANQUET_COST.food;
  person.loyalty = clamp(person.loyalty + BANQUET_COST.loyaltyGain);
  const name = GENERAL_BY_ID[city.governorId]?.name ?? '太守';
  addLog(state, `${CITY_BY_ID[cityId].name}宴请太守${name}，忠诚升至 ${Math.round(person.loyalty)}。`, 'economy');
  return undefined;
}
function feastCity(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池犒军。';
  if (city.troops < FEAST_COST.minTroops) return `驻军不足 ${FEAST_COST.minTroops} 人，无需犒军。`;
  if (city.morale >= 100) return '该城军心已达上限。';
  if (actor.gold < FEAST_COST.gold || actor.food < FEAST_COST.food) {
    return `资源不足：犒赏三军需 ${FEAST_COST.gold} 金、${FEAST_COST.food} 粮。`;
  }
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= FEAST_COST.gold;
  actor.food -= FEAST_COST.food;
  city.morale = clamp(city.morale + FEAST_COST.moraleGain);
  addLog(state, `${CITY_BY_ID[cityId].name}犒赏三军，军心升至 ${Math.round(city.morale)}。`, 'economy');
  return undefined;
}
function triageCity(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能抚恤己方城池。';
  if (city.troops < TRIAGE_COST.minTroops) return `驻军不足 ${TRIAGE_COST.minTroops} 人，没有伤兵可抚。`;
  if (city.morale >= TRIAGE_COST.maxMorale) return '军心尚可，不必抚恤。';
  if (actor.gold < TRIAGE_COST.gold || actor.food < TRIAGE_COST.food) {
    return `资源不足：抚恤伤兵需 ${TRIAGE_COST.gold} 金、${TRIAGE_COST.food} 粮。`;
  }
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= TRIAGE_COST.gold;
  actor.food -= TRIAGE_COST.food;
  city.morale = clamp(city.morale + TRIAGE_COST.moraleGain);
  city.order = clamp(city.order + TRIAGE_COST.orderGain);
  addLog(state, `${CITY_BY_ID[cityId].name}抚恤伤兵，军心升至 ${Math.round(city.morale)}，民心升至 ${Math.round(city.order)}。`, 'economy');
  return undefined;
}
function stockGranary(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池入仓。';
  const stored = city.granary ?? 0;
  if (stored >= GRANARY_CAP) return '义仓已经装满。';
  const deposit = Math.min(GRANARY_DEPOSIT, GRANARY_CAP - stored);
  if (actor.food < deposit + GRANARY_RESERVE) return `须留下 ${GRANARY_RESERVE} 粮周转，眼下不够入仓 ${deposit} 粮。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.food -= deposit;
  city.granary = stored + deposit;
  addLog(state, `${CITY_BY_ID[cityId].name}入仓 ${deposit} 粮，义仓现有 ${city.granary} 粮。`, 'economy');
  return undefined;
}
function withdrawGranary(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能从己方城池出仓。';
  const stored = city.granary ?? 0;
  if (stored <= 0) return '义仓是空的。';
  if (MAX_SAFE_GAME_VALUE - actor.food < stored) return '国库粮草已达安全上限。';
  actor.food += stored;
  delete city.granary;
  addLog(state, `${CITY_BY_ID[cityId].name}出仓 ${stored} 粮，义仓已空。`, 'economy');
  return undefined;
}
function storedFood(cities: readonly CityState[]) {
  let total = 0;
  for (const city of cities) if (city.granary) total += city.granary;
  return total;
}
function drawGranary(cities: CityState[], amount: number) {
  let remaining = amount;
  for (const city of cities) {
    const stored = city.granary ?? 0;
    if (stored <= 0 || remaining <= 0) continue;
    const used = Math.min(stored, remaining);
    remaining -= used;
    if (stored === used) delete city.granary;
    else city.granary = stored - used;
  }
}
function scoutCity(state: GameState, fromId: string, targetId: string, factionId: FactionId) {
  if (typeof fromId !== 'string' || typeof targetId !== 'string' || !Object.hasOwn(state.cities, fromId) || !Object.hasOwn(state.cities, targetId)) {
    return '找不到斥候的出发城或目标城。';
  }
  const source = state.cities[fromId];
  const target = state.cities[targetId];
  if (source.owner !== factionId) return '斥候只能从己方城池出发。';
  if (target.owner === factionId) return '无需侦察己方城池。';
  if (!CITY_BY_ID[fromId].neighbors.includes(targetId)) return '只能侦察相邻城池。';
  if (getActiveScout(state, factionId, targetId)) return '此城探报尚未过期。';
  const actor = state.factions[factionId];
  if (!canAfford(actor, SCOUT_GOLD_COST)) return `金钱不足，遣斥候需 ${SCOUT_GOLD_COST} 金。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= SCOUT_GOLD_COST;
  const untilTurn = state.turn + SCOUT_DURATION;
  state.scouts = [...(state.scouts ?? []), { cityId: targetId, factionId, untilTurn }];
  addLog(state, `自${CITY_BY_ID[fromId].name}遣斥候潜入${CITY_BY_ID[targetId].name}，探报至第 ${untilTurn} 回合，期间攻取该城战力 +8%。`, 'battle');
  return undefined;
}
function applyTaxPolicy(state: GameState, factionId: FactionId, policy: TaxPolicy, free: boolean) {
  if (policy !== 'light' && policy !== 'standard' && policy !== 'heavy') return '请选择有效的赋税。';
  const actor = state.factions[factionId];
  const current = actor.taxPolicy ?? 'standard';
  if (current === policy) return `当前已是${TAX_POLICIES[policy].name}。`;
  if (!free && !spendAction(state, factionId)) return '本回合行动点不足。';
  if (policy === 'standard') delete actor.taxPolicy;
  else actor.taxPolicy = policy;
  addLog(state, free
    ? `秘籍工具：赋税改为${TAX_POLICIES[policy].name}（${TAX_POLICIES[policy].summary}）。`
    : `颁布${TAX_POLICIES[policy].name}：${TAX_POLICIES[policy].summary}。`, free ? 'event' : 'economy');
  return undefined;
}
function tradeSupplies(state: GameState, action: 'buy-food' | 'sell-food', amount: number, factionId: FactionId) {
  if (action !== 'buy-food' && action !== 'sell-food') return '请选择有效的粮食交易方式。';
  if (!Number.isSafeInteger(amount) || amount < 100 || amount > TRADE_AMOUNT_LIMIT || amount % 100 !== 0) {
    return `交易数量须为 100 至 ${TRADE_AMOUNT_LIMIT.toLocaleString()} 的整百数。`;
  }
  const actor = state.factions[factionId];
  if (action === 'buy-food') {
    const { goldCost, foodGain } = getTradeQuote(state.season, 'buy-food', amount);
    if (actor.gold < goldCost) return `金钱不足，购入 ${amount.toLocaleString()} 粮需 ${goldCost.toLocaleString()} 金。`;
    if (MAX_SAFE_GAME_VALUE - actor.food < foodGain) return '粮草已达安全库存上限。';
    actor.gold -= goldCost;
    actor.food = safeIncrease(actor.food, foodGain);
    addLog(state, `粮商贸易：以 ${goldCost.toLocaleString()} 金购入 ${foodGain.toLocaleString()} 粮草。`, 'economy');
    return undefined;
  }
  const { foodCost, goldGain } = getTradeQuote(state.season, 'sell-food', amount);
  if (actor.food < foodCost) return `粮草不足，出售需 ${foodCost.toLocaleString()} 粮。`;
  if (MAX_SAFE_GAME_VALUE - actor.gold < goldGain) return '金钱已达安全库存上限。';
  actor.food -= foodCost;
  actor.gold = safeIncrease(actor.gold, goldGain);
  addLog(state, `粮商贸易：出售 ${foodCost.toLocaleString()} 粮草，收入 ${goldGain.toLocaleString()} 金。`, 'economy');
  return undefined;
}
export function estimateStratagemSuccess(
  state: Readonly<GameState>,
  _fromId: string,
  targetId: string,
  kind: StratagemKind,
  commanderId: string,
) {
  const target = state.cities[targetId];
  const cmdDef = GENERAL_BY_ID[commanderId];
  const defGovernor = target?.governorId ? GENERAL_BY_ID[target.governorId] : undefined;
  const cmdStrategy = cmdDef ? getEffectiveGeneralStats(state, cmdDef).strategy : 55;
  const defStrategy = defGovernor ? getEffectiveGeneralStats(state, defGovernor).strategy : 42;
  const adminTech = state.factions[state.playerFaction]?.technology.administration ?? 0;
  const fort = target?.fort ?? 1;
  const base = kind === 'rumor' ? 56 : kind === 'fire' ? 52 : 58;
  const seasonBonus = kind === 'fire' && (state.season === 2 || state.season === 3) ? 8 : 0;
  const citadelPenalty = target?.specialty === 'citadel' ? 18 : 0;
  const taipingBonus = getGeneralTreasure(state, commanderId)?.id === 'taiping' ? 10 : 0;
  return clamp(Math.round(base + (cmdStrategy - defStrategy) * 0.45 + adminTech * 6 - fort * 4 + seasonBonus - citadelPenalty + taipingBonus), 15, 95);
}
export function estimatePersuadeSuccess(state: Readonly<GameState>, generalId: string) {
  let bestCharisma = 50;
  let hasYuxi = false;
  for (const id of livingRoster(state, state.playerFaction)) {
    const def = GENERAL_BY_ID[id];
    const charisma = def ? getEffectiveGeneralStats(state, def).charisma : 0;
    if (charisma > bestCharisma) bestCharisma = charisma;
    if (state.generals[id]?.treasureId === 'yuxi') hasYuxi = true;
  }
  const loyalty = state.generals[generalId]?.loyalty ?? 60;
  const renownBonus = Math.min(12, Math.round((state.factions[state.playerFaction]?.renown ?? 0) / 15));
  return clamp(Math.round(42 + (bestCharisma - loyalty) * 0.65 + renownBonus + (hasYuxi ? 15 : 0)), 15, hasYuxi ? 95 : 90);
}
function patrolCity(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池巡查。';
  if (city.order >= 100 && city.morale >= 100) return '该城民心与士气均已满值。';
  if (!canAfford(actor, PATROL_COST.gold)) return `金钱不足，巡查安民需 ${PATROL_COST.gold} 金。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= PATROL_COST.gold;
  const governorDef = city.governorId ? GENERAL_BY_ID[city.governorId] : undefined;
  let charisma = governorDef ? getEffectiveGeneralStats(state, governorDef).charisma : 0;
  if (!charisma) {
    charisma = 50;
    for (const id of livingRoster(state, factionId)) {
      const def = GENERAL_BY_ID[id];
      const value = def ? getEffectiveGeneralStats(state, def).charisma : 0;
      if (value > charisma) charisma = value;
    }
  }
  const orderGain = clamp(Math.round(8 + charisma / 14 + actor.technology.administration * 2), 8, 16);
  const moraleGain = clamp(Math.round(4 + charisma / 24), 4, 8);
  city.order = clamp(city.order + orderGain);
  city.morale = clamp(city.morale + moraleGain);
  addLog(state, `${CITY_BY_ID[cityId].name}巡查安民，民心升至 ${Math.round(city.order)}，士气升至 ${Math.round(city.morale)}。`, 'economy');
  return undefined;
}
function relieveCity(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能赈济己方城池。';
  if (city.order >= 100) return '该城民心已达上限。';
  if (actor.food < RELIEF_COST.food) return `粮草不足，开仓赈济需 ${RELIEF_COST.food} 粮。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.food -= RELIEF_COST.food;
  const governorDef = city.governorId ? GENERAL_BY_ID[city.governorId] : undefined;
  let governance = governorDef ? getEffectiveGeneralStats(state, governorDef).governance : 0;
  if (!governance) {
    governance = 50;
    for (const id of livingRoster(state, factionId)) {
      const def = GENERAL_BY_ID[id];
      const value = def ? getEffectiveGeneralStats(state, def).governance : 0;
      if (value > governance) governance = value;
    }
  }
  const orderGain = clamp(Math.round(14 + governance / 12 + actor.technology.administration * 2), 14, 24);
  city.order = clamp(city.order + orderGain);
  city.prosperity = clamp(city.prosperity + 1.2, 10, 100);
  addLog(state, `${CITY_BY_ID[cityId].name}开仓赈济，民心升至 ${Math.round(city.order)}。`, 'economy');
  return undefined;
}
function musterCity(state: GameState, cityId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  if (!city || city.owner !== factionId) return '只能在己方城池戒严。';
  if (getActiveMuster(state, factionId, cityId)) return '此城戒严尚未解除。';
  const actor = state.factions[factionId];
  if (!canAfford(actor, MUSTER_GOLD_COST)) return `金钱不足，戒严整备需 ${MUSTER_GOLD_COST} 金。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= MUSTER_GOLD_COST;
  const untilTurn = state.turn + MUSTER_DURATION;
  state.musters = [...(state.musters ?? []), { cityId, factionId, untilTurn }];
  addLog(state, `${CITY_BY_ID[cityId].name}戒严整备，至第 ${untilTurn} 回合守城战力 +12%。`, 'battle');
  return undefined;
}
function executeStratagem(
  state: GameState,
  fromId: string,
  targetId: string,
  kind: StratagemKind,
  commanderId: string,
  factionId: FactionId,
) {
  if (kind !== 'rumor' && kind !== 'fire' && kind !== 'raid') return '请选择有效的计略。';
  if (typeof fromId !== 'string' || typeof targetId !== 'string'
    || !Object.hasOwn(state.cities, fromId) || !Object.hasOwn(state.cities, targetId)) return '找不到目标城池。';
  const from = state.cities[fromId];
  const target = state.cities[targetId];
  const actor = state.factions[factionId];
  if (!from || from.owner !== factionId) return '只能从己方城池派出计略。';
  if (!CITY_BY_ID[fromId].neighbors.includes(targetId)) return '只能对相邻城池施展计略。';
  if (!target || target.owner === factionId) return '不能对己方城池施展敌对计略。';
  if (target.owner && hasPact(state, factionId, target.owner)) return '目标势力受盟约或停战保护，不可施计。';
  const eligible = livingRoster(state, factionId);
  if (!eligible.length) return '当前没有可用武将执行计略。';
  if (!commanderId || !eligible.includes(commanderId) || !GENERAL_BY_ID[commanderId]) return '所选武将当前不可出谋。';
  const cost = STRATAGEM_COSTS[kind];
  if (!canAfford(actor, cost.gold)) return `金钱不足，${cost.name}需 ${cost.gold} 金。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= cost.gold;
  const commanderName = GENERAL_BY_ID[commanderId].name;
  const targetName = CITY_BY_ID[targetId].name;
  if (target.owner) {
    const other = state.factions[target.owner];
    actor.relations[target.owner] = clamp((actor.relations[target.owner] ?? 0) - 6, -100, 100);
    other.relations[factionId] = clamp((other.relations[factionId] ?? 0) - 6, -100, 100);
  }
  const chance = estimateStratagemSuccess(state, fromId, targetId, kind, commanderId);
  if (nextRandom(state) * 100 >= chance) {
    addLog(state, `${commanderName}对${targetName}施展${cost.name}未果。`, 'battle');
    return undefined;
  }
  if (kind === 'rumor') {
    const orderDrop = 14 + Math.round(nextRandom(state) * 8);
    const moraleDrop = 10 + Math.round(nextRandom(state) * 6);
    target.order = clamp(target.order - orderDrop);
    target.morale = clamp(target.morale - moraleDrop);
    if (target.governorId && state.generals[target.governorId] && !hasActiveSwornSibling(state, target.governorId)) {
      const loyaltyDrop = 8 + Math.round(nextRandom(state) * 7);
      state.generals[target.governorId].loyalty = clamp(state.generals[target.governorId].loyalty - loyaltyDrop, 10, 100);
    }
    addLog(state, `${commanderName}对${targetName}施展流言计，敌城民心与士气大降。`, 'battle');
  } else if (kind === 'fire') {
    const rate = 0.1 + nextRandom(state) * 0.08;
    const maxBurn = Math.max(0, target.troops - 50);
    const burned = Math.min(maxBurn, Math.max(Math.min(100, maxBurn), Math.round(target.troops * rate)));
    target.troops -= burned;
    target.siege = Math.min(MAX_SIEGE_PRESSURE, target.siege + 1) as CityState['siege'];
    addLog(state, `${commanderName}火攻${targetName}，焚毁敌军 ${burned.toLocaleString()} 人。`, 'battle');
  } else {
    target.morale = clamp(target.morale - 12);
    target.siege = Math.min(MAX_SIEGE_PRESSURE, target.siege + 1) as CityState['siege'];
    let foodLost = 0;
    if (target.owner && state.factions[target.owner] && target.specialty !== 'granary') {
      foodLost = Math.min(state.factions[target.owner].food, 120 + Math.round(nextRandom(state) * 120));
      state.factions[target.owner].food -= foodLost;
    }
    addLog(state, `${commanderName}夜袭${targetName}，敌军士气受挫${foodLost > 0 ? `且损粮 ${foodLost}` : target.specialty === 'granary' ? '（敌军军屯大仓防备严密，粮草未损）' : ''}。`, 'battle');
  }
  return undefined;
}
function absorbCityFacility(state: GameState, cityId: string, specialty: CitySpecialty, factionId: FactionId) {
  if (typeof specialty !== 'string' || !Object.hasOwn(CITY_SPECIALTIES, specialty)) return '请选择有效的督府建制。';
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  if (!city || city.owner !== factionId) return '只能在己方城池合建督府。';
  if (city.specialty) return `该城已建有「${CITY_SPECIALTIES[city.specialty].name}」。`;
  const spec = CITY_SPECIALTIES[specialty];
  if (city.buildings[spec.building] < 3) return `需先将${BUILDING_COSTS[spec.building].name}升至 3 级。`;
  if (!canAfford(actor, spec.gold, spec.food)) {
    return `资源不足：合建${spec.name}需要 ${spec.gold} 金${spec.food ? `、${spec.food} 粮` : ''}。`;
  }
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= spec.gold;
  actor.food -= spec.food;
  city.specialty = specialty;
  city.development = Math.min(6, city.development + 1);
  city.prosperity = Math.min(100, city.prosperity + 6);
  addLog(state, `${CITY_BY_ID[cityId].name}吸收合并设施建成「${spec.name}」督府，城池底蕴大增。`, 'economy');
  return undefined;
}
function researchPukTrait(state: GameState, trait: string, factionId: FactionId) {
  if (typeof trait !== 'string' || !PUK_TRAIT_BY_ID.has(trait)) return '请选择有效的秘传特技。';
  const actor = state.factions[factionId];
  const def = PUK_TRAIT_BY_ID.get(trait)!;
  const unlocked = actor.unlockedTraits ?? [];
  if (unlocked.includes(trait)) return `秘传特技「${trait}」已研究完毕。`;
  const maxTech = Math.max(actor.technology.logistics, actor.technology.warfare, actor.technology.administration);
  if (actor.renown < def.renownRequired && maxTech < 2) {
    return `声望需达 ${def.renownRequired}（或任一科技达 2 级）方可研习秘传「${trait}」。`;
  }
  if (!canAfford(actor, def.goldCost)) return `金钱不足，研习秘传「${trait}」需 ${def.goldCost} 金。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= def.goldCost;
  actor.unlockedTraits = [...unlocked, trait];
  addLog(state, `${factionName(factionId)}研习秘传兵法成功，解锁特技「${trait}」。`, 'economy');
  return undefined;
}
function grantGeneralTrait(state: GameState, generalId: string, trait: string, factionId: FactionId) {
  if (typeof trait !== 'string' || !PUK_TRAIT_BY_ID.has(trait)) return '请选择有效的秘传特技。';
  if (typeof generalId !== 'string' || !Object.hasOwn(state.generals, generalId) || !Object.hasOwn(GENERAL_BY_ID, generalId)) return '找不到该武将。';
  const person = state.generals[generalId];
  const def = GENERAL_BY_ID[generalId];
  const actor = state.factions[factionId];
  if (!person.alive || person.faction !== factionId || person.capturedBy || !actor.roster.includes(generalId)) return '只能向我方在阵武将授印特技。';
  if (!(actor.unlockedTraits ?? []).includes(trait)) return `尚未研习解锁秘传特技「${trait}」。`;
  if (def.traits.includes(trait) || person.customTrait === trait) return `${def.name}已掌握「${trait}」特技。`;
  if (!canAfford(actor, GRANT_TRAIT_COST)) return `金钱不足，授印特技需 ${GRANT_TRAIT_COST} 金。`;
  actor.gold -= GRANT_TRAIT_COST;
  person.customTrait = trait;
  person.loyalty = clamp(person.loyalty + 5);
  addLog(state, `授印秘传「${trait}」予${def.name}，其统御才略更进一步。`, 'economy');
  return undefined;
}
function trainGeneral(state: GameState, generalId: string, stat: GeneralStatKey, factionId: FactionId) {
  if (typeof stat !== 'string' || !Object.hasOwn(GENERAL_STAT_LABELS, stat)) return '请选择要历练的能力属性。';
  if (typeof generalId !== 'string' || !Object.hasOwn(state.generals, generalId) || !Object.hasOwn(GENERAL_BY_ID, generalId)) return '找不到该武将。';
  const person = state.generals[generalId];
  const def = GENERAL_BY_ID[generalId];
  const actor = state.factions[factionId];
  if (!person.alive || person.faction !== factionId || person.capturedBy || !actor.roster.includes(generalId)) return '只能历练我方在阵武将。';
  const effective = getTrainedGeneralStats(state, def);
  if (effective[stat] >= 100) return `${def.name}的${GENERAL_STAT_LABELS[stat]}已达百点极境。`;
  if (!canAfford(actor, TRAIN_GENERAL_COST)) return `金钱不足，武将历练需 ${TRAIN_GENERAL_COST} 金。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= TRAIN_GENERAL_COST;
  const gain = Math.min(3, 100 - effective[stat]);
  person.statBonuses = { ...(person.statBonuses ?? {}), [stat]: (person.statBonuses?.[stat] ?? 0) + gain };
  person.loyalty = clamp(person.loyalty + 4);
  addLog(state, `${def.name}闭门历练，${GENERAL_STAT_LABELS[stat]}提升至 ${effective[stat] + gain}。`, 'economy');
  return undefined;
}
function rewardGeneral(state: GameState, generalId: string, factionId: FactionId) {
  if (typeof generalId !== 'string' || !Object.hasOwn(state.generals, generalId) || !Object.hasOwn(GENERAL_BY_ID, generalId)) return '找不到该武将。';
  const person = state.generals[generalId];
  const actor = state.factions[factionId];
  if (!person.alive || person.faction !== factionId || person.capturedBy || !actor.roster.includes(generalId)) return '只能褒奖我方在阵武将。';
  if (person.loyalty >= 100 && person.injury <= 0) return '该武将忠诚已满且无伤势。';
  if (!canAfford(actor, REWARD_GENERAL_COST)) return `金钱不足，褒奖武将需 ${REWARD_GENERAL_COST} 金。`;
  actor.gold -= REWARD_GENERAL_COST;
  person.loyalty = clamp(person.loyalty + 12);
  person.injury = clamp(person.injury - 12);
  addLog(state, `褒奖${GENERAL_BY_ID[generalId].name}，忠诚升至 ${person.loyalty}${person.injury === 0 ? '，伤势已愈' : ''}。`, 'economy');
  return undefined;
}
function persuadePrisoner(state: GameState, generalId: string, factionId: FactionId) {
  if (typeof generalId !== 'string' || !Object.hasOwn(state.generals, generalId) || !Object.hasOwn(GENERAL_BY_ID, generalId)) return '该武将并非我方俘虏。';
  const prisoner = state.generals[generalId];
  const definition = GENERAL_BY_ID[generalId];
  const actor = state.factions[factionId];
  if (!prisoner.alive || prisoner.capturedBy !== factionId) return '该武将并非我方俘虏。';
  if (actor.roster.some((id) => GENERAL_BY_ID[id]?.name === definition.name)) return '同名武将已经在我方名册中。';
  if (!canAfford(actor, PERSUADE_PRISONER_COST)) return `金钱不足，劝降需 ${PERSUADE_PRISONER_COST} 金。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= PERSUADE_PRISONER_COST;
  const chance = estimatePersuadeSuccess(state, generalId);
  if (nextRandom(state) * 100 < chance) {
    clearGovernorship(state, generalId);
    if (prisoner.faction && prisoner.faction !== factionId) {
      state.factions[prisoner.faction].roster = state.factions[prisoner.faction].roster.filter((id) => id !== generalId);
    }
    actor.roster.push(generalId);
    prisoner.faction = factionId;
    prisoner.capturedBy = null;
    prisoner.loyalty = clamp(prisoner.loyalty + 10, 62, 85);
    addLog(state, `${definition.name}感念礼遇，诚心归降我方。`, 'event');
  } else {
    prisoner.loyalty = clamp(prisoner.loyalty - 8, 15, 100);
    addLog(state, `劝降${definition.name}未果，其忠于旧主之心已有动摇。`, 'diplomacy');
  }
  return undefined;
}
function releasePrisoner(state: GameState, generalId: string, factionId: FactionId) {
  if (typeof generalId !== 'string' || !Object.hasOwn(state.generals, generalId) || !Object.hasOwn(GENERAL_BY_ID, generalId)) return '该武将并非我方俘虏。';
  const prisoner = state.generals[generalId];
  const definition = GENERAL_BY_ID[generalId];
  if (!prisoner || !definition || !prisoner.alive || prisoner.capturedBy !== factionId) return '该武将并非我方俘虏。';
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  if (prisoner.treasureId) {
    state.factions[factionId].treasury = [...new Set([...(state.factions[factionId].treasury ?? []), prisoner.treasureId])];
    delete prisoner.treasureId;
  }
  clearGovernorship(state, generalId);
  const formerFaction = prisoner.faction;
  if (formerFaction) state.factions[formerFaction].roster = state.factions[formerFaction].roster.filter((id) => id !== generalId);
  prisoner.faction = null;
  prisoner.capturedBy = null;
  prisoner.loyalty = 42;
  addLog(state, `我方释放了${definition.name}。`, 'diplomacy');
  return undefined;
}
function moveTroops(state: GameState, fromId: string, toId: string, amount: number, factionId: FactionId) {
  if (typeof fromId !== 'string' || typeof toId !== 'string') return '调兵路线两端都必须是己方城池。';
  const from = state.cities[fromId];
  const to = state.cities[toId];
  if (!from || !to || from.owner !== factionId || to.owner !== factionId) return '调兵路线两端都必须是己方城池。';
  if (!CITY_BY_ID[fromId].neighbors.includes(toId)) return '两座城池并不相邻。';
  if (!Number.isInteger(amount) || amount < 100 || amount > from.troops - 100) return '至少留下 100 名守军，并选择有效的调兵数量。';
  const destinationCapacity = MAX_SAFE_GAME_VALUE - to.troops;
  if (destinationCapacity < 100) return '目标城池可接收的兵力不足 100 人。';
  if (amount > destinationCapacity) return '目标城池无法容纳这支调动部队。';
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  from.troops -= amount;
  to.troops = safeIncrease(to.troops, amount);
  to.morale = clamp(to.morale + 2);
  addLog(state, `${amount.toLocaleString()} 名士卒由${CITY_BY_ID[fromId].name}调往${CITY_BY_ID[toId].name}。`, 'system');
  return undefined;
}
function doDiplomacy(state: GameState, target: FactionId, offer: 'improve' | 'alliance' | 'ceasefire' | 'break') {
  if (typeof target !== 'string' || !FACTION_IDS.includes(target)) return '无法与该势力交涉。';
  if (!['improve', 'alliance', 'ceasefire', 'break'].includes(offer)) return '无法识别该外交提议。';
  if (!spendAction(state, state.playerFaction)) return '本回合行动点不足。';
  const error = resolveOffer(state, state.playerFaction, target, offer);
  if (error) state.factions[state.playerFaction].actionPoints += 1;
  return error;
}
function doDiplomacyExchange(
  state: GameState,
  target: FactionId,
  action: 'gift-gold' | 'gift-food' | 'request-food' | 'ransom-prisoner',
  prisonerId?: string,
  swapPrisonerId?: string,
) {
  if (typeof target !== 'string' || !FACTION_IDS.includes(target) || target === state.playerFaction) return '无法与该势力进行军资战俘交换。';
  const actor = state.factions[state.playerFaction];
  const other = state.factions[target];
  if (!actor?.active || !other?.active || cityCount(state, target) === 0) return '该势力已失去全部城池，无法交涉。';
  const targetName = factionName(target);
  if (action === 'gift-gold') {
    if (actor.gold < DIPLOMACY_EXCHANGE_COSTS.giftGold) return `金钱不足，赠金需要 ${DIPLOMACY_EXCHANGE_COSTS.giftGold} 金。`;
    actor.gold -= DIPLOMACY_EXCHANGE_COSTS.giftGold;
    other.gold = safeIncrease(other.gold, DIPLOMACY_EXCHANGE_COSTS.giftGold);
    actor.relations[target] = clamp((actor.relations[target] ?? 0) + 16, -MAX_DIPLOMATIC_RELATION, MAX_DIPLOMATIC_RELATION);
    other.relations[state.playerFaction] = clamp((other.relations[state.playerFaction] ?? 0) + 12, -MAX_DIPLOMATIC_RELATION, MAX_DIPLOMATIC_RELATION);
    actor.renown = safeIncrease(actor.renown, 6);
    addLog(state, `我方致赠 ${DIPLOMACY_EXCHANGE_COSTS.giftGold} 金予${targetName}，双方情谊升温。`, 'diplomacy');
    return undefined;
  }
  if (action === 'gift-food') {
    if (actor.food < DIPLOMACY_EXCHANGE_COSTS.giftFood) return `粮草不足，赠粮需要 ${DIPLOMACY_EXCHANGE_COSTS.giftFood} 粮。`;
    actor.food -= DIPLOMACY_EXCHANGE_COSTS.giftFood;
    other.food = safeIncrease(other.food, DIPLOMACY_EXCHANGE_COSTS.giftFood);
    actor.relations[target] = clamp((actor.relations[target] ?? 0) + 16, -MAX_DIPLOMATIC_RELATION, MAX_DIPLOMATIC_RELATION);
    other.relations[state.playerFaction] = clamp((other.relations[state.playerFaction] ?? 0) + 12, -MAX_DIPLOMATIC_RELATION, MAX_DIPLOMATIC_RELATION);
    actor.renown = safeIncrease(actor.renown, 6);
    addLog(state, `我方调拨 ${DIPLOMACY_EXCHANGE_COSTS.giftFood} 粮草相助${targetName}，诸侯赞誉有加。`, 'diplomacy');
    return undefined;
  }
  if (action === 'request-food') {
    const reception = other.relations[state.playerFaction] ?? -20;
    if (!hasPact(state, state.playerFaction, target, 'alliance') && reception < 45) {
      return '须缔结盟约或对方态度达到 45 方可求援借粮。';
    }
    if (cityCount(state, target) < 2 || other.food < 1200) return `${targetName}自身余粮有限，难以为援。`;
    if (!spendAction(state, state.playerFaction)) return '本回合行动点不足。';
    const transferred = Math.min(DIPLOMACY_EXCHANGE_COSTS.requestFood, MAX_SAFE_GAME_VALUE - actor.food);
    other.food -= DIPLOMACY_EXCHANGE_COSTS.requestFood;
    actor.food = safeIncrease(actor.food, transferred);
    actor.relations[target] = clamp((actor.relations[target] ?? 0) - 10, -MAX_DIPLOMATIC_RELATION, MAX_DIPLOMATIC_RELATION);
    other.relations[state.playerFaction] = clamp(reception - 10, -MAX_DIPLOMATIC_RELATION, MAX_DIPLOMATIC_RELATION);
    addLog(state, `${targetName}应允求援，拨付 ${transferred.toLocaleString()} 粮草支应我军。`, 'diplomacy');
    return undefined;
  }
  if (action === 'ransom-prisoner') {
    if (typeof prisonerId !== 'string' || !Object.hasOwn(state.generals, prisonerId)) return '请选择要赎回或交换的我方被俘武将。';
    const prisoner = state.generals[prisonerId];
    if (!prisoner.alive || prisoner.faction !== state.playerFaction || prisoner.capturedBy !== target) {
      return '该武将并未被对方关押。';
    }
    const prisonerName = GENERAL_BY_ID[prisonerId]?.name ?? '武将';
    if (swapPrisonerId) {
      if (typeof swapPrisonerId !== 'string' || !Object.hasOwn(state.generals, swapPrisonerId)) return '找不到可用于交换的敌方俘虏。';
      const swapOfficer = state.generals[swapPrisonerId];
      if (!swapOfficer.alive || swapOfficer.faction !== target || swapOfficer.capturedBy !== state.playerFaction) {
        return '所选交换战俘并未在我方阵营关押或并非对方部属。';
      }
      prisoner.capturedBy = null;
      prisoner.loyalty = clamp(prisoner.loyalty + 8);
      swapOfficer.capturedBy = null;
      swapOfficer.loyalty = clamp(swapOfficer.loyalty + 8);
      actor.relations[target] = clamp((actor.relations[target] ?? 0) + 8, -MAX_DIPLOMATIC_RELATION, MAX_DIPLOMATIC_RELATION);
      other.relations[state.playerFaction] = clamp((other.relations[state.playerFaction] ?? 0) + 8, -MAX_DIPLOMATIC_RELATION, MAX_DIPLOMATIC_RELATION);
      addLog(state, `双方于阵前互换战俘：我方迎回${prisonerName}，放还${GENERAL_BY_ID[swapPrisonerId]?.name ?? '敌将'}。`, 'diplomacy');
      return undefined;
    }
    if (actor.gold < DIPLOMACY_EXCHANGE_COSTS.ransomGold) return `金钱不足，赎回将领需 ${DIPLOMACY_EXCHANGE_COSTS.ransomGold} 金。`;
    actor.gold -= DIPLOMACY_EXCHANGE_COSTS.ransomGold;
    other.gold = safeIncrease(other.gold, DIPLOMACY_EXCHANGE_COSTS.ransomGold);
    prisoner.capturedBy = null;
    prisoner.loyalty = clamp(prisoner.loyalty + 6);
    addLog(state, `我方出资 ${DIPLOMACY_EXCHANGE_COSTS.ransomGold} 金，自${targetName}赎回${prisonerName}归建。`, 'diplomacy');
    return undefined;
  }
  return '无法识别该交换项。';
}
function doDiplomacyDebate(
  state: GameState,
  target: FactionId,
  envoyId: string,
  goal: 'alliance' | 'ceasefire',
  cards: [DebateCard, DebateCard, DebateCard],
) {
  if (typeof target !== 'string' || !FACTION_IDS.includes(target) || target === state.playerFaction) return '无法与该势力舌战。';
  if (goal !== 'alliance' && goal !== 'ceasefire') return '请选择有效的舌战交涉目标。';
  const actor = state.factions[state.playerFaction];
  const other = state.factions[target];
  if (!actor?.active || !other?.active || cityCount(state, target) === 0) return '该势力已失去全部城池，无法交涉。';
  if (hasPact(state, state.playerFaction, target, goal)) return '该约定已经生效。';
  const eligible = livingRoster(state, state.playerFaction);
  if (typeof envoyId !== 'string' || !eligible.includes(envoyId) || !GENERAL_BY_ID[envoyId]) return '所选使节当前不可出使。';
  if (!Array.isArray(cards) || cards.length !== 3 || cards.some((card) => !Object.hasOwn(DEBATE_CARDS, card))) {
    return '请编排三合话术卡。';
  }
  const reception = other.relations[state.playerFaction] ?? -20;
  if (goal === 'alliance' && reception < -10) return '敌意尚深（对方态度需达 −10 以上），难借舌战强成盟约。';
  if (goal === 'ceasefire' && reception < -60) return '血仇太深，对方拒接使节入帐。';
  if (actor.gold < DIPLOMACY_EXCHANGE_COSTS.debateGold) return `盘缠不足，遣使舌战需 ${DIPLOMACY_EXCHANGE_COSTS.debateGold} 金。`;
  if (!spendAction(state, state.playerFaction)) return '本回合行动点不足。';
  actor.gold -= DIPLOMACY_EXCHANGE_COSTS.debateGold;

  const envoyDef = GENERAL_BY_ID[envoyId];
  const envoyStats = getEffectiveGeneralStats(state, envoyDef);
  const playerBase = envoyStats.strategy * 0.65 + envoyStats.charisma * 0.35;

  let rivalDef = undefined as ReturnType<typeof getGeneral>;
  let rivalBase = 55;
  for (const id of livingRoster(state, target)) {
    const candidate = GENERAL_BY_ID[id];
    if (!candidate) continue;
    const stats = getEffectiveGeneralStats(state, candidate);
    const score = stats.strategy * 0.65 + stats.charisma * 0.35;
    if (!rivalDef || score > rivalBase) {
      rivalDef = candidate;
      rivalBase = score;
    }
  }

  const deck: readonly DebateCard[] = ['logic', 'passion', 'interest'];
  let playerWins = 0;
  for (let round = 0; round < 3; round += 1) {
    const playerCard = cards[round];
    const rivalCard = deck[Math.min(2, Math.floor(nextRandom(state) * deck.length))];
    const counterBonus = DEBATE_CARDS[playerCard].beats === rivalCard
      ? 18
      : DEBATE_CARDS[rivalCard].beats === playerCard ? -18 : 0;
    const playerScore = playerBase + counterBonus + (nextRandom(state) - 0.5) * 14;
    const rivalScore = rivalBase + (nextRandom(state) - 0.5) * 14;
    if (playerScore >= rivalScore) playerWins += 1;
  }

  const targetName = factionName(target);
  const rivalName = rivalDef?.name ?? `${targetName}谋士`;
  if (playerWins >= 2) {
    actor.treaties[target] = [...new Set([...(actor.treaties[target] ?? []), goal])];
    other.treaties[state.playerFaction] = [...new Set([...(other.treaties[state.playerFaction] ?? []), goal])];
    actor.relations[target] = clamp((actor.relations[target] ?? 0) + 20, -100, 100);
    other.relations[state.playerFaction] = clamp(reception + 20, -100, 100);
    actor.renown = safeIncrease(actor.renown, 22);
    addLog(state, `${envoyDef.name}舌战${rivalName}（${playerWins}:${3 - playerWins} 胜），${targetName}叹服并缔结${goal === 'alliance' ? '盟约' : '停战'}！`, 'diplomacy');
  } else {
    actor.relations[target] = clamp((actor.relations[target] ?? 0) - 4, -100, 100);
    addLog(state, `${envoyDef.name}出使${targetName}与${rivalName}舌战惜败（${playerWins}:${3 - playerWins}），未竟其功。`, 'diplomacy');
  }
  return undefined;
}

function doDiplomacyCoalition(state: GameState, target: FactionId) {
  const actorFaction = state.playerFaction;
  if (typeof target !== 'string' || !FACTION_IDS.includes(target) || target === actorFaction) return '请选择有效讨伐目标。';
  const actor = state.factions[actorFaction];
  const targetFaction = state.factions[target];
  if (!actor?.active || !targetFaction?.active || cityCount(state, target) === 0) return '目标势力当前不在战局之中。';
  if (hasPact(state, actorFaction, target)) return '双方尚存盟约或停战约定，请先解约再发讨伐檄文。';
  if (actor.renown < 200 && (!actor.imperialRank || actor.imperialRank === 'prefect')) {
    return '声望需达 200 或受封州牧以上方可传檄讨伐。';
  }
  if (!canAfford(actor, COALITION_CRUSADE_COST)) return `金钱不足，传檄讨伐需 ${COALITION_CRUSADE_COST} 金。`;
  if (!spendAction(state, actorFaction)) return '本回合军令已用完。';
  actor.gold -= COALITION_CRUSADE_COST;
  for (const otherId of FACTION_IDS) {
    if (otherId === actorFaction || otherId === target || !state.factions[otherId]?.active) continue;
    const other = state.factions[otherId];
    other.relations[target] = clamp((other.relations[target] ?? 0) - 28, -100, 100);
    targetFaction.relations[otherId] = clamp((targetFaction.relations[otherId] ?? 0) - 28, -100, 100);
    if (other.treaties[target]?.includes('ceasefire')) {
      other.treaties[target] = other.treaties[target]!.filter((t) => t !== 'ceasefire');
    }
    if (targetFaction.treaties[otherId]?.includes('ceasefire')) {
      targetFaction.treaties[otherId] = targetFaction.treaties[otherId]!.filter((t) => t !== 'ceasefire');
    }
    actor.relations[otherId] = clamp((actor.relations[otherId] ?? 0) + 14, -100, 100);
    other.relations[actorFaction] = clamp((other.relations[actorFaction] ?? 0) + 14, -100, 100);
  }
  for (const city of ownedCities(state, target)) {
    city.morale = clamp(city.morale - 10, 15, 100);
    const hasHostileNeighbor = CITY_BY_ID[city.id].neighbors.some((nid) => {
      const owner = state.cities[nid]?.owner;
      return owner && owner !== target && !hasPact(state, owner, target);
    });
    if (hasHostileNeighbor) city.siege = Math.min(MAX_SIEGE_PRESSURE, city.siege + 1) as CityState['siege'];
  }
  actor.renown = safeIncrease(actor.renown, 24);
  addLog(state, `${factionName(actorFaction)}传檄天下合纵讨伐${factionName(target)}，群雄震动！`, 'diplomacy');
  return undefined;
}

export function getScenarioObjectiveProgress(state: GameState) {
  const scenario = SCENARIO_BY_ID.get(state.scenarioId);
  const requiredCityIds = scenario?.requiredVictoryCities ?? [];
  const controlledCityIds = requiredCityIds.filter((cityId) => state.cities[cityId]?.owner === state.playerFaction);
  return {
    requiredCityIds,
    controlledCityIds,
    complete: requiredCityIds.length > 0 && controlledCityIds.length === requiredCityIds.length,
  };
}

function checkOutcome(state: GameState) {
  if (state.outcome) return;
  const count = cityCount(state, state.playerFaction);
  if (count === 0) {
    state.outcome = 'defeat';
    state.phase = 'ended';
    addLog(state, '势力失去最后一座城池，本局战役告终。', 'event');
  } else if (count === CITIES.length || getScenarioObjectiveProgress(state).complete) {
    state.outcome = 'victory';
    state.phase = 'ended';
    addLog(state, count === CITIES.length ? '天下归一，群雄逐鹿终见归宿。' : `掌控了剧本要求的关键城池，${state.scenarioName}目标达成。`, 'event');
  } else if (state.challengeGoal && state.turn - state.challengeGoal.startTurn >= state.challengeGoal.maxTurns) {
    state.outcome = 'defeat';
    state.phase = 'ended';
    addLog(state, `战帖「${state.challengeGoal.title}」期限已届，未能如期破局。`, 'event');
  }
  if (state.outcome && state.pendingEvent) resolveHistoricalEventByDefault(state);
}
function settleEconomy(state: GameState, factionId: FactionId) {
  const faction = state.factions[factionId];
  if (!faction.active) return;
  const cities = ownedCities(state, factionId);
  if (!cities.length) return;
  const economy = calculateFactionEconomy(state, factionId, cities);
  for (const city of cities) {
    const governor = city.governorId ? GENERAL_BY_ID[city.governorId] : undefined;
    const governorEffects = getOfficerTraitEffects(state, governor?.id);
    const governance = governor ? getEffectiveGovernance(state, governor, governorEffects) : 40;
    const campaignOrderRecovery = (state.campaignEffects ?? []).reduce((sum, effect) =>
      effect.kind === 'order-recovery' && effect.factionId === factionId && effect.cityIds.includes(city.id)
        ? sum + effect.amount
        : sum, 0);
    const academyOrderBonus = city.specialty === 'academy_hall' ? 2.5 : 0;
    const academyMoraleBonus = city.specialty === 'academy_hall' ? 1.5 : 0;
    const mintProsperityBonus = city.specialty === 'mint' ? 1.2 : 0;
    const shanhaiBonus = getGeneralTreasure(state, governor?.id)?.id === 'shanhai' ? 1.0 : 0;
    city.order = clamp(city.order + (governor ? 1.5 + governance / 90 + governorEffects.orderRecovery : 0.7) + city.buildings.academy + campaignOrderRecovery + academyOrderBonus);
    city.morale = clamp(city.morale + (governor ? 1.1 + governorEffects.cityMoraleRecovery : 0.55) + academyMoraleBonus);
    if (governor && state.generals[governor.id]) state.generals[governor.id].loyalty = clamp(state.generals[governor.id].loyalty + 1);
    city.prosperity = clamp(city.prosperity + 0.25 + city.order / 250 + mintProsperityBonus + shanhaiBonus, 10, 100);
    const taxOrder = faction.taxPolicy ? TAX_POLICIES[faction.taxPolicy].orderDelta : 0;
    if (taxOrder) city.order = clamp(city.order + taxOrder);
  }
  const hasYuxi = faction.treasury?.includes('yuxi') || faction.roster.some((id) => state.generals[id]?.treasureId === 'yuxi');
  if (hasYuxi) faction.renown = safeIncrease(faction.renown, 18);
  if (economy.netFood < 0) {
    const drawn = Math.min(storedFood(cities), Math.max(0, -economy.netFood - faction.food));
    if (drawn > 0) drawGranary(cities, drawn);
  }
  faction.gold = economy.projectedGold;
  faction.food = economy.projectedFood;
  if (economy.wouldStarve) {
    for (const city of cities) { city.morale = clamp(city.morale - 12); city.order = clamp(city.order - 7); }
    addLog(state, `${factionName(factionId)}军粮不足，军心与治安下滑。`, 'event');
  }
}
function isProtected(state: GameState, attacker: FactionId, defender: FactionId) {
  return hasPact(state, attacker, defender, 'alliance') || hasPact(state, attacker, defender, 'ceasefire');
}
function autoResolveForAI(state: GameState, sourceId: string, targetId: string, amount: number, commanderId: string, faction: FactionId) {
  const battle = prepareBattle(state, sourceId, targetId, amount, commanderId, faction);
  if (typeof battle === 'string') return false;
  beginBattle(state, battle);
  runAutoBattle(state, battle);
  return true;
}

function chooseAIDiplomacyProposal(state: GameState, factionId: FactionId) {
  const actor = state.factions[factionId];
  const factionsWithCities = new Set<FactionId>();
  for (const city of CITIES) {
    const owner = state.cities[city.id]?.owner;
    if (owner) factionsWithCities.add(owner);
  }
  const candidates = FACTION_IDS.filter((targetId) => targetId !== factionId
    && state.factions[targetId]?.active
    && factionsWithCities.has(targetId)
    && !hasPact(state, factionId, targetId))
    .map((targetId) => ({
      targetId,
      relation: actor.relations[targetId] ?? -20,
      targetRelation: state.factions[targetId].relations[factionId] ?? -20,
    }))
    .sort((a, b) => (b.relation + b.targetRelation) - (a.relation + a.targetRelation));

  if (actor.gold >= 260) {
    const alliance = candidates.find(({ targetId, targetRelation }) => targetRelation >= 5
      && getDiplomacyAcceptanceChance(state, factionId, targetId, 'alliance', targetRelation) >= AUTOMATED_ALLIANCE_ACCEPTANCE_THRESHOLD);
    if (alliance) return { targetId: alliance.targetId, offer: 'alliance' as const };
  }

  if (actor.gold >= 120) {
    const improve = candidates.find(({ relation, targetRelation }) =>
      relation >= -45 && targetRelation >= -45 && (relation < 75 || targetRelation < 75));
    if (improve) return { targetId: improve.targetId, offer: 'improve' as const };
  }
  return undefined;
}

export function getAIConstructionPlan(state: GameState, factionId: FactionId) {
  return getAIConstructionPlanForOwnedCities(state, factionId, ownedCities(state, factionId));
}

function getAIConstructionPlanForOwnedCities(state: GameState, factionId: FactionId, owned: CityState[]) {
  const faction = state.factions[factionId];
  if (!faction || !owned.length) return undefined;

  const totalTroops = safeTroopTotal(owned);
  const seasonalUpkeep = Math.max(20, Math.ceil(totalTroops * (0.024 - faction.technology.logistics * 0.003)));
  const foodReserveTarget = Math.max(500, seasonalUpkeep * 2);
  const temperament = FACTION_BY_ID.get(factionId)?.temperament ?? 'cautious';
  const isFrontier = (city: CityState) => CITY_BY_ID[city.id].neighbors.some((neighborId) => {
    const neighbor = state.cities[neighborId];
    return neighbor.owner && neighbor.owner !== factionId && state.factions[neighbor.owner]?.active
      && !isProtected(state, factionId, neighbor.owner);
  });
  const leastBuiltCity = (candidates: CityState[], building: CityBuilding) => {
    let best: CityState | undefined;
    for (const city of candidates) {
      if (!(city.buildings[building] < 3)) continue;
      if (!best || city.buildings[building] < best.buildings[building]
        || (city.buildings[building] === best.buildings[building] && city.prosperity < best.prosperity)) {
        best = city;
      }
    }
    return best;
  };

  if (faction.food < foodReserveTarget) {
    const city = leastBuiltCity(owned, 'farm');
    if (city) return { cityId: city.id, building: 'farm' as const };
  }

  if (temperament === 'cautious') {
    let city: CityState | undefined;
    for (const candidate of owned) {
      if (!isFrontier(candidate) || candidate.fort >= 5 || candidate.buildings.wall >= 3) continue;
      if (!city || candidate.fort < city.fort
        || (candidate.fort === city.fort && candidate.troops < city.troops)) city = candidate;
    }
    if (city) return { cityId: city.id, building: 'wall' as const };
  }

  if (temperament === 'ambitious' || temperament === 'unyielding') {
    let city: CityState | undefined;
    for (const candidate of owned) {
      if (!isFrontier(candidate) || !(candidate.buildings.barracks < 3)) continue;
      if (!city || candidate.buildings.barracks < city.buildings.barracks
        || (candidate.buildings.barracks === city.buildings.barracks && candidate.prosperity < city.prosperity)) {
        city = candidate;
      }
    }
    if (city) {
      const foodCost = BUILDING_COSTS.barracks.food * (city.buildings.barracks + 1);
      if (faction.food >= foodReserveTarget + foodCost) return { cityId: city.id, building: 'barracks' as const };
    }
  }

  const marketCity = leastBuiltCity(owned, 'market');
  if (marketCity) return { cityId: marketCity.id, building: 'market' as const };
  const farmCity = leastBuiltCity(owned, 'farm');
  return farmCity ? { cityId: farmCity.id, building: 'farm' as const } : undefined;
}

function aiTakeTurn(state: GameState, factionId: FactionId) {
  const actor = state.factions[factionId];
  if (!actor?.active) return;
  // Domestic actions do not change ownership. Resolved battles refresh this list.
  let owned = ownedCities(state, factionId);
  if (!owned.length) return;
  const temperament = FACTION_BY_ID.get(factionId)?.temperament ?? 'cautious';
  const baseAttackThreshold = state.difficulty === 'story' ? 1.08 : state.difficulty === 'veteran' ? 0.67 : 0.82;
  const attackThreshold = baseAttackThreshold + AI_ATTACK_THRESHOLD_ADJUSTMENT[temperament];
  actor.actionPoints = ACTIONS_PER_TURN;
  let diplomacyAttempted = false;
  let guard = 0;
  while (actor.actionPoints > 0 && guard < ACTIONS_PER_TURN && !state.outcome) {
    guard += 1;
    let best: { source: CityState; target: CityState; amount: number } | undefined;
    let bestTargetStrength = Number.POSITIVE_INFINITY;
    for (const source of owned) {
      const amount = Math.min(source.troops - 200, Math.round(source.troops * 0.66 / 100) * 100);
      if (amount < 650) continue;
      for (const targetId of CITY_BY_ID[source.id].neighbors) {
        const target = state.cities[targetId];
        if (target.owner === factionId || (target.owner && isProtected(state, factionId, target.owner))) continue;
        if (amount < target.troops * attackThreshold) continue;
        const targetStrength = target.troops + target.fort * 90;
        if (targetStrength < bestTargetStrength) {
          best = { source, target, amount };
          bestTargetStrength = targetStrength;
        }
      }
    }
    if (best) {
      const commanderId = getCommander(state, factionId);
      actor.actionPoints -= 1;
      if (autoResolveForAI(state, best.source.id, best.target.id, best.amount, commanderId, factionId)) {
        owned = ownedCities(state, factionId);
        continue;
      }
      actor.actionPoints += 1;
    }
    let city = owned[0];
    for (let index = 1; index < owned.length; index += 1) {
      if (owned[index].troops < city.troops) city = owned[index];
    }
    const favorsCeasefire = temperament === 'cautious' || temperament === 'diplomatic';
    if (favorsCeasefire && !diplomacyAttempted && actor.gold >= 330) {
      let weakBorder: { source: CityState; target: CityState } | undefined;
      let bestReception = Number.NEGATIVE_INFINITY;
      let bestForceRatio = Number.NEGATIVE_INFINITY;
      for (const source of owned) {
        for (const targetId of CITY_BY_ID[source.id].neighbors) {
          const target = state.cities[targetId];
          const targetFaction = target.owner;
          if (!targetFaction || targetFaction === factionId || !state.factions[targetFaction]?.active
            || hasPact(state, factionId, targetFaction) || source.troops < 500) continue;
          const reception = state.factions[targetFaction].relations[factionId] ?? -20;
          if (reception < 5 || target.troops < Math.max(1200, source.troops * 1.5)) continue;
          const forceRatio = target.troops / source.troops;
          if (reception > bestReception || (reception === bestReception && forceRatio > bestForceRatio)) {
            weakBorder = { source, target };
            bestReception = reception;
            bestForceRatio = forceRatio;
          }
        }
      }
      const targetFaction = weakBorder?.target.owner;
      if (targetFaction) {
        const reception = state.factions[targetFaction].relations[factionId] ?? -20;
        const offer = 'ceasefire';
        const acceptance = getDiplomacyAcceptanceChance(state, factionId, targetFaction, offer, reception);
        if (acceptance >= 60) {
          diplomacyAttempted = true;
          if (spendAction(state, factionId)) {
            const error = resolveOffer(state, factionId, targetFaction, offer);
            if (error) actor.actionPoints += 1;
            else continue;
          }
        }
      }
    }
    if (temperament === 'diplomatic' && !diplomacyAttempted) {
      const proposal = chooseAIDiplomacyProposal(state, factionId);
      if (proposal) {
        diplomacyAttempted = true;
        if (spendAction(state, factionId)) {
          const error = resolveOffer(state, factionId, proposal.targetId, proposal.offer);
          if (error) actor.actionPoints += 1;
          else continue;
        }
      }
    }
    const rosterTarget = Math.max(2, Math.ceil(owned.length / 2));
    if (city && actor.roster.length < rosterTarget && actor.gold >= GENERAL_RECRUIT_COST.gold) {
      const recruitableGeneral = getMostCharismaticAvailableGeneral(state);
      if (recruitableGeneral && !recruitGeneral(state, city.id, recruitableGeneral.id, factionId)) continue;
    }
    let availableGovernor: string | undefined;
    let bestGovernance = Number.NEGATIVE_INFINITY;
    for (const generalId of livingRoster(state, factionId)) {
      if (state.generals[generalId].governorCityId) continue;
      const governance = getEffectiveGovernance(state, GENERAL_BY_ID[generalId]);
      if (governance > bestGovernance) {
        availableGovernor = generalId;
        bestGovernance = governance;
      }
    }
    if (availableGovernor) {
      const vacantCity = getHighestGoldIncomeCity(state, owned.filter((ownedCity) => !ownedCity.governorId));
      if (vacantCity && !appointGovernor(state, vacantCity.id, availableGovernor, factionId)) continue;
    }

    const construction = getAIConstructionPlanForOwnedCities(state, factionId, owned);
    const buildingCity = construction ? state.cities[construction.cityId] : undefined;
    const preferredBuilding = construction?.building;
    const buildingCost = buildingCity && preferredBuilding
      ? BUILDING_COSTS[preferredBuilding].gold * (buildingCity.buildings[preferredBuilding] + 1)
      : 0;
    const buildingFoodCost = buildingCity && preferredBuilding
      ? BUILDING_COSTS[preferredBuilding].food * (buildingCity.buildings[preferredBuilding] + 1)
      : 0;
    const reserveGold = Math.min(180, Math.max(0, actor.gold - 1));
    if (buildingCity && preferredBuilding && actor.gold - buildingCost >= reserveGold
      && actor.food >= buildingFoodCost
      && !doDevelop(state, buildingCity.id, preferredBuilding, factionId)) continue;

    if (city) {
      const availableCapacity = Math.min(
        TROOP_RECRUIT_COST.amount,
        MAX_CITY_RECRUITMENT_TROOPS - city.troops,
        MAX_SAFE_GAME_VALUE - city.troops,
      );
      let amount = Math.floor(availableCapacity / 100) * 100;
      let cost = { gold: 0, food: 0 };
      while (amount >= 100) {
        cost = getRecruitTroopCost(state, city.id, amount);
        if (actor.gold >= cost.gold && actor.food >= cost.food) break;
        amount -= 100;
      }
      if (amount >= 100) {
        actor.gold -= cost.gold;
        actor.food -= cost.food;
        city.troops = safeIncrease(city.troops, amount);
        actor.actionPoints -= 1;
        continue;
      }
    }

    if (city && actor.technology.warfare < 3) {
      const researchCost = 480 + actor.technology.warfare * 360;
      if (actor.gold >= researchCost && !doResearch(state, 'warfare', factionId)) continue;
    }
    actor.actionPoints = 0;
  }
  actor.actionPoints = 0;
}
function createHistoricalEvent(state: GameState, scenario: ScenarioDefinition, title: string): PendingHistoricalEvent {
  const profile = HISTORICAL_EVENT_PROFILES_BY_TITLE[title] ?? DEFAULT_HISTORICAL_EVENT_PROFILE;
  return {
    id: `${scenario.id}:${state.year}:${state.eventIndex}`,
    title,
    description: profile.description || `${title}的局势传来新报。各方皆在调整国策，请选择${factionName(state.playerFaction)}的应对方略。`,
    year: state.year,
    choices: profile.choices.map((choice) => ({ ...choice })),
    ...(profile.id === 'standard' ? {} : { outcomeProfile: profile.id }),
  };
}

function searchTreasure(state: GameState, cityId: string, searcherId: string, factionId: FactionId) {
  if (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId)) return '找不到该城池。';
  if (typeof searcherId !== 'string' || !Object.hasOwn(state.generals, searcherId) || !Object.hasOwn(GENERAL_BY_ID, searcherId)) return '请选择寻访武将。';
  const city = state.cities[cityId];
  const actor = state.factions[factionId];
  const searcher = state.generals[searcherId];
  if (!city || city.owner !== factionId) return '只能在己方城池寻访名宝。';
  if (!searcher.alive || searcher.faction !== factionId || searcher.capturedBy || !actor.roster.includes(searcherId)) return '所选武将当前不可外出寻访。';
  if (!canAfford(actor, SEARCH_TREASURE_COST)) return `金钱不足，寻访名宝需 ${SEARCH_TREASURE_COST} 金。`;
  const claimed = new Set<string>();
  for (const fac of Object.values(state.factions)) {
    for (const tid of fac.treasury ?? []) claimed.add(tid);
  }
  for (const g of Object.values(state.generals)) {
    if (g.treasureId) claimed.add(g.treasureId);
  }
  const available = TREASURES.filter((item) => !claimed.has(item.id));
  if (!available.length) return '天下十二传世名宝均已现世归主。';
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= SEARCH_TREASURE_COST;
  const searcherDef = GENERAL_BY_ID[searcherId];
  const chance = clamp(Math.round(45 + getEffectiveGeneralStats(state, searcherDef).charisma * 0.4 + city.prosperity * 0.15), 35, 95);
  if (nextRandom(state) * 100 >= chance) {
    addLog(state, `${searcherDef.name}在${CITY_BY_ID[cityId].name}四方寻访，暂未觅得神兵重宝。`, 'economy');
    return undefined;
  }
  const found = available[Math.min(available.length - 1, Math.floor(nextRandom(state) * available.length))];
  actor.treasury = [...(actor.treasury ?? []), found.id];
  addLog(state, `${searcherDef.name}在${CITY_BY_ID[cityId].name}访得传世名宝「${found.name}」，已收入国库！`, 'event');
  return undefined;
}
function bestowTreasure(state: GameState, generalId: string, treasureId: string | null, factionId: FactionId) {
  if (typeof generalId !== 'string' || !Object.hasOwn(state.generals, generalId) || !Object.hasOwn(GENERAL_BY_ID, generalId)) return '找不到该武将。';
  const person = state.generals[generalId];
  const actor = state.factions[factionId];
  const def = GENERAL_BY_ID[generalId];
  if (!person.alive || person.faction !== factionId || person.capturedBy || !actor.roster.includes(generalId)) return '只能向我方在阵武将赏赐或收回名宝。';
  if (treasureId === null) {
    if (!person.treasureId) return `${def.name}当前未佩带名宝。`;
    const previous = person.treasureId;
    actor.treasury = [...new Set([...(actor.treasury ?? []), previous])];
    delete person.treasureId;
    addLog(state, `自${def.name}收回名宝「${TREASURE_BY_ID[previous]?.name ?? previous}」入库。`, 'economy');
    return undefined;
  }
  if (typeof treasureId !== 'string' || !Object.hasOwn(TREASURE_BY_ID, treasureId)) return '请选择有效的传世名宝。';
  if (!(actor.treasury ?? []).includes(treasureId)) return '国库中没有该件名宝。';
  actor.treasury = (actor.treasury ?? []).filter((id) => id !== treasureId);
  if (person.treasureId) actor.treasury = [...actor.treasury, person.treasureId];
  person.treasureId = treasureId;
  person.loyalty = clamp(person.loyalty + 8);
  addLog(state, `赏赐「${TREASURE_BY_ID[treasureId].name}」予${def.name}，忠诚提升至 ${person.loyalty}。`, 'economy');
  return undefined;
}
function formSwornBrotherhood(state: GameState, generalId: string, partnerId: string, factionId: FactionId) {
  if (typeof generalId !== 'string' || typeof partnerId !== 'string'
    || !Object.hasOwn(state.generals, generalId) || !Object.hasOwn(state.generals, partnerId)
    || !Object.hasOwn(GENERAL_BY_ID, generalId) || !Object.hasOwn(GENERAL_BY_ID, partnerId)) return '找不到指定的结义武将。';
  if (generalId === partnerId) return '不能与同一位武将结义。';
  const first = state.generals[generalId];
  const second = state.generals[partnerId];
  const actor = state.factions[factionId];
  if (!first.alive || first.faction !== factionId || first.capturedBy || !actor.roster.includes(generalId)
    || !second.alive || second.faction !== factionId || second.capturedBy || !actor.roster.includes(partnerId)) {
    return '结义双方均须为我方在阵武将。';
  }
  if (first.swornId || second.swornId) return '其中已有武将立下金兰之誓，不可重复结义。';
  if (!canAfford(actor, SWORN_OATH_COST)) return `金钱不足，桃园结义大典需 ${SWORN_OATH_COST} 金。`;
  if (!spendAction(state, factionId)) return '本回合行动点不足。';
  actor.gold -= SWORN_OATH_COST;
  first.swornId = partnerId;
  second.swornId = generalId;
  first.loyalty = 100;
  second.loyalty = 100;
  actor.renown = safeIncrease(actor.renown, 16);
  addLog(state, `${GENERAL_BY_ID[generalId].name}与${GENERAL_BY_ID[partnerId].name}焚香结为异姓兄弟，忠义一心！`, 'event');
  return undefined;
}
function promoteImperialRank(state: GameState, factionId: FactionId) {
  const actor = state.factions[factionId];
  const nextRank = getNextImperialRank(state, factionId);
  if (!nextRank) return '当前城池数或声望尚不足以晋封新爵位。';
  const prevMaxActions = getFactionMaxActions(actor);
  actor.imperialRank = nextRank;
  const info = IMPERIAL_RANKS[nextRank];
  const bonusActions = Math.max(0, info.maxActions - prevMaxActions);
  if (bonusActions > 0) actor.actionPoints += bonusActions;
  actor.renown = safeIncrease(actor.renown, 30);
  addLog(state, `${factionName(factionId)}功业彪炳，受封「${info.name}」（每季军令上限 ${info.maxActions} 点，岁俸 +${info.goldBonus} 金）。`, 'event');
  return undefined;
}
function deployCustomGeneral(state: GameState, general: CustomGeneralDefinition, factionId: FactionId) {
  if (!isValidCustomGeneral(general)) return '自建武将设定无效或与史实名将重名。';
  const existing = state.customGenerals ?? [];
  if (existing.length >= MAX_CUSTOM_GENERALS) return '本局自建武将已达 8 位上限。';
  const actor = state.factions[factionId];
  if (existing.some((item) => item.id === general.id || item.name === general.name)
    || actor.roster.some((id) => GENERAL_BY_ID[id]?.name === general.name)) {
    return `自建武将「${general.name}」或该编号已在本局之中。`;
  }
  const cloneDef = structuredClone(general);
  registerRuntimeCustomGenerals([cloneDef]);
  state.customGenerals = [...existing, cloneDef];
  state.generals[cloneDef.id] = { ...initialGeneralState(cloneDef.id), faction: factionId, loyalty: 100, alive: true };
  actor.roster.push(cloneDef.id);
  addLog(state, `自建名将「${cloneDef.name}」怀策入仕，正式效命${factionName(factionId)}！`, 'event');
  return undefined;
}
function upsertDecreeEffect(state: GameState, effect: CampaignEffect) {
  const existing = (state.campaignEffects ?? []).filter((item) => item.sourceEventId !== effect.sourceEventId);
  while (existing.length >= 64) existing.shift();
  existing.push(effect);
  state.campaignEffects = existing;
}
function issueImperialDecree(state: GameState, decree: DecreeKind, factionId: FactionId, free: boolean) {
  if (typeof decree !== 'string' || !Object.hasOwn(DECREE_DEFS, decree)) return '无法识别该朝堂诏令。';
  const actor = state.factions[factionId];
  const owned = ownedCities(state, factionId);
  if (!actor?.active || owned.length === 0) return '当前已无城池可施国策诏令。';
  if (!free) {
    if (state.lastDecreeTurn !== undefined && state.turn - state.lastDecreeTurn < DECREE_COOLDOWN_TURNS) {
      const waitTurns = DECREE_COOLDOWN_TURNS - (state.turn - state.lastDecreeTurn);
      return `朝堂政令尚须休整 ${waitTurns} 季方可再颁新诏。`;
    }
    if (!canAfford(actor, DECREE_GOLD_COST)) return `金钱不足，颁布朝堂诏令需 ${DECREE_GOLD_COST} 金。`;
    actor.gold -= DECREE_GOLD_COST;
    state.lastDecreeTurn = state.turn;
  }
  const ownedIds = owned.map((city) => city.id);
  const effectId = `decree-${decree}-${state.turn}-${state.rngSeed}`;
  if (decree === 'tuntian') {
    for (const city of owned) city.prosperity = clamp(city.prosperity + 3, 10, 100);
    upsertDecreeEffect(state, {
      id: effectId, sourceEventId: 'decree-tuntian', title: '屯田垦荒诏',
      description: '军屯垦荒：每季额外增收 480 粮草。', factionId, remainingSeasons: 4, kind: 'food-income', amount: 480, cityIds: [],
    });
  } else if (decree === 'jianbi') {
    for (const city of owned) city.morale = clamp(city.morale + 8, 0, 100);
    upsertDecreeEffect(state, {
      id: effectId, sourceEventId: 'decree-jianbi', title: '坚壁清野诏',
      description: '全境坚壁清野：守城战力提升 22%。', factionId, remainingSeasons: 4, kind: 'defense-power', amount: 0.22, cityIds: ownedIds,
    });
  } else if (decree === 'anmin') {
    for (const id of livingRoster(state, factionId)) {
      state.generals[id].loyalty = clamp(state.generals[id].loyalty + 8);
    }
    upsertDecreeEffect(state, {
      id: effectId, sourceEventId: 'decree-anmin', title: '招贤安民诏',
      description: '安抚郡县百姓：全境民心每季额外 +5。', factionId, remainingSeasons: 4, kind: 'order-recovery', amount: 5, cityIds: ownedIds,
    });
  } else {
    const targetCity = state.cities[state.selectedCityId]?.owner === factionId ? state.cities[state.selectedCityId] : owned[0];
    targetCity.troops = safeIncrease(targetCity.troops, 1200);
    targetCity.morale = 100;
    targetCity.siege = 0;
  }
  if (!free || decree) {
    addLog(state, `${factionName(factionId)}颁布「${DECREE_DEFS[decree].name}」，朝野肃然奉行！`, 'event');
  }
  return undefined;
}
export function getChiefStrategist(state: GameState) {
  let best: { def: GeneralDefinition; strategy: number } | undefined;
  for (const id of livingRoster(state, state.playerFaction)) {
    const def = GENERAL_BY_ID[id];
    if (!def) continue;
    const { strategy } = getEffectiveGeneralStats(state, def);
    if (!best || strategy > best.strategy) best = { def, strategy };
  }
  return best;
}
function resolveHistoricalEvent(state: GameState, eventId: string, choice: HistoricalEventChoice, cityId?: string) {
  const event = state.pendingEvent;
  if (!event || typeof event.id !== 'string' || !Array.isArray(event.choices)) return '当前没有待处理的史事抉择。';
  if (event.id !== eventId) return '这项史事抉择已经过期。';
  if (!event.choices.some((item) => item?.id === choice)) return '该史事没有这项应对方略。';
  const faction = state.factions[state.playerFaction];
  const effects = (event.outcomeProfile && HISTORICAL_EVENT_PROFILES_BY_ID[event.outcomeProfile]
    ? HISTORICAL_EVENT_PROFILES_BY_ID[event.outcomeProfile]
    : DEFAULT_HISTORICAL_EVENT_PROFILE).effects;
  const profile = event.outcomeProfile ? HISTORICAL_EVENT_PROFILES_BY_ID[event.outcomeProfile] : undefined;
  if (choice === 'relief') {
    if (faction.gold < 180) return '金钱不足，赈济屯粮需要 180 金。';
    faction.gold -= 180;
    const effect = effects.relief;
    const storedFood = Math.min(effect.food, MAX_SAFE_GAME_VALUE - faction.food);
    faction.food = safeIncrease(faction.food, effect.food);
    for (const city of ownedCities(state, state.playerFaction)) city.order = clamp(city.order + effect.order);
    faction.renown = safeIncrease(faction.renown, effect.renown);
    addLog(state, `针对「${event.title}」，${factionName(state.playerFaction)}采纳「${event.choices.find((item) => item.id === choice)?.label ?? '赈济屯粮'}」，增加 ${storedFood} 粮草并提升各城秩序。`, 'event');
  } else if (choice === 'mobilize') {
    if (cityId !== undefined && (typeof cityId !== 'string' || !Object.hasOwn(state.cities, cityId))) return '整军备战需要选择一座己方城池。';
    const city = state.cities[cityId ?? state.selectedCityId];
    if (!city || city.owner !== state.playerFaction) return '整军备战需要选择一座己方城池。';
    if (faction.food < 260) return '军粮不足，整军备战需要 260 粮草。';
    faction.food -= 260;
    const effect = effects.mobilize;
    const reinforcement = Math.min(effect.troops, MAX_SAFE_GAME_VALUE - city.troops);
    city.troops = safeIncrease(city.troops, reinforcement);
    city.morale = clamp(city.morale + effect.morale);
    city.fort = Math.min(7, city.fort + effect.fort);
    const troopResult = reinforcement > 0 ? `增兵 ${reinforcement} 人` : '驻军已达数值上限，本次未增兵';
    addLog(state, `针对「${event.title}」，${factionName(state.playerFaction)}采纳「${event.choices.find((item) => item.id === choice)?.label ?? '整军备战'}」，在${CITY_BY_ID[city.id].name}${troopResult}。`, 'event');
  } else {
    if (faction.gold < 240) return '金钱不足，修好诸侯需要 240 金。';
    faction.gold -= 240;
    for (const otherId of FACTION_IDS) {
      if (otherId !== state.playerFaction && state.factions[otherId].active && cityCount(state, otherId) > 0) {
        faction.relations[otherId] = clamp((faction.relations[otherId] ?? 0) + effects.diplomacy.relation, -100, 100);
        const otherFaction = state.factions[otherId];
        otherFaction.relations[state.playerFaction] = clamp(
          (otherFaction.relations[state.playerFaction] ?? 0) + effects.diplomacy.relation,
          -100,
          100,
        );
      }
    }
    faction.renown = safeIncrease(faction.renown, effects.diplomacy.renown);
    addLog(state, `针对「${event.title}」，${factionName(state.playerFaction)}采纳「${event.choices.find((item) => item.id === choice)?.label ?? '修好诸侯'}」，诸侯关系与声望改善。`, 'event');
  }
  const aftermath = profile?.aftermath?.[choice];
  if (aftermath) {
    let cityIds: string[] = [];
    if (aftermath.target === 'selected-city') cityIds = [cityId ?? state.selectedCityId];
    if (aftermath.target === 'all-owned-cities') cityIds = ownedCities(state, state.playerFaction).map((city) => city.id);
    if (aftermath.target === 'owned-river-cities') {
      cityIds = ownedCities(state, state.playerFaction)
        .filter((city) => CITY_BY_ID[city.id].terrain === 'river')
        .map((city) => city.id);
      if (!cityIds.length) cityIds = [cityId ?? state.selectedCityId];
    }
    const modifier: CampaignEffect = {
      id: `${event.id}:${choice}`,
      sourceEventId: event.id,
      title: aftermath.title,
      description: aftermath.description,
      factionId: state.playerFaction,
      remainingSeasons: aftermath.durationSeasons,
      kind: aftermath.kind,
      amount: aftermath.amount,
      cityIds,
    };
    state.campaignEffects = [...(state.campaignEffects ?? []), modifier];
    addLog(state, `持续军务生效：${modifier.title}，维持 ${modifier.remainingSeasons} 季。`, 'event');
  }
  state.pendingEvent = null;
  return undefined;
}

function resolveHistoricalEventByDefault(state: GameState) {
  const event = state.pendingEvent;
  if (!event) return;
  const city = ownedCities(state, state.playerFaction).sort((a, b) => a.order - b.order)[0];
  if (city) {
    city.order = clamp(city.order + 3);
    city.morale = clamp(city.morale + 2);
  }
  addLog(state, `「${event.title}」的抉择逾期未议，军府暂以安抚民心之策应对。`, 'event');
  state.pendingEvent = null;
}

export function getEndTurnBlockReason(state: GameState) {
  if (state.turn >= MAX_SAFE_GAME_VALUE - 1) return '回合数已达安全上限，无法继续推进。';
  if (state.season === 3 && state.year >= MAX_SAFE_GAME_VALUE - 1) return '年份已达安全上限，无法继续推进。';
  return undefined;
}

function advanceCalendar(state: GameState, scenario: ScenarioDefinition) {
  const previousSeason = state.season;
  state.season = ((state.season + 1) % 4) as GameState['season'];
  if (previousSeason === 3) {
    state.year += 1;
    for (const city of Object.values(state.cities)) {
      if (city.owner && city.specialty === 'academy_hall' && state.factions[city.owner]?.active) {
        state.factions[city.owner].renown = safeIncrease(state.factions[city.owner].renown, 15);
      }
    }
    if (state.pendingEvent) resolveHistoricalEventByDefault(state);
    if (!state.eternalRoster) {
      for (const [id, person] of Object.entries(state.generals)) {
        const definition = GENERAL_BY_ID[id];
        if (!definition || !person.alive || definition.died > state.year) continue;
        person.alive = false;
        person.governorCityId = null;
        if (person.faction) {
          if (person.treasureId) {
            state.factions[person.faction].treasury = [...new Set([...(state.factions[person.faction].treasury ?? []), person.treasureId])];
            delete person.treasureId;
          }
          state.factions[person.faction].roster = state.factions[person.faction].roster.filter((generalId) => generalId !== id);
          for (const city of Object.values(state.cities)) if (city.governorId === id) city.governorId = null;
          addLog(state, `${definition.name}病逝，群雄名册少了一位旧将。`, 'event');
        }
      }
    }
  }
  for (const person of Object.values(state.generals)) {
    if (person.alive && person.injury > 0) {
      const recovery = SEASONAL_INJURY_RECOVERY + (person.treasureId === 'qingnang' ? 8 : 0);
      person.injury = Math.max(0, person.injury - recovery);
    }
  }
  state.campaignEffects = (state.campaignEffects ?? [])
    .map((effect) => ({ ...effect, remainingSeasons: effect.remainingSeasons - 1 }))
    .filter((effect) => effect.remainingSeasons > 0);
  state.turn += 1;
  if (state.scouts?.length) {
    const active = state.scouts.filter((scout) => scout.untilTurn >= state.turn);
    if (active.length !== state.scouts.length) {
      if (active.length === 0) delete state.scouts;
      else state.scouts = active;
    }
  }
  if (state.musters?.length) {
    const active = state.musters.filter((muster) => muster.untilTurn >= state.turn);
    if (active.length !== state.musters.length) {
      if (active.length === 0) delete state.musters;
      else state.musters = active;
    }
  }
  if (previousSeason === 3 && state.eventIndex < scenario.historicalEvents.length) {
    const title = scenario.historicalEvents[state.eventIndex];
    state.pendingEvent = createHistoricalEvent(state, scenario, title);
    addLog(state, `史事：${title}。朝中可选择一项应对方略。`, 'event');
    state.eventIndex += 1;
  }
  for (const factionId of state.factions[state.playerFaction] ? Object.keys(state.factions) as FactionId[] : []) {
    const faction = state.factions[factionId];
    faction.actionPoints = faction.active ? getFactionMaxActions(faction) : 0;
  }
  const month = ['春','夏','秋','冬'][state.season];
  addLog(state, `进入 ${state.year} 年${month}，天下已历 ${state.turn} 个战略回合。`, 'system');
}
function endTurn(state: GameState) {
  const blockReason = getEndTurnBlockReason(state);
  if (blockReason) return blockReason;
  const scenario = SCENARIO_BY_ID.get(state.scenarioId);
  if (!scenario) return '剧本数据缺失，无法推进回合。';
  for (const factionId of FACTION_IDS) settleEconomy(state, factionId);
  for (const factionId of scenario.activeFactions) {
    if (factionId !== state.playerFaction && state.factions[factionId].active) aiTakeTurn(state, factionId);
  }
  advanceCalendar(state, scenario);
  checkOutcome(state);
  if (!state.outcome) {
    const firstOwned = CITIES.find((city) => state.cities[city.id].owner === state.playerFaction);
    if (firstOwned && state.cities[state.selectedCityId]?.owner !== state.playerFaction) state.selectedCityId = firstOwned.id;
  }
  return undefined;
}

function handleBattleCommand(state: GameState, command: GameCommand): string | undefined {
  const battle = state.battle;
  if (!battle) return '当前没有进行中的战斗。';
  switch (command.type) {
    case 'BATTLE_ORDER':
      if (!['charge', 'hold', 'flank', 'rally'].includes(command.order)) return '无法识别该军令。';
      if (command.order === 'rally') {
        if ((battle.attacker.rallyCooldown ?? 0) > 0) return `整军号令尚未恢复，还需 ${battle.attacker.rallyCooldown} 刻。`;
        if (battle.attacker.morale >= 88) return '我军士气尚稳，当前无需整军。';
        triggerRally(battle.attacker, 'charge', battle.logs);
      } else {
        battle.attacker.order = command.order;
      }
      return undefined;
    case 'BATTLE_SKILL':
      if (!battle.attacker.commanderId) return '副将无法发动主将技。';
      if (battle.attacker.skillCooldown > 0) return '武将技能仍在冷却。';
      activateSkill(state, battle, battle.attacker, battle.defender);
      return undefined;
    case 'BATTLE_DUEL': {
      if (battle.outcome) return '战斗已分胜负。';
      if (battle.duelUsed) return '本场战斗已经单挑过了。';
      if (command.stance !== undefined && (typeof command.stance !== 'string' || !Object.hasOwn(DUEL_STANCES, command.stance))) {
        return '请选择有效的单挑架势。';
      }
      const attackerGeneral = GENERAL_BY_ID[battle.attacker.commanderId];
      const defenderGeneral = GENERAL_BY_ID[battle.defender.commanderId];
      if (!attackerGeneral || !defenderGeneral) return '双方均有主将坐镇时方可单挑。';
      if (battle.attacker.troops <= 0 || battle.defender.troops <= 0) return '当前兵力不足，无法单挑。';
      battle.duelUsed = true;
      const attackerInjury = state.generals[attackerGeneral.id]?.injury ?? 0;
      const defenderInjury = state.generals[defenderGeneral.id]?.injury ?? 0;
      let stanceBonus = 0;
      let stanceNote = '';
      if (command.stance) {
        const stances: readonly DuelStance[] = ['power', 'swift', 'feint'];
        const defenderStance = stances[Math.min(2, Math.floor(nextRandom(state) * stances.length))];
        const beats: Record<DuelStance, DuelStance> = { power: 'swift', swift: 'feint', feint: 'power' };
        if (beats[command.stance] === defenderStance) {
          stanceBonus = 12;
          stanceNote = `「${DUEL_STANCES[command.stance].name}」克破「${DUEL_STANCES[defenderStance].name}」，`;
        } else if (beats[defenderStance] === command.stance) {
          stanceBonus = -12;
          stanceNote = `「${DUEL_STANCES[command.stance].name}」受制于「${DUEL_STANCES[defenderStance].name}」，`;
        } else {
          stanceNote = `双方皆使「${DUEL_STANCES[command.stance].name}」拆招，`;
        }
      }
      const attackerScore = getEffectiveGeneralStats(state, attackerGeneral).warfare - attackerInjury * 0.35 + stanceBonus + (attackerGeneral.id && getGeneralTreasure(state, attackerGeneral.id)?.id === 'qinglong' ? 8 : 0) + (nextRandom(state) - 0.5) * 20;
      const defenderScore = getEffectiveGeneralStats(state, defenderGeneral).warfare - defenderInjury * 0.35 + (defenderGeneral.id && getGeneralTreasure(state, defenderGeneral.id)?.id === 'qinglong' ? 8 : 0) + (nextRandom(state) - 0.5) * 20;
      const attackerWon = attackerScore >= defenderScore;
      const winnerSide = attackerWon ? battle.attacker : battle.defender;
      const loserSide = attackerWon ? battle.defender : battle.attacker;
      const winnerName = attackerWon ? attackerGeneral.name : defenderGeneral.name;
      const loserName = attackerWon ? defenderGeneral.name : attackerGeneral.name;
      winnerSide.morale = clamp(winnerSide.morale + 18);
      loserSide.morale = clamp(loserSide.morale - 16, 10, 100);
      const routRate = 0.08 + nextRandom(state) * 0.06;
      const routLoss = Math.min(Math.max(0, loserSide.troops - 1), Math.max(1, Math.round(loserSide.troops * routRate)));
      loserSide.troops -= routLoss;
      if (state.generals[loserSide.commanderId]) {
        state.generals[loserSide.commanderId].injury = clamp(state.generals[loserSide.commanderId].injury + 12);
      }
      battle.logs.unshift(`阵前单挑！${stanceNote}${winnerName}击败${loserName}，敌军士气大挫、溃散 ${routLoss.toLocaleString()} 人。`);
      battle.logs.length = Math.min(battle.logs.length, 8);
      if (checkBattleRout(battle)) finishBattle(state, battle.outcome!);
      return undefined;
    }
    case 'BATTLE_TACTIC': {
      if (battle.outcome) return '战斗已分胜负。';
      if (battle.tacticUsed) return '本场战斗已经施展过战场奇策。';
      const attackerGeneral = GENERAL_BY_ID[battle.attacker.commanderId];
      if (!attackerGeneral) return '偏将无法施展战场奇策。';
      if (battle.attacker.troops <= 0 || battle.defender.troops <= 0) return '当前兵力不足，无法施展奇策。';
      battle.tacticUsed = true;
      const terrain = CITY_BY_ID[battle.targetCityId]?.terrain ?? 'plain';
      const tactic = getBattlefieldTacticInfo(terrain);
      const attackerStrategy = getUnitCommandStats(state, battle.attacker).strategy;
      const defenderStrategy = getUnitCommandStats(state, battle.defender).strategy;
      const strategyDiff = attackerStrategy - defenderStrategy;
      const dunjiaMultiplier = getGeneralTreasure(state, attackerGeneral.id)?.id === 'dunjia' ? 1.15 : 1;
      const damageRate = clamp((0.09 + strategyDiff * 0.0014 + nextRandom(state) * 0.04) * dunjiaMultiplier, 0.05, 0.2);
      const loss = Math.min(battle.defender.troops, Math.max(1, Math.round(battle.defender.troops * damageRate)));
      const moraleDrop = clamp(Math.round(10 + strategyDiff * 0.12 + nextRandom(state) * 4), 6, 18);
      battle.defender.troops = Math.max(0, battle.defender.troops - loss);
      battle.defender.morale = clamp(battle.defender.morale - moraleDrop, 10, 100);
      battle.logs.unshift(`${attackerGeneral.name}因地制宜施展「${tactic.name}」，敌军折损 ${loss.toLocaleString()} 人，士气下降 ${moraleDrop} 点。`);
      battle.logs.length = Math.min(battle.logs.length, 8);
      if (checkBattleRout(battle)) finishBattle(state, battle.outcome!);
      return undefined;
    }
    case 'BATTLE_PAUSE':
      battle.paused = !battle.paused;
      return undefined;
    case 'BATTLE_SPEED':
      battle.speed = battle.speed === 1 ? 2 : 1;
      return undefined;
    case 'BATTLE_TICK':
      if (battle.paused || battle.outcome) return undefined;
      for (let index = 0; index < battle.speed && !battle.outcome; index += 1) resolveBattleTick(state, battle);
      if (battle.outcome) finishBattle(state, battle.outcome);
      return undefined;
    case 'BATTLE_RETREAT':
      finishBattle(state, 'defender', true);
      return undefined;
    case 'BATTLE_AUTO_RESOLVE':
      runAutoBattle(state, battle);
      return undefined;
    case 'BATTLE_CHEAT': {
      if (battle.outcome) return '战斗已分胜负。';
      if (command.effect === 'morale-max') {
        state.cheatUsed = true;
        battle.attacker.morale = 100;
        battle.attacker.skillCooldown = 0;
        battle.attacker.rallyCooldown = 0;
        battle.logs.unshift('神策秘籍发动：全军士气沸腾，主将战法与鼓舞立即就绪！');
        battle.logs.length = Math.min(battle.logs.length, 8);
        return undefined;
      }
      if (command.effect === 'reinforce') {
        const added = Math.min(5000, CHEAT_STOCK_LIMIT - battle.attacker.troops);
        if (added <= 0) return '战场兵力已达上限。';
        state.cheatUsed = true;
        battle.attacker.troops += added;
        battle.originalAttacker = Math.max(battle.originalAttacker, battle.attacker.troops);
        battle.logs.unshift(`神策秘籍发动：${added.toLocaleString()} 名神兵驰援战场！`);
        battle.logs.length = Math.min(battle.logs.length, 8);
        return undefined;
      }
      if (command.effect === 'instant-win') {
        state.cheatUsed = true;
        battle.defender.troops = 0;
        battle.defender.morale = 0;
        battle.logs.unshift('神策秘籍发动：雷霆破城，敌军顷刻溃散！');
        battle.logs.length = Math.min(battle.logs.length, 8);
        finishBattle(state, 'attacker');
        return undefined;
      }
      if (command.effect === 'demoralize-enemy') {
        state.cheatUsed = true;
        battle.defender.morale = 15;
        battle.defender.skillCooldown = 38;
        battle.logs.unshift('神策秘籍发动：楚歌四起，敌军士气瓦解、战法封禁！');
        battle.logs.length = Math.min(battle.logs.length, 8);
        return undefined;
      }
      return '无法识别该战场秘籍。';
    }
    default:
      return '当前战斗中不能执行这项操作。';
  }
}

type AttackCommand = Extract<GameCommand, { type: 'START_ATTACK' }>;
type AttackApproval = (occupyingTroops: number | null) => boolean;

function startPlayerAttack(state: GameState, command: AttackCommand, approve?: AttackApproval): { applied: boolean; error?: string } {
  if (command.mode !== undefined && command.mode !== 'manual' && command.mode !== 'auto') {
    return { applied: false, error: '请选择有效的战斗方式。' };
  }
  const faction = state.playerFaction;
  const actor = state.factions[faction];
  if (!actor || actor.actionPoints <= 0) return { applied: false, error: '本回合行动点不足。' };
  const battle = prepareBattle(state, command.fromId, command.toId, command.amount, command.commanderId, faction, command.formation, command.lieutenantId);
  if (typeof battle === 'string') return { applied: false, error: battle };

  const outcome = command.mode === 'auto' ? resolveAutomaticCombat(state, battle) : null;
  if (approve && !approve(getOccupyingTroops(battle, outcome))) return { applied: false };

  actor.actionPoints -= 1;
  beginBattle(state, battle);
  if (outcome) finishBattle(state, outcome);
  return { applied: true };
}

function handlePlanningCommand(state: GameState, command: GameCommand): string | undefined {
  const faction = state.playerFaction;
  switch (command.type) {
    case 'CHEAT': return applyCheat(state, command);
    case 'HISTORICAL_EVENT_CHOICE': return resolveHistoricalEvent(state, command.eventId, command.choice, command.cityId);
    case 'SELECT_CITY':
      if (typeof command.cityId !== 'string' || !Object.hasOwn(state.cities, command.cityId)) return '找不到该城池。';
      state.selectedCityId = command.cityId;
      return undefined;
    case 'RAISE_TROOPS': return raiseTroops(state, faction, command.cityId, command.amount);
    case 'CONSCRIPT_CITY': return conscriptCity(state, faction, command.cityId);
    case 'TRAIN_TROOPS': return trainTroops(state, command.cityId, faction);
    case 'DRILL_CITY': return drillCity(state, command.cityId, faction);
    case 'REST_CITY': return restCity(state, command.cityId, faction);
    case 'FORAGE_CITY': return forageCity(state, command.cityId, faction);
    case 'REPAIR_WALL': return repairWall(state, command.cityId, faction);
    case 'BORDER_MARKET': return borderMarket(state, command.cityId, faction);
    case 'SETTLE_REFUGEES': return settleRefugees(state, command.cityId, faction);
    case 'FEAST_CITY': return feastCity(state, command.cityId, faction);
    case 'TRIAGE_CITY': return triageCity(state, command.cityId, faction);
    case 'STOCK_GRANARY': return stockGranary(state, command.cityId, faction);
    case 'WITHDRAW_GRANARY': return withdrawGranary(state, command.cityId, faction);
    case 'TRADE_SUPPLIES': return tradeSupplies(state, command.action, command.amount, faction);
    case 'DEVELOP_CITY': return doDevelop(state, command.cityId, command.building, faction);
    case 'ABSORB_CITY_FACILITY': return absorbCityFacility(state, command.cityId, command.specialty, faction);
    case 'PATROL_CITY': return patrolCity(state, command.cityId, faction);
    case 'RELIEVE_CITY': return relieveCity(state, command.cityId, faction);
    case 'MUSTER_CITY': return musterCity(state, command.cityId, faction);
    case 'SCOUT_CITY': return scoutCity(state, command.fromId, command.targetId, faction);
    case 'SET_TAX': return applyTaxPolicy(state, faction, command.policy, false);
    case 'STRATAGEM': return executeStratagem(state, command.fromId, command.targetId, command.kind, command.commanderId, faction);
    case 'RECRUIT_GENERAL': return recruitGeneral(state, command.cityId, command.generalId, faction);
    case 'REWARD_GENERAL': return rewardGeneral(state, command.generalId, faction);
    case 'GRANT_GENERAL_TRAIT': return grantGeneralTrait(state, command.generalId, command.trait, faction);
    case 'TRAIN_GENERAL': return trainGeneral(state, command.generalId, command.stat, faction);
    case 'PERSUADE_PRISONER': return persuadePrisoner(state, command.generalId, faction);
    case 'RELEASE_PRISONER': return releasePrisoner(state, command.generalId, faction);
    case 'APPOINT_GOVERNOR': return appointGovernor(state, command.cityId, command.generalId, faction);
    case 'MOVE_TROOPS': return moveTroops(state, command.fromId, command.toId, command.amount, faction);
    case 'START_ATTACK': return startPlayerAttack(state, command).error;
    case 'DIPLOMACY': return doDiplomacy(state, command.target, command.offer);
    case 'DIPLOMACY_EXCHANGE': return doDiplomacyExchange(state, command.target, command.action, command.prisonerId, command.swapPrisonerId);
    case 'DIPLOMACY_DEBATE': return doDiplomacyDebate(state, command.target, command.envoyId, command.goal, command.cards);
    case 'DIPLOMACY_COALITION': return doDiplomacyCoalition(state, command.target);
    case 'RESEARCH_TECH': return doResearch(state, command.branch, faction);
    case 'RESEARCH_PUK_TRAIT': return researchPukTrait(state, command.trait, faction);
    case 'SEARCH_TREASURE': return searchTreasure(state, command.cityId, command.searcherId, faction);
    case 'BESTOW_TREASURE': return bestowTreasure(state, command.generalId, command.treasureId, faction);
    case 'SWORN_BROTHERHOOD': return formSwornBrotherhood(state, command.generalId, command.partnerId, faction);
    case 'PROMOTE_RANK': return promoteImperialRank(state, faction);
    case 'PRESENT_TRIBUTE': return presentTribute(state, faction);
    case 'BUY_MOUNTS': return buyMounts(state, command.cityId, faction);
    case 'HARASS_BORDER': return harassBorder(state, command.cityId, faction);
    case 'DREDGE_CITY': return dredgeCity(state, command.cityId, faction);
    case 'LEVY_LABOR': return levyLabor(state, command.cityId, faction);
    case 'DISBAND_TROOPS': return disbandTroops(state, command.cityId, faction);
    case 'SURVEY_FIELDS': return surveyFields(state, command.cityId, faction);
    case 'GOVERN_CITY': return governCity(state, command.cityId, faction);
    case 'RAISE_DAREDEVILS': return raiseDaredevils(state, command.cityId, faction);
    case 'MINT_COIN': return mintCoin(state, command.cityId, faction);
    case 'BUY_OXEN': return buyOxen(state, command.cityId, faction);
    case 'BOIL_SALT': return boilSalt(state, command.cityId, faction);
    case 'FARM_FIELDS': return farmFields(state, command.cityId, faction);
    case 'GATHER_HERBS': return gatherHerbs(state, command.cityId, faction);
    case 'LIGHT_BEACON': return lightBeacon(state, command.cityId, faction);
    case 'SELL_GRAIN': return sellGrain(state, command.cityId, faction);
    case 'DRILL_ARCHERY': return drillArchery(state, command.cityId, faction);
    case 'COURTESY_GOVERNOR': return courtesyGovernor(state, command.cityId, faction);
    case 'IMPROVE_WARDS': return improveWards(state, command.cityId, faction);
    case 'COLLECT_TARIFF': return collectTariff(state, command.cityId, faction);
    case 'STAGE_HUNT': return stageHunt(state, command.cityId, faction);
    case 'RAISE_VOLUNTEERS': return raiseVolunteers(state, command.cityId, faction);
    case 'CAST_NET': return castNet(state, command.cityId, faction);
    case 'HOST_BANQUET': return hostBanquet(state, command.cityId, faction);
    case 'DEPLOY_CUSTOM_GENERAL': return deployCustomGeneral(state, command.general, faction);
    case 'ISSUE_DECREE': return issueImperialDecree(state, command.decree, faction, false);
    case 'END_TURN': return endTurn(state);
    default: return '当前阶段不能执行这项操作。';
  }
}

function applyCommand(state: GameState, command: GameCommand): string | undefined {
  if (command === null || typeof command !== 'object' || typeof command.type !== 'string') return '无法识别这项指令。';
  if (state.phase === 'ended') return '本局战役已经结束。';
  if (state.phase === 'battle') return handleBattleCommand(state, command);
  if (state.phase === 'planning') return handlePlanningCommand(state, command);
  return '当前阶段无法操作。';
}

/** Applies a command directly to a private simulation draft. */
export function applyCommandToDraft(state: GameState, command: GameCommand): string | undefined {
  return applyCommand(state, command);
}

/** Resolves combat in isolation, then applies the result to a private draft if approved. */
export function applyAutoAttackToDraft(state: GameState, command: AttackCommand & { mode: 'auto' }, approve: AttackApproval) {
  if (state.phase === 'ended') return { applied: false, error: '本局战役已经结束。' };
  if (state.phase !== 'planning') return { applied: false, error: '当前阶段不能执行这项操作。' };
  return startPlayerAttack(state, command, approve);
}

export function simulateCommands(current: GameState, commands: GameCommand[]): CommandResult {
  if (!commands.length) return { state: current };
  const state = clone(current);
  for (const command of commands) {
    const error = applyCommand(state, command);
    if (error) return { state: current, error };
  }
  return { state };
}

const PLANNING_ORDERS_WITHOUT_OFFICER_WRITES = new Set<GameCommand['type']>([
  'RAISE_TROOPS', 'TRAIN_TROOPS', 'TRADE_SUPPLIES', 'DEVELOP_CITY', 'ABSORB_CITY_FACILITY', 'PATROL_CITY', 'MOVE_TROOPS', 'RESEARCH_TECH', 'RESEARCH_PUK_TRAIT', 'DIPLOMACY', 'DIPLOMACY_DEBATE',
]);

/** Applies a command without mutating the input and shares unchanged officer data. */
export function executeCommand(current: GameState, command: GameCommand): CommandResult {
  if (current.phase === 'ended') return { state: current, error: '本局战役已经结束。' };
  let state: GameState;
  if (current.phase === 'planning' && PLANNING_ORDERS_WITHOUT_OFFICER_WRITES.has(command?.type)) {
    state = clone({ ...current, generals: {} });
    state.generals = current.generals;
  } else {
    state = clone(current);
  }
  const error = applyCommand(state, command);
  return error ? { state: current, error } : { state, error: undefined };
}

export function getAvailableGenerals(state: GameState) {
  return getAvailableGeneralCandidates(state).sort((a, b) => b.stats.charisma - a.stats.charisma);
}

export function getAvailableGeneralCount(state: GameState) {
  return getAvailableGeneralCandidates(state).length;
}

export function getGeneralRecruitmentBlockReason(state: GameState, generalId: string, faction = state.playerFaction) {
  if (!Object.hasOwn(GENERAL_BY_ID, generalId) || !Object.hasOwn(state.generals, generalId)) {
    return '该武将已归属其他势力或暂不可招募。';
  }
  if (factionRoster(state, faction).includes(generalId)) return '该武将已经在我方名册中。';

  const definition = GENERAL_BY_ID[generalId];
  const person = state.generals[generalId];
  if (!person?.alive || !definition || person.capturedBy && person.capturedBy !== faction
    || person.faction && person.capturedBy !== faction) return '该武将已归属其他势力或暂不可招募。';

  if (factionRoster(state, faction).some((id) => GENERAL_BY_ID[id]?.name === definition.name)) {
    return '同名武将已经在我方名册中。';
  }
  if (state.eternalRoster ? !isCanonicalGeneral(definition) : !isGeneralAvailable(definition, state.year)) {
    return '该武将已归属其他势力或暂不可招募。';
  }
  return undefined;
}

/** Eligible free officers in content order, before display sorting. */
export function getAvailableGeneralCandidates(state: GameState) {
  const { year } = state;
  const assignedNames = new Set<string>();
  const available: GeneralDefinition[] = [];
  for (const definition of GENERALS) {
    const instance = state.generals[definition.id];
    if (instance?.faction) assignedNames.add(definition.name);
    const eligible = state.eternalRoster ? isCanonicalGeneral(definition) : isGeneralAvailable(definition, year);
    if (instance?.alive && !instance.faction && !instance.capturedBy && eligible) available.push(definition);
  }
  if (state.customGenerals?.length) {
    for (const custom of state.customGenerals) {
      const instance = state.generals[custom.id];
      if (instance?.faction) assignedNames.add(custom.name);
      else if (instance?.alive && !instance.faction && !instance.capturedBy) available.push(custom);
    }
  }

  return assignedNames.size ? available.filter((definition) => !assignedNames.has(definition.name)) : available;
}

function getMostCharismaticAvailableGeneral(state: GameState) {
  let best: GeneralDefinition | undefined;
  for (const general of getAvailableGeneralCandidates(state)) {
    if (!best || general.stats.charisma > best.stats.charisma) best = general;
  }
  return best;
}
export function getRecruitablePrisoners(state: GameState, faction = state.playerFaction) {
  const roster = factionRoster(state, faction);
  const rosterIds = new Set(roster);
  const rosterNames = new Set(roster.map((id) => GENERAL_BY_ID[id]?.name).filter((name): name is string => name !== undefined));
  const recruitable: GeneralDefinition[] = [];
  for (const person of Object.values(state.generals)) {
    if (person.capturedBy !== faction || !person.alive || rosterIds.has(person.id)) continue;
    const general = GENERAL_BY_ID[person.id];
    if (!general || rosterNames.has(general.name) || !isGeneralAvailable(general, state.year)) continue;
    recruitable.push(general);
  }
  return recruitable;
}
export function getCapturedPrisoners(state: GameState, faction = state.playerFaction) {
  return Object.values(state.generals).filter((person) => person.capturedBy === faction && person.alive)
    .map((person) => GENERAL_BY_ID[person.id]).filter(Boolean);
}
export function getGeneral(id: string): GeneralDefinition | undefined {
  return Object.hasOwn(GENERAL_BY_ID, id) ? GENERAL_BY_ID[id] : undefined;
}
export function getFaction(id: FactionId) { return FACTION_BY_ID.get(id); }
export function getScenarioDefinition(id: string) { return SCENARIO_BY_ID.get(id); }
export function getCityDefinition(id: string) {
  return Object.hasOwn(CITY_BY_ID, id) ? CITY_BY_ID[id] : undefined;
}
export function relationLabel(value: number) {
  if (value >= 65) return '亲善';
  if (value >= 25) return '友好';
  if (value > -20) return '中立';
  if (value > -60) return '紧张';
  return '敌对';
}
export function isTreatyProtected(state: GameState, faction: FactionId, target: FactionId) { return isProtected(state, faction, target); }

export function getAdjacentAttackTargets(state: GameState, cityId: string) {
  const targets: CityState[] = [];
  let hasProtectedNeighbors = false;
  for (const neighborId of CITY_BY_ID[cityId]?.neighbors ?? []) {
    const city = state.cities[neighborId];
    if (!city || city.owner === state.playerFaction) continue;
    if (city.owner && isProtected(state, state.playerFaction, city.owner)) {
      hasProtectedNeighbors = true;
      continue;
    }
    targets.push(city);
  }
  return { targets, hasProtectedNeighbors };
}

export function getOwnedCities(state: GameState, faction: FactionId = state.playerFaction) { return ownedCities(state, faction); }
export function getTroopTotal(cities: CityState[]) { return safeTroopTotal(cities); }
export function getFactionPower(state: GameState, faction: FactionId) { return getTroopTotal(ownedCities(state, faction)); }
