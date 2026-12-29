import { CITIES, FACTION_IDS, GENERALS, PUK_SECRET_TRAITS, SCENARIOS, TREASURES, type FactionId } from '../data/content';
import { HISTORICAL_EVENT_PROFILES_BY_TITLE, isHistoricalEventProfileId } from '../data/historical-events';
import { ACTIONS_PER_TURN, IMPERIAL_RANKS, IMPERIAL_RANK_ORDER, type GameState, type HistoricalEventChoice, type ImperialRank } from './types';
import { isValidCustomGeneral, MAX_CUSTOM_GENERALS, registerRuntimeCustomGenerals } from './custom-generals';

const DB_NAME = 'qunxiong-zhi-saves';
const DB_VERSION = 1;
const STORE = 'saves';
const FALLBACK_PREFIX = 'qunxiong-zhi:save:';
export const MAX_IMPORT_FILE_SIZE = 8 * 1024 * 1024;
const SAVE_SLOTS = ['autosave', 'slot-1', 'slot-2', 'slot-3'] as const;
const BUILDINGS = ['farm', 'market', 'barracks', 'wall', 'academy'] as const;
const ORDERS = ['charge', 'hold', 'flank', 'rally'] as const;
const FORMATIONS = ['standard', 'spear', 'halberd', 'cavalry', 'crossbow', 'siege'] as const;
const SPECIALTIES = ['granary', 'mint', 'armory', 'citadel', 'academy_hall'] as const;
const GENERAL_STAT_KEYS = ['warfare', 'strategy', 'governance', 'charisma'] as const;
const PUK_TRAIT_IDS: readonly string[] = PUK_SECRET_TRAITS.map((trait) => trait.id);
const TREASURE_IDS: readonly string[] = TREASURES.map((treasure) => treasure.id);
const HISTORICAL_EVENT_CHOICES = ['relief', 'mobilize', 'diplomacy'] as const;
const TECHNOLOGY_BRANCHES = ['logistics', 'warfare', 'administration'] as const;
const MAX_SAVE_IDENTIFIER_LENGTH = 128;
const MAX_SAVE_TEXT_LENGTH = 1024;
const MAX_CAMPAIGN_EFFECTS = 64;
const SAVE_STATE_KEYS = [
  'schemaVersion', 'scenarioId', 'scenarioName', 'playerFaction', 'difficulty', 'turn', 'year', 'season', 'phase', 'outcome',
  'cities', 'factions', 'generals', 'battle', 'selectedCityId', 'log', 'eventIndex', 'rngSeed', 'pendingEvent', 'campaignEffects', 'cheatUsed',
  'eternalRoster', 'challengeGoal', 'customGenerals', 'lastDecreeTurn', 'scouts', 'musters',
];
const CITY_STATE_KEYS = ['id', 'owner', 'troops', 'morale', 'fort', 'prosperity', 'order', 'development', 'governorId', 'buildings', 'siege', 'specialty', 'granary'];
const FACTION_STATE_KEYS = ['id', 'gold', 'food', 'actionPoints', 'roster', 'relations', 'treaties', 'technology', 'renown', 'active', 'unlockedTraits', 'treasury', 'imperialRank', 'taxPolicy'];
const GENERAL_STATE_KEYS = ['id', 'faction', 'loyalty', 'injury', 'capturedBy', 'governorCityId', 'usedThisBattle', 'alive', 'customTrait', 'statBonuses', 'treasureId', 'swornId'];
const BATTLE_STATE_KEYS = [
  'id', 'sourceCityId', 'targetCityId', 'attacker', 'defender', 'originalAttacker', 'originalDefender', 'elapsedTicks',
  'isSiege', 'paused', 'speed', 'outcome', 'logs', 'duelUsed', 'tacticUsed',
];
const BATTLE_SIDE_KEYS = ['faction', 'troops', 'morale', 'commanderId', 'lieutenantId', 'order', 'skillCooldown', 'skillBoost', 'rallyCooldown', 'formation'];
const CITY_IDS = new Set(CITIES.map((city) => city.id));
const GENERAL_IDS = new Set(GENERALS.map((general) => general.id));
const isInteger = (value: unknown): value is number => Number.isInteger(value);
const isSafeInteger = (value: unknown): value is number => Number.isSafeInteger(value);
export type SaveSlot = (typeof SAVE_SLOTS)[number];
export interface SaveMetadata { slot: SaveSlot; updatedAt: number; turn: number; year: number; faction: string; scenario: string }
interface SaveRecord { slot: SaveSlot; updatedAt: number; state: GameState }

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('存档请求失败。'));
  });
}
function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error('存档事务已中断。'));
    transaction.onerror = () => reject(transaction.error ?? new Error('存档事务失败。'));
  });
}
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isBoundedString = (value: unknown, maxLength: number): value is string => typeof value === 'string' && value.length <= maxLength;
const hasOnlyKeys = (value: Record<string, unknown>, allowedKeys: readonly string[]) =>
  Object.keys(value).every((key) => allowedKeys.includes(key));
const isFactionId = (value: unknown): value is FactionId => typeof value === 'string' && FACTION_IDS.includes(value as FactionId);
const isNullableFactionId = (value: unknown): value is FactionId | null => value === null || isFactionId(value);
const isSaveSlot = (value: unknown): value is SaveSlot => typeof value === 'string' && (SAVE_SLOTS as readonly string[]).includes(value);
function isValidPendingEvent(value: unknown, year: number) {
  if (!isRecord(value) || !hasOnlyKeys(value, ['id', 'title', 'description', 'year', 'choices', 'outcomeProfile'])
    || !isBoundedString(value.id, MAX_SAVE_IDENTIFIER_LENGTH) || !value.id
    || !isBoundedString(value.title, MAX_SAVE_TEXT_LENGTH) || !value.title
    || !isBoundedString(value.description, MAX_SAVE_TEXT_LENGTH) || !value.description
    || value.year !== year || !Array.isArray(value.choices) || value.choices.length !== HISTORICAL_EVENT_CHOICES.length) return false;
  const choices = value.choices as unknown[];
  if (value.outcomeProfile !== undefined && !isHistoricalEventProfileId(value.outcomeProfile)) return false;
  const seen = new Set<HistoricalEventChoice>();
  return choices.every((choice) => {
    if (!isRecord(choice) || !hasOnlyKeys(choice, ['id', 'label', 'description']) || typeof choice.id !== 'string'
      || !(HISTORICAL_EVENT_CHOICES as readonly string[]).includes(choice.id)
      || !isBoundedString(choice.label, MAX_SAVE_TEXT_LENGTH) || !choice.label
      || !isBoundedString(choice.description, MAX_SAVE_TEXT_LENGTH) || !choice.description
      || seen.has(choice.id as HistoricalEventChoice)) return false;
    seen.add(choice.id as HistoricalEventChoice);
    return true;
  });
}
function isValidCampaignEffects(value: unknown) {
  if (value === undefined) return true;
  if (!Array.isArray(value) || value.length > MAX_CAMPAIGN_EFFECTS) return false;
  const ids = new Set<string>();
  return value.every((item) => {
    if (!isRecord(item) || !hasOnlyKeys(item, ['id', 'sourceEventId', 'title', 'description', 'factionId', 'remainingSeasons', 'kind', 'amount', 'cityIds'])
      || !isBoundedString(item.id, MAX_SAVE_IDENTIFIER_LENGTH) || !item.id || ids.has(item.id)
      || !isBoundedString(item.sourceEventId, MAX_SAVE_IDENTIFIER_LENGTH) || !item.sourceEventId
      || !isBoundedString(item.title, MAX_SAVE_TEXT_LENGTH) || !item.title
      || !isBoundedString(item.description, MAX_SAVE_TEXT_LENGTH) || !item.description
      || !isFactionId(item.factionId)
      || !Number.isInteger(item.remainingSeasons) || Number(item.remainingSeasons) < 1 || Number(item.remainingSeasons) > 8
      || !isFiniteNumber(item.amount) || !Array.isArray(item.cityIds)
      || item.cityIds.some((cityId) => typeof cityId !== 'string' || !CITY_IDS.has(cityId))
      || new Set(item.cityIds).size !== item.cityIds.length) return false;
    ids.add(item.id);
    if (item.kind === 'food-income') return item.amount > 0 && item.amount <= 2000 && item.cityIds.length === 0;
    if (item.kind === 'defense-power') return item.amount > 0 && item.amount <= 0.5 && item.cityIds.length > 0;
    if (item.kind === 'order-recovery') return item.amount > 0 && item.amount <= 10 && item.cityIds.length > 0;
    return false;
  });
}
function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('浏览器不支持 IndexedDB。')); return; }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'slot' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('无法打开存档数据库。'));
  });
}
export function validateSave(value: unknown): value is GameState {
  if (!isRecord(value) || !hasOnlyKeys(value, SAVE_STATE_KEYS)) return false;
  const state = value as Partial<GameState>;
  const scenario = SCENARIOS.find((item) => item.id === state.scenarioId);
  if (state.schemaVersion !== 1 || !scenario) return false;
  if (!state.playerFaction || !FACTION_IDS.includes(state.playerFaction) || !scenario.activeFactions.includes(state.playerFaction)) return false;
  if (!isRecord(state.cities) || !isRecord(state.factions) || !isRecord(state.generals)) return false;
  if (Object.keys(state.cities).some((id) => !CITY_IDS.has(id))
    || Object.keys(state.factions).some((id) => !isFactionId(id))) return false;
  const customGenerals = state.customGenerals;
  const customIds = new Set<string>();
  const customNames = new Set<string>();
  if (customGenerals !== undefined) {
    if (!Array.isArray(customGenerals) || customGenerals.length > MAX_CUSTOM_GENERALS) return false;
    for (const item of customGenerals) {
      if (!isValidCustomGeneral(item) || customIds.has(item.id) || customNames.has(item.name)) return false;
      customIds.add(item.id);
      customNames.add(item.name);
    }
    registerRuntimeCustomGenerals(customGenerals);
  }
  const allGenerals = customGenerals?.length ? [...GENERALS, ...customGenerals] : GENERALS;
  const isKnownGeneralId = (id: string) => GENERAL_IDS.has(id) || customIds.has(id);
  if (Object.keys(state.generals).some((id) => !isKnownGeneralId(id))) return false;
  if (!['story', 'standard', 'veteran'].includes(state.difficulty ?? '')) return false;
  if (!isBoundedString(state.scenarioName, MAX_SAVE_TEXT_LENGTH) || !state.scenarioName) return false;
  if (!isSafeInteger(state.turn) || state.turn < 1 || state.turn >= Number.MAX_SAFE_INTEGER
    || !isSafeInteger(state.year) || state.year < scenario.year || state.year >= Number.MAX_SAFE_INTEGER
    || !Number.isInteger(state.season) || state.season! < 0 || state.season! > 3) return false;
  if (!isSafeInteger(state.rngSeed) || state.rngSeed < 0 || state.rngSeed > 0xffff_ffff
    || !Array.isArray(state.log) || !isSafeInteger(state.eventIndex)
    || state.eventIndex < 0 || state.eventIndex > scenario.historicalEvents.length) return false;
  if (state.log.length > 90) return false;
  if (!['planning', 'battle', 'ended'].includes(state.phase ?? '') || !(state.outcome === null || state.outcome === 'victory' || state.outcome === 'defeat')) return false;
  if (state.cheatUsed !== undefined && typeof state.cheatUsed !== 'boolean') return false;
  if (state.eternalRoster !== undefined && typeof state.eternalRoster !== 'boolean') return false;
  if (state.lastDecreeTurn !== undefined && (!isSafeInteger(state.lastDecreeTurn) || state.lastDecreeTurn < 1 || state.lastDecreeTurn > state.turn!)) return false;
  if (state.scouts !== undefined) {
    if (!Array.isArray(state.scouts) || state.scouts.length > CITIES.length) return false;
    const seen = new Set<string>();
    for (const scout of state.scouts) {
      if (!isRecord(scout) || !hasOnlyKeys(scout, ['cityId', 'factionId', 'untilTurn'])
        || typeof scout.cityId !== 'string' || !CITY_IDS.has(scout.cityId)
        || !isFactionId(scout.factionId)
        || !isSafeInteger(scout.untilTurn) || scout.untilTurn < 1 || scout.untilTurn > state.turn! + 12) return false;
      const key = `${scout.factionId}:${scout.cityId}`;
      if (seen.has(key)) return false;
      seen.add(key);
    }
  }
  if (state.musters !== undefined) {
    if (!Array.isArray(state.musters) || state.musters.length > CITIES.length) return false;
    const seen = new Set<string>();
    for (const muster of state.musters) {
      if (!isRecord(muster) || !hasOnlyKeys(muster, ['cityId', 'factionId', 'untilTurn'])
        || typeof muster.cityId !== 'string' || !CITY_IDS.has(muster.cityId)
        || !isFactionId(muster.factionId)
        || !isSafeInteger(muster.untilTurn) || muster.untilTurn < 1 || muster.untilTurn > state.turn! + 12) return false;
      const key = `${muster.factionId}:${muster.cityId}`;
      if (seen.has(key)) return false;
      seen.add(key);
    }
  }
  if (state.challengeGoal !== undefined && (!isRecord(state.challengeGoal)
    || !hasOnlyKeys(state.challengeGoal, ['title', 'maxTurns', 'startTurn'])
    || !isBoundedString(state.challengeGoal.title, 80) || !state.challengeGoal.title.trim()
    || !isSafeInteger(state.challengeGoal.maxTurns) || state.challengeGoal.maxTurns < 1 || state.challengeGoal.maxTurns > 96
    || !isSafeInteger(state.challengeGoal.startTurn) || state.challengeGoal.startTurn < 1)) return false;
  if (state.pendingEvent !== undefined && state.pendingEvent !== null && !isValidPendingEvent(state.pendingEvent, state.year ?? 0)) return false;
  if (!isValidCampaignEffects(state.campaignEffects)) return false;
  if (typeof state.selectedCityId !== 'string' || !CITY_IDS.has(state.selectedCityId)) return false;
  if (state.log.some((entry) => !isRecord(entry) || !hasOnlyKeys(entry, ['id', 'turn', 'kind', 'text'])
    || !isBoundedString(entry.id, MAX_SAVE_IDENTIFIER_LENGTH)
    || !isSafeInteger(entry.turn) || entry.turn < 1 || entry.turn > state.turn!
    || !isBoundedString(entry.text, MAX_SAVE_TEXT_LENGTH) || typeof entry.kind !== 'string'
    || !['system', 'economy', 'diplomacy', 'battle', 'event'].includes(entry.kind))) return false;
  if (CITIES.some((city) => {
    const instance = state.cities?.[city.id];
    if (!isRecord(instance) || !hasOnlyKeys(instance, CITY_STATE_KEYS)
      || instance.id !== city.id || !(instance.owner === null || isFactionId(instance.owner))) return true;
    if (!isSafeInteger(instance.troops) || instance.troops < 0
      || !isFiniteNumber(instance.morale) || instance.morale < 0 || instance.morale > 100
      || !isInteger(instance.fort) || instance.fort < 0 || instance.fort > 7) return true;
    if (!isFiniteNumber(instance.prosperity) || instance.prosperity < 10 || instance.prosperity > 100
      || !isFiniteNumber(instance.order) || instance.order < 0 || instance.order > 100
      || !isInteger(instance.development) || instance.development < 0 || instance.development > 6
      || !(instance.siege === undefined || Number.isInteger(instance.siege) && Number(instance.siege) >= 0 && Number(instance.siege) <= 3)) return true;
    if (!(instance.governorId === null || isBoundedString(instance.governorId, MAX_SAVE_IDENTIFIER_LENGTH))) return true;
    if (instance.specialty !== undefined && (typeof instance.specialty !== 'string'
      || !(SPECIALTIES as readonly string[]).includes(instance.specialty))) return true;
    if (instance.granary !== undefined && (!isSafeInteger(instance.granary) || instance.granary < 1 || instance.granary > 3000)) return true;
    const buildings = instance.buildings;
    if (!isRecord(buildings) || !hasOnlyKeys(buildings, BUILDINGS)) return true;
    return BUILDINGS.some((building) => !isInteger(buildings[building])
      || Number(buildings[building]) < 0 || Number(buildings[building]) > 3);
  })) return false;
  if (FACTION_IDS.some((id) => {
    const faction = state.factions?.[id];
    if (!isRecord(faction) || !hasOnlyKeys(faction, FACTION_STATE_KEYS)
      || faction.id !== id || !Array.isArray(faction.roster) || faction.roster.length > allGenerals.length
      || !isSafeInteger(faction.gold) || faction.gold < 0
      || !isSafeInteger(faction.food) || faction.food < 0) return true;
    if (faction.imperialRank !== undefined && (typeof faction.imperialRank !== 'string'
      || !(IMPERIAL_RANK_ORDER as readonly string[]).includes(faction.imperialRank))) return true;
    if (faction.taxPolicy !== undefined && faction.taxPolicy !== 'light' && faction.taxPolicy !== 'heavy') return true;
    const maxActions = faction.imperialRank
      ? IMPERIAL_RANKS[faction.imperialRank as ImperialRank].maxActions
      : ACTIONS_PER_TURN;
    if (!Number.isInteger(faction.actionPoints) || Number(faction.actionPoints) < 0 || Number(faction.actionPoints) > maxActions) return true;
    if (!isSafeInteger(faction.renown) || faction.renown < 0 || typeof faction.active !== 'boolean') return true;
    if (faction.unlockedTraits !== undefined && (!Array.isArray(faction.unlockedTraits)
      || faction.unlockedTraits.some((trait) => typeof trait !== 'string' || !PUK_TRAIT_IDS.includes(trait))
      || new Set(faction.unlockedTraits).size !== faction.unlockedTraits.length)) return true;
    if (faction.treasury !== undefined && (!Array.isArray(faction.treasury)
      || faction.treasury.some((treasureId) => typeof treasureId !== 'string' || !TREASURE_IDS.includes(treasureId))
      || new Set(faction.treasury).size !== faction.treasury.length)) return true;
    const technology = faction.technology;
    if (!isRecord(technology) || !hasOnlyKeys(technology, TECHNOLOGY_BRANCHES)
      || !TECHNOLOGY_BRANCHES.every((key) => Number.isInteger(technology[key]) && Number(technology[key]) >= 0 && Number(technology[key]) <= 3)) return true;
    if (!isRecord(faction.relations) || !isRecord(faction.treaties)) return true;
    if (faction.roster.some((generalId) => !isBoundedString(generalId, MAX_SAVE_IDENTIFIER_LENGTH) || !state.generals?.[generalId]
      || state.generals[generalId]?.faction !== id) || new Set(faction.roster).size !== faction.roster.length) return true;
    if (Object.entries(faction.relations).some(([other, relation]) => !isFactionId(other)
      || !isFiniteNumber(relation) || relation < -100 || relation > 100)) return true;
    return Object.entries(faction.treaties).some(([other, treaties]) => {
      if (!isFactionId(other) || other === id || !Array.isArray(treaties)
        || treaties.some((treaty) => treaty !== 'alliance' && treaty !== 'ceasefire')) return true;
      const reciprocalTreaties = state.factions?.[other]?.treaties?.[id];
      return treaties.some((treaty) => !Array.isArray(reciprocalTreaties) || !reciprocalTreaties.includes(treaty));
    });
  })) return false;
  if (allGenerals.some((general) => {
    const person = state.generals?.[general.id];
    return !isRecord(person) || !hasOnlyKeys(person, GENERAL_STATE_KEYS)
      || person.id !== general.id || !isNullableFactionId(person.faction) || !isNullableFactionId(person.capturedBy)
      || !isInteger(person.loyalty) || person.loyalty < 0 || person.loyalty > 100
      || !isInteger(person.injury) || person.injury < 0 || person.injury > 100
      || typeof person.usedThisBattle !== 'boolean'
      || typeof person.alive !== 'boolean'
      || !(person.governorCityId === null || isBoundedString(person.governorCityId, MAX_SAVE_IDENTIFIER_LENGTH))
      || (person.customTrait !== undefined && (typeof person.customTrait !== 'string' || !PUK_TRAIT_IDS.includes(person.customTrait)))
      || (person.statBonuses !== undefined && (!isRecord(person.statBonuses) || !hasOnlyKeys(person.statBonuses, GENERAL_STAT_KEYS)
        || Object.values(person.statBonuses).some((bonus) => !isSafeInteger(bonus) || bonus < 1 || bonus > 75)))
      || (person.treasureId !== undefined && (typeof person.treasureId !== 'string' || !TREASURE_IDS.includes(person.treasureId)))
      || (person.swornId !== undefined && (typeof person.swornId !== 'string' || !isKnownGeneralId(person.swornId)
        || person.swornId === general.id || state.generals?.[person.swornId]?.swornId !== general.id))
      || person.alive && person.faction !== null && !state.factions?.[person.faction]?.roster?.includes(general.id);
  })) return false;
  const seenTreasures = new Set<string>();
  for (const factionId of FACTION_IDS) {
    for (const treasureId of state.factions?.[factionId]?.treasury ?? []) {
      if (seenTreasures.has(treasureId)) return false;
      seenTreasures.add(treasureId);
    }
  }
  for (const general of allGenerals) {
    const equippedId = state.generals?.[general.id]?.treasureId;
    if (!equippedId) continue;
    if (seenTreasures.has(equippedId)) return false;
    seenTreasures.add(equippedId);
  }
  if (CITIES.some(({ id }) => {
    const city = state.cities![id];
    if (city.governorId === null) return false;
    const officer = state.generals![city.governorId];
    return !isKnownGeneralId(city.governorId) || !officer?.alive || officer.capturedBy !== null
      || !city.owner || officer.faction !== city.owner || officer.governorCityId !== id
      || !state.factions![city.owner].roster.includes(city.governorId);
  })) return false;
  if (allGenerals.some(({ id }) => {
    const officer = state.generals![id];
    if (officer.governorCityId === null) return false;
    return state.cities![officer.governorCityId]?.governorId !== id;
  })) return false;
  if (state.factions[state.playerFaction].roster.some((id) => !state.generals?.[id])) return false;
  if (state.phase === 'battle' !== Boolean(state.battle) || state.phase === 'ended' !== (state.outcome !== null)) return false;
  if (state.battle !== null && !isRecord(state.battle)) return false;
  if (state.battle && !isValidBattle(state.battle, state as GameState)) return false;
  return true;
}
function isValidBattle(value: unknown, state: GameState) {
  if (!isRecord(value) || !hasOnlyKeys(value, BATTLE_STATE_KEYS)
    || !isBoundedString(value.id, MAX_SAVE_IDENTIFIER_LENGTH)
    || !isBoundedString(value.sourceCityId, MAX_SAVE_IDENTIFIER_LENGTH)
    || !isBoundedString(value.targetCityId, MAX_SAVE_IDENTIFIER_LENGTH)) return false;
  const { playerFaction, cities } = state;
  const sourceDefinition = CITIES.find((city) => city.id === value.sourceCityId);
  const targetDefinition = CITIES.find((city) => city.id === value.targetCityId);
  const source = cities[value.sourceCityId];
  const target = cities[value.targetCityId];
  if (!sourceDefinition || !targetDefinition || !source || !target
    || sourceDefinition.id === targetDefinition.id
    || !sourceDefinition.neighbors.includes(targetDefinition.id)
    || source.owner !== playerFaction || target.owner === playerFaction) return false;
  if (!isRecord(value.attacker) || !hasOnlyKeys(value.attacker, BATTLE_SIDE_KEYS)
    || !isRecord(value.defender) || !hasOnlyKeys(value.defender, BATTLE_SIDE_KEYS)
    || value.attacker.faction !== playerFaction) return false;
  if (value.defender.faction !== target.owner) return false;
  const customIds = new Set((state.customGenerals ?? []).map((item) => item.id));
  const isKnownGeneralId = (id: string) => GENERAL_IDS.has(id) || customIds.has(id);
  const validCommander = (faction: FactionId | null, commanderId: string) => {
    if (!faction) return commanderId === '';
    if (!commanderId) return !state.factions[faction].roster.some((id) => {
      const officer = state.generals[id];
      return officer?.alive && officer.faction === faction && !officer.capturedBy;
    });
    const officer = state.generals[commanderId];
    return Boolean(isKnownGeneralId(commanderId) && officer?.alive && officer.faction === faction
      && !officer.capturedBy && state.factions[faction].roster.includes(commanderId));
  };
  const validLieutenant = (faction: FactionId | null, commanderId: string, lieutenantId: unknown) => {
    if (lieutenantId === undefined) return true;
    if (!faction || typeof lieutenantId !== 'string' || !isBoundedString(lieutenantId, MAX_SAVE_IDENTIFIER_LENGTH)) return false;
    if (!lieutenantId || lieutenantId === commanderId) return false;
    const officer = state.generals[lieutenantId];
    return Boolean(isKnownGeneralId(lieutenantId) && officer?.alive && officer.faction === faction
      && !officer.capturedBy && state.factions[faction].roster.includes(lieutenantId));
  };
  const validSide = (side: Record<string, unknown>) => isNullableFactionId(side.faction)
    && isSafeInteger(side.troops) && side.troops >= 0
    && isFiniteNumber(side.morale) && side.morale >= 0 && side.morale <= 100
    && isBoundedString(side.commanderId, MAX_SAVE_IDENTIFIER_LENGTH) && validCommander(side.faction, side.commanderId)
    && validLieutenant(side.faction, side.commanderId, side.lieutenantId)
    && ORDERS.includes(side.order as typeof ORDERS[number])
    && isInteger(side.skillCooldown) && side.skillCooldown >= 0 && side.skillCooldown <= 38
    && isFiniteNumber(side.skillBoost) && side.skillBoost >= 0 && side.skillBoost <= 0.8
    && (side.rallyCooldown === undefined || isFiniteNumber(side.rallyCooldown) && Number.isInteger(side.rallyCooldown) && side.rallyCooldown >= 0 && side.rallyCooldown <= 45)
    && (side.formation === undefined || FORMATIONS.includes(side.formation as typeof FORMATIONS[number]));
  return validSide(value.attacker) && validSide(value.defender)
    && isSafeInteger(value.originalAttacker) && value.originalAttacker > 0
    && isSafeInteger(value.originalDefender) && value.originalDefender >= 0
    && Number.isInteger(value.elapsedTicks) && Number(value.elapsedTicks) >= 0 && Number(value.elapsedTicks) <= 180
    && typeof value.isSiege === 'boolean' && typeof value.paused === 'boolean' && (value.speed === 1 || value.speed === 2)
    && (value.duelUsed === undefined || typeof value.duelUsed === 'boolean')
    && (value.tacticUsed === undefined || typeof value.tacticUsed === 'boolean')
    && value.outcome === null && Array.isArray(value.logs) && value.logs.length <= 8
    && value.logs.every((line) => isBoundedString(line, MAX_SAVE_TEXT_LENGTH));
}
async function readAllRecords(): Promise<SaveRecord[]> {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(STORE, 'readonly');
    const records = transaction.objectStore(STORE).getAll();
    const [result] = await Promise.all([requestResult(records), transactionDone(transaction)]);
    return Array.isArray(result) ? result.flatMap((record) => {
      const normalized = normalizeRecord(record);
      return normalized ? [normalized] : [];
    }) : [];
  } finally { db.close(); }
}
async function readRecord(slot: SaveSlot): Promise<SaveRecord | undefined> {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(STORE, 'readonly');
    const request = transaction.objectStore(STORE).get(slot);
    const [record] = await Promise.all([requestResult(request), transactionDone(transaction)]);
    return normalizeRecord(record, slot);
  } finally { db.close(); }
}
function normalizeRecord(value: unknown, expectedSlot?: SaveSlot): SaveRecord | undefined {
  if (!isRecord(value)) return undefined;
  const slot = isSaveSlot(value.slot) ? value.slot : expectedSlot;
  if (!slot || expectedSlot && slot !== expectedSlot || !validateSave(value.state)) return undefined;
  const updatedAt = isFiniteNumber(value.updatedAt) && value.updatedAt >= 0 ? value.updatedAt : 0;
  return { slot, updatedAt, state: value.state };
}
function nextSaveTimestamp(...records: (SaveRecord | undefined)[]) {
  const newestStoredTimestamp = records.reduce((newest, record) => Math.max(newest, record?.updatedAt ?? -1), -1);
  return Math.max(Date.now(), newestStoredTimestamp + 1);
}
function normalizeLegacyGameState(state: GameState): GameState {
  const needsBattleOrderMigration = state.battle && (state.battle.attacker.order === 'rally' || state.battle.defender.order === 'rally');
  const needsSiegeMigration = CITIES.some((city) => state.cities[city.id].siege === undefined);
  const pendingEvent = state.pendingEvent;
  const eventProfile = pendingEvent && Object.hasOwn(HISTORICAL_EVENT_PROFILES_BY_TITLE, pendingEvent.title)
    ? HISTORICAL_EVENT_PROFILES_BY_TITLE[pendingEvent.title] : undefined;
  const needsEventProfileMigration = Boolean(eventProfile && pendingEvent && !pendingEvent.outcomeProfile
    && eventProfile.choices.every((choice, index) => {
      const savedChoice = pendingEvent.choices[index];
      return savedChoice?.id === choice.id && savedChoice.label === choice.label && savedChoice.description === choice.description;
    }));
  const needsCampaignEffectsMigration = state.campaignEffects === undefined;
  if (!needsBattleOrderMigration && !needsSiegeMigration && !needsEventProfileMigration && !needsCampaignEffectsMigration) return state;
  const normalized = structuredClone(state);
  normalized.campaignEffects ??= [];
  for (const city of CITIES) {
    if (normalized.cities[city.id].siege === undefined) normalized.cities[city.id].siege = 0;
  }
  if (normalized.battle?.attacker.order === 'rally') normalized.battle.attacker.order = 'charge';
  if (normalized.battle?.defender.order === 'rally') normalized.battle.defender.order = 'hold';
  if (needsEventProfileMigration && normalized.pendingEvent && eventProfile) normalized.pendingEvent.outcomeProfile = eventProfile.id;
  return normalized;
}
function readFallbackRecord(slot: SaveSlot): SaveRecord | undefined {
  const serialized = localStorage.getItem(`${FALLBACK_PREFIX}${slot}`);
  if (!serialized) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized);
  } catch { return undefined; }
  const record = normalizeRecord(parsed, slot);
  if (record) return record;
  if (validateSave(parsed)) return { slot, updatedAt: 0, state: parsed };
  return undefined;
}
function readOptionalFallbackRecord(slot: SaveSlot) {
  try { return readFallbackRecord(slot); } catch { return undefined; }
}
function readAllFallbackRecords(): SaveRecord[] {
  return SAVE_SLOTS.flatMap((slot) => {
    const record = readFallbackRecord(slot);
    return record ? [record] : [];
  });
}
async function readStoredCopies<T>(indexedRequest: Promise<T>, readFallback: () => T) {
  const [indexed, fallback] = await Promise.allSettled([indexedRequest, Promise.resolve().then(readFallback)]);
  if (indexed.status === 'rejected' && fallback.status === 'rejected') throw new Error('无法读取本地存档，请重试。');
  return [
    indexed.status === 'fulfilled' ? indexed.value : undefined,
    fallback.status === 'fulfilled' ? fallback.value : undefined,
  ] as const;
}
export async function saveGame(state: GameState, slot: SaveSlot = 'autosave'): Promise<void> {
  const existingFallback = readOptionalFallbackRecord(slot);
  let existingIndexedRecord: SaveRecord | undefined;
  let writtenRecord: SaveRecord | undefined;
  try {
    const db = await openDatabase();
    try {
      const transaction = db.transaction(STORE, 'readwrite');
      const completed = transactionDone(transaction);
      const store = transaction.objectStore(STORE);
      const request = store.get(slot);
      request.onsuccess = () => {
        existingIndexedRecord = normalizeRecord(request.result, slot);
        writtenRecord = { slot, updatedAt: nextSaveTimestamp(existingIndexedRecord, existingFallback), state };
        store.put(writtenRecord);
      };
      await completed;
    } finally { db.close(); }
  } catch {
    const latestFallback = readOptionalFallbackRecord(slot);
    const fallbackRecord = { slot, updatedAt: nextSaveTimestamp(existingIndexedRecord, existingFallback, latestFallback), state };
    localStorage.setItem(`${FALLBACK_PREFIX}${slot}`, JSON.stringify(fallbackRecord));
    return;
  }
  if (!writtenRecord) throw new Error('存档事务未写入记录。');

  try {
    const latestFallback = readFallbackRecord(slot);
    if (!latestFallback || writtenRecord.updatedAt >= latestFallback.updatedAt) localStorage.removeItem(`${FALLBACK_PREFIX}${slot}`);
  } catch { /* Leave the fallback untouched when it cannot be checked. */ }
}
export async function loadGame(slot: SaveSlot = 'autosave'): Promise<GameState | null> {
  const [indexed, fallback] = await readStoredCopies(readRecord(slot), () => readFallbackRecord(slot));
  const latest = fallback && (!indexed || fallback.updatedAt > indexed.updatedAt) ? fallback : indexed;
  return latest ? normalizeLegacyGameState(latest.state) : null;
}
export async function listSaves(): Promise<SaveMetadata[]> {
  const [indexed, fallback] = await readStoredCopies(readAllRecords(), readAllFallbackRecords);
  const latestBySlot = new Map<SaveSlot, SaveRecord>();
  for (const record of [...(indexed ?? []), ...(fallback ?? [])]) {
    const previous = latestBySlot.get(record.slot);
    if (!previous || record.updatedAt > previous.updatedAt) latestBySlot.set(record.slot, record);
  }
  return [...latestBySlot.values()].map(({ slot, updatedAt, state }) => ({
    slot, updatedAt, turn: state.turn, year: state.year,
    faction: state.playerFaction, scenario: state.scenarioName,
  })).sort((a, b) => a.slot.localeCompare(b.slot));
}
export async function deleteSave(slot: SaveSlot): Promise<void> {
  try {
    const db = await openDatabase();
    try {
      const transaction = db.transaction(STORE, 'readwrite');
      const request = transaction.objectStore(STORE).delete(slot);
      await Promise.all([requestResult(request), transactionDone(transaction)]);
    }
    finally { db.close(); }
  } catch { /* Continue with browser storage fallback. */ }
  try { localStorage.removeItem(`${FALLBACK_PREFIX}${slot}`); } catch { /* Storage may be disabled. */ }
}
export function exportSave(state: GameState): string {
  return JSON.stringify({ format: 'qunxiong-zhi-save', version: 1, exportedAt: new Date().toISOString(), state }, null, 2);
}
export function parseImportedSave(text: string): GameState {
  if (text.length > MAX_IMPORT_FILE_SIZE) throw new Error('存档文件过大，无法导入。');
  let parsed: unknown;
  try { parsed = JSON.parse(text); }
  catch { throw new Error('文件不是有效的 JSON 存档。'); }
  let candidate: unknown = parsed;
  if (isRecord(parsed) && 'format' in parsed) {
    if (parsed.format !== 'qunxiong-zhi-save' || parsed.version !== 1) throw new Error('存档格式或版本不受支持。');
    candidate = parsed.state;
  } else if (isRecord(parsed) && 'state' in parsed && 'version' in parsed) {
    if (parsed.version !== 1) throw new Error('存档版本不受支持。');
    candidate = parsed.state;
  }
  if (!validateSave(candidate)) throw new Error('存档内容无效或不完整。');
  return normalizeLegacyGameState(candidate);
}
export function saveSlotName(slot: SaveSlot) {
  return slot === 'autosave' ? '自动存档' : `手动存档 ${slot.slice(-1)}`;
}
