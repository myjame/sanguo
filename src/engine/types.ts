import type { Archetype, FactionId, ScenarioDefinition } from '../data/content';
import type { HistoricalEventChoiceId, HistoricalEventProfileId } from '../data/historical-events';
import type { CustomGeneralDefinition } from './custom-generals';

export type GamePhase = 'planning' | 'battle' | 'ended';
export type GameDifficulty = 'story' | 'standard' | 'veteran';
export type GameOutcome = 'victory' | 'defeat' | null;
export type Order = 'charge' | 'hold' | 'flank' | 'rally';
export type UnitFormation = 'standard' | 'spear' | 'halberd' | 'cavalry' | 'crossbow' | 'siege';
export type DuelStance = 'power' | 'swift' | 'feint';
export type DebateCard = 'logic' | 'passion' | 'interest';
export type CityBuilding = 'farm' | 'market' | 'barracks' | 'wall' | 'academy';
export type CitySpecialty = 'granary' | 'mint' | 'armory' | 'citadel' | 'academy_hall';
export type ImperialRank = 'prefect' | 'governor' | 'general' | 'duke' | 'prince' | 'emperor';
export type DecreeKind = 'tuntian' | 'jianbi' | 'anmin' | 'dayue';
export type GeneralStatKey = 'warfare' | 'strategy' | 'governance' | 'charisma';
export type SiegePressure = 0 | 1 | 2 | 3;
export type Treaty = 'alliance' | 'ceasefire';
export type StratagemKind = 'rumor' | 'fire' | 'raid';

export interface ScoutReport {
  cityId: string;
  factionId: FactionId;
  /** Inclusive strategic turn through which attacks on this city still gain the scout bonus. */
  untilTurn: number;
}
export interface MusterOrder {
  cityId: string;
  factionId: FactionId;
  /** Inclusive strategic turn through which this city still gains the muster defense bonus. */
  untilTurn: number;
}

export interface CityState {
  id: string;
  owner: FactionId | null;
  troops: number;
  morale: number;
  fort: number;
  prosperity: number;
  order: number;
  development: number;
  governorId: string | null;
  buildings: Record<CityBuilding, number>;
  siege: SiegePressure;
  /** Optional grain kept in the city granary. Omitted until grain is stored. */
  granary?: number;
  /** Optional SAN11 PUK absorbed regional district specialty. */
  specialty?: CitySpecialty;
}
export interface GeneralState {
  id: string;
  faction: FactionId | null;
  loyalty: number;
  injury: number;
  capturedBy: FactionId | null;
  governorCityId: string | null;
  usedThisBattle: boolean;
  alive: boolean;
  /** Optional SAN11 PUK secret trait granted via ability research. */
  customTrait?: string;
  /** Optional SAN11 PUK stat training bonuses. */
  statBonuses?: Partial<Record<GeneralStatKey, number>>;
  /** Optional equipped legendary treasure ID. */
  treasureId?: string;
  /** Optional sworn sibling officer ID (reciprocal oath). */
  swornId?: string;
}
export interface FactionState {
  id: FactionId;
  gold: number;
  food: number;
  actionPoints: number;
  roster: string[];
  relations: Partial<Record<FactionId, number>>;
  treaties: Partial<Record<FactionId, Treaty[]>>;
  technology: { logistics: number; warfare: number; administration: number };
  renown: number;
  active: boolean;
  /** Optional SAN11 PUK secret traits unlocked for officer granting. */
  unlockedTraits?: string[];
  /** Optional unequipped legendary treasure IDs in faction vault. */
  treasury?: string[];
  /** Optional court/imperial dignity rank unlocked by territory & renown. */
  imperialRank?: ImperialRank;
  /** Optional tax decree. Omitted means the standard levy, so older saves stay unchanged. */
  taxPolicy?: 'light' | 'heavy';
}
export interface BattleSide {
  faction: FactionId | null;
  troops: number;
  morale: number;
  commanderId: string;
  order: Order;
  skillCooldown: number;
  skillBoost: number;
  /** Optional for battle saves created before rally recovery was added. */
  rallyCooldown?: number;
  /** Optional specialized SAN11 unit formation chosen for battle. */
  formation?: UnitFormation;
  /** Optional vice-commander serving alongside the primary general. */
  lieutenantId?: string;
}
export interface BattleState {
  id: string;
  sourceCityId: string;
  targetCityId: string;
  attacker: BattleSide & { faction: FactionId };
  defender: BattleSide;
  originalAttacker: number;
  originalDefender: number;
  elapsedTicks: number;
  isSiege: boolean;
  paused: boolean;
  speed: 1 | 2;
  outcome: 'attacker' | 'defender' | null;
  logs: string[];
  /** Optional for battle saves created before commander duels were added. */
  duelUsed?: boolean;
  /** Optional for battle saves created before battlefield tactics were added. */
  tacticUsed?: boolean;
}
export interface GameLogEntry {
  id: string;
  turn: number;
  kind: 'system' | 'economy' | 'diplomacy' | 'battle' | 'event';
  text: string;
}
export interface CampaignEffect {
  id: string;
  sourceEventId: string;
  title: string;
  description: string;
  factionId: FactionId;
  remainingSeasons: number;
  kind: 'food-income' | 'defense-power' | 'order-recovery';
  amount: number;
  cityIds: string[];
}
export type HistoricalEventChoice = HistoricalEventChoiceId;
export interface PendingHistoricalEvent {
  id: string;
  title: string;
  description: string;
  year: number;
  choices: Array<{ id: HistoricalEventChoice; label: string; description: string }>;
  /** Optional so pending events in earlier V1 saves keep their original effects. */
  outcomeProfile?: HistoricalEventProfileId;
}
export interface GameState {
  schemaVersion: 1;
  scenarioId: string;
  scenarioName: string;
  playerFaction: FactionId;
  difficulty: GameDifficulty;
  turn: number;
  year: number;
  season: 0 | 1 | 2 | 3;
  phase: GamePhase;
  outcome: GameOutcome;
  cities: Record<string, CityState>;
  factions: Record<FactionId, FactionState>;
  generals: Record<string, GeneralState>;
  battle: BattleState | null;
  selectedCityId: string;
  log: GameLogEntry[];
  eventIndex: number;
  rngSeed: number;
  /** Optional so schema-version-1 saves made before historical choices remain loadable. */
  pendingEvent?: PendingHistoricalEvent | null;
  /** Optional so existing schema-version-1 saves migrate to an empty modifier list. */
  campaignEffects?: CampaignEffect[];
  /** Records whether cheat commands intervened in this campaign. */
  cheatUsed?: boolean;
  /** Cross-era hero gathering mode: all canonical officers remain immortal & recruitable. */
  eternalRoster?: boolean;
  /** Optional Web challenge contract with turn deadline. */
  challengeGoal?: { title: string; maxTurns: number; startTurn: number };
  /** Player-authored SAN11 PUK custom heroes active in this campaign. */
  customGenerals?: CustomGeneralDefinition[];
  /** Last turn an imperial decree was issued (4-turn cooldown). */
  lastDecreeTurn?: number;
  /** Active scout reports. Omitted until the player sends scouts, so older saves stay valid. */
  scouts?: ScoutReport[];
  /** Active city musters. Omitted until a city is placed on alert. */
  musters?: MusterOrder[];
}
export type GameCommand =
  | { type: 'HISTORICAL_EVENT_CHOICE'; eventId: string; choice: HistoricalEventChoice; cityId?: string }
  | { type: 'CHEAT'; effect: 'supplies'; resource: 'gold' | 'food'; amount: number }
  | { type: 'CHEAT'; effect: 'troops'; cityId: string; amount: number }
  | { type: 'CHEAT'; effect: 'restore-actions' }
  | { type: 'CHEAT'; effect: 'develop-city'; cityId: string }
  | { type: 'CHEAT'; effect: 'recruit-general'; cityId: string; generalId: string }
  | { type: 'CHEAT'; effect: 'technology' }
  | { type: 'CHEAT'; effect: 'develop-all-cities' }
  | { type: 'CHEAT'; effect: 'heal-roster' }
  | { type: 'CHEAT'; effect: 'max-relations' }
  | { type: 'CHEAT'; effect: 'capture-city'; cityId: string }
  | { type: 'CHEAT'; effect: 'weaken-city'; cityId: string }
  | { type: 'CHEAT'; effect: 'add-renown'; amount: number }
  | { type: 'CHEAT'; effect: 'buff-general'; generalId: string }
  | { type: 'CHEAT'; effect: 'unlock-all-puk' }
  | { type: 'CHEAT'; effect: 'pacify-all' }
  | { type: 'CHEAT'; effect: 'instant-victory' }
  | { type: 'CHEAT'; effect: 'grant-all-treasures' }
  | { type: 'CHEAT'; effect: 'toggle-eternal' }
  | { type: 'CHEAT'; effect: 'swear-top-generals' }
  | { type: 'CHEAT'; effect: 'spawn-custom-god'; name?: string }
  | { type: 'CHEAT'; effect: 'free-decree'; decree?: DecreeKind }
  | { type: 'CHEAT'; effect: 'scout-all' }
  | { type: 'CHEAT'; effect: 'set-tax'; policy: 'light' | 'standard' | 'heavy' }
  | { type: 'CHEAT'; effect: 'relieve-all' }
  | { type: 'CHEAT'; effect: 'muster-all' }
  | { type: 'CHEAT'; effect: 'conscript-fill' }
  | { type: 'CHEAT'; effect: 'feast-all' }
  | { type: 'CHEAT'; effect: 'fill-granary' }
  | { type: 'CHEAT'; effect: 'comfort-all' }
  | { type: 'CHEAT'; effect: 'drill-all' }
  | { type: 'CHEAT'; effect: 'rest-all' }
  | { type: 'CHEAT'; effect: 'forage-all' }
  | { type: 'CHEAT'; effect: 'repair-all' }
  | { type: 'CHEAT'; effect: 'border-market' }
  | { type: 'CHEAT'; effect: 'settle-all' }
  | { type: 'CHEAT'; effect: 'tribute' }
  | { type: 'CHEAT'; effect: 'buy-mounts' }
  | { type: 'CHEAT'; effect: 'harass-borders' }
  | { type: 'CHEAT'; effect: 'dredge-all' }
  | { type: 'CHEAT'; effect: 'levy-labor' }
  | { type: 'CHEAT'; effect: 'disband-troops' }
  | { type: 'CHEAT'; effect: 'survey-fields' }
  | { type: 'CHEAT'; effect: 'govern-all' }
  | { type: 'CHEAT'; effect: 'raise-daredevils' }
  | { type: 'CHEAT'; effect: 'mint-coin' }
  | { type: 'CHEAT'; effect: 'buy-oxen' }
  | { type: 'CHEAT'; effect: 'boil-salt' }
  | { type: 'CHEAT'; effect: 'farm-fields' }
  | { type: 'CHEAT'; effect: 'gather-herbs' }
  | { type: 'CHEAT'; effect: 'light-beacons' }
  | { type: 'CHEAT'; effect: 'sell-grain' }
  | { type: 'CHEAT'; effect: 'drill-archery' }
  | { type: 'CHEAT'; effect: 'courtesy-governors' }
  | { type: 'CHEAT'; effect: 'develop-cities' }
  | { type: 'CHEAT'; effect: 'collect-tariffs' }
  | { type: 'CHEAT'; effect: 'stage-hunts' }
  | { type: 'CHEAT'; effect: 'raise-volunteers' }
  | { type: 'CHEAT'; effect: 'cast-nets' }
  | { type: 'CHEAT'; effect: 'host-banquets' }
  | { type: 'DEPLOY_CUSTOM_GENERAL'; general: CustomGeneralDefinition }
  | { type: 'ISSUE_DECREE'; decree: DecreeKind }
  | { type: 'RAISE_TROOPS'; cityId: string; amount: number }
  | { type: 'CONSCRIPT_CITY'; cityId: string }
  | { type: 'TRAIN_TROOPS'; cityId: string }
  | { type: 'DRILL_CITY'; cityId: string }
  | { type: 'REST_CITY'; cityId: string }
  | { type: 'FORAGE_CITY'; cityId: string }
  | { type: 'REPAIR_WALL'; cityId: string }
  | { type: 'BORDER_MARKET'; cityId: string }
  | { type: 'SETTLE_REFUGEES'; cityId: string }
  | { type: 'FEAST_CITY'; cityId: string }
  | { type: 'TRIAGE_CITY'; cityId: string }
  | { type: 'STOCK_GRANARY'; cityId: string }
  | { type: 'WITHDRAW_GRANARY'; cityId: string }
  | { type: 'TRADE_SUPPLIES'; action: 'buy-food' | 'sell-food'; amount: number }
  | { type: 'DEVELOP_CITY'; cityId: string; building: CityBuilding }
  | { type: 'ABSORB_CITY_FACILITY'; cityId: string; specialty: CitySpecialty }
  | { type: 'PATROL_CITY'; cityId: string }
  | { type: 'RELIEVE_CITY'; cityId: string }
  | { type: 'MUSTER_CITY'; cityId: string }
  | { type: 'SCOUT_CITY'; fromId: string; targetId: string }
  | { type: 'SET_TAX'; policy: 'light' | 'standard' | 'heavy' }
  | { type: 'STRATAGEM'; fromId: string; targetId: string; kind: StratagemKind; commanderId: string }
  | { type: 'RECRUIT_GENERAL'; generalId: string; cityId: string }
  | { type: 'REWARD_GENERAL'; generalId: string }
  | { type: 'GRANT_GENERAL_TRAIT'; generalId: string; trait: string }
  | { type: 'TRAIN_GENERAL'; generalId: string; stat: GeneralStatKey }
  | { type: 'PERSUADE_PRISONER'; generalId: string }
  | { type: 'RELEASE_PRISONER'; generalId: string }
  | { type: 'MOVE_TROOPS'; fromId: string; toId: string; amount: number }
  | { type: 'START_ATTACK'; fromId: string; toId: string; amount: number; commanderId: string; lieutenantId?: string; mode?: 'manual' | 'auto'; formation?: UnitFormation }
  | { type: 'APPOINT_GOVERNOR'; cityId: string; generalId: string | null }
  | { type: 'DIPLOMACY'; target: FactionId; offer: 'improve' | 'alliance' | 'ceasefire' | 'break' }
  | { type: 'DIPLOMACY_EXCHANGE'; target: FactionId; action: 'gift-gold' | 'gift-food' | 'request-food' | 'ransom-prisoner'; prisonerId?: string; swapPrisonerId?: string }
  | { type: 'DIPLOMACY_DEBATE'; target: FactionId; envoyId: string; goal: 'alliance' | 'ceasefire'; cards: [DebateCard, DebateCard, DebateCard] }
  | { type: 'DIPLOMACY_COALITION'; target: FactionId }
  | { type: 'RESEARCH_TECH'; branch: 'logistics' | 'warfare' | 'administration' }
  | { type: 'RESEARCH_PUK_TRAIT'; trait: string }
  | { type: 'SEARCH_TREASURE'; cityId: string; searcherId: string }
  | { type: 'BESTOW_TREASURE'; generalId: string; treasureId: string | null }
  | { type: 'SWORN_BROTHERHOOD'; generalId: string; partnerId: string }
  | { type: 'PROMOTE_RANK' }
  | { type: 'PRESENT_TRIBUTE' }
  | { type: 'BUY_MOUNTS'; cityId: string }
  | { type: 'HARASS_BORDER'; cityId: string }
  | { type: 'DREDGE_CITY'; cityId: string }
  | { type: 'LEVY_LABOR'; cityId: string }
  | { type: 'DISBAND_TROOPS'; cityId: string }
  | { type: 'SURVEY_FIELDS'; cityId: string }
  | { type: 'GOVERN_CITY'; cityId: string }
  | { type: 'RAISE_DAREDEVILS'; cityId: string }
  | { type: 'MINT_COIN'; cityId: string }
  | { type: 'BUY_OXEN'; cityId: string }
  | { type: 'BOIL_SALT'; cityId: string }
  | { type: 'FARM_FIELDS'; cityId: string }
  | { type: 'GATHER_HERBS'; cityId: string }
  | { type: 'LIGHT_BEACON'; cityId: string }
  | { type: 'SELL_GRAIN'; cityId: string }
  | { type: 'DRILL_ARCHERY'; cityId: string }
  | { type: 'COURTESY_GOVERNOR'; cityId: string }
  | { type: 'IMPROVE_WARDS'; cityId: string }
  | { type: 'COLLECT_TARIFF'; cityId: string }
  | { type: 'STAGE_HUNT'; cityId: string }
  | { type: 'RAISE_VOLUNTEERS'; cityId: string }
  | { type: 'CAST_NET'; cityId: string }
  | { type: 'HOST_BANQUET'; cityId: string }
  | { type: 'BATTLE_ORDER'; order: Order }
  | { type: 'BATTLE_SKILL' }
  | { type: 'BATTLE_DUEL'; stance?: DuelStance }
  | { type: 'BATTLE_TACTIC' }
  | { type: 'BATTLE_PAUSE' }
  | { type: 'BATTLE_SPEED' }
  | { type: 'BATTLE_TICK' }
  | { type: 'BATTLE_RETREAT' }
  | { type: 'BATTLE_AUTO_RESOLVE' }
  | { type: 'BATTLE_CHEAT'; effect: 'morale-max' | 'reinforce' | 'instant-win' | 'demoralize-enemy' }
  | { type: 'END_TURN' }
  | { type: 'SELECT_CITY'; cityId: string };
export interface CommandResult {
  state: GameState;
  error?: string;
}
export interface ScenarioSeed {
  scenario: ScenarioDefinition;
  playerFaction: FactionId;
  seed?: number;
}
export const BUILDING_COSTS: Record<CityBuilding, { gold: number; food: number; name: string; description: string }> = {
  farm: { gold: 170, food: 0, name: '屯田设施', description: '增加季节粮草产出。' },
  market: { gold: 230, food: 0, name: '商贸街市', description: '提升金钱收入与城池繁荣。' },
  barracks: { gold: 250, food: 80, name: '征募营地', description: '降低本城募兵花费，便于补充驻军。' },
  wall: { gold: 300, food: 0, name: '加固城防', description: '提升守城优势与耐久。' },
  academy: { gold: 280, food: 0, name: '讲武学舍', description: '每季额外恢复秩序，逐步带动城池繁荣。' },
};
export const SEASONS = ['春', '夏', '秋', '冬'] as const;
export const ACTIONS_PER_TURN = 2;
export const CHEAT_INCREMENT_LIMIT = 5_000_000;
export const CHEAT_STOCK_LIMIT = 9_999_999;
export const TROOP_RECRUIT_COST = { gold: 120, food: 160, amount: 500 };
export const CONSCRIPT_COST = { gold: 70, food: 220, amount: 500, moraleDrop: 8, orderDrop: 4, minMorale: 15, minOrder: 20 };
export const CONSCRIPT_CHEAT_AMOUNT = 2_000;
export const MAX_CITY_RECRUITMENT_TROOPS = 120_000;
export const GENERAL_RECRUIT_COST = { gold: 360, action: 1 };
export const PATROL_COST = { gold: 100 };
export const RELIEF_COST = { food: 400 };
export const MUSTER_GOLD_COST = 120;
export const MUSTER_DEFENSE_BONUS = 0.12;
/** A muster covers the turn it is ordered and the next two turns. */
export const MUSTER_DURATION = 2;
export const TRAIN_TROOPS_COST = { gold: 60 };
export const DRILL_COST = { food: 120, moraleGain: 8, minTroops: 300 };
export const REST_COST = { food: 80, moraleGain: 6, minTroops: 200 };
export const FORAGE_YIELD = [280, 220, 360, 160] as const;
export const FORAGE_MORALE_DROP = 4;
export const FORAGE_MIN_TROOPS = 200;
export const FORAGE_MIN_MORALE = 30;
export const REPAIR_COST = { gold: 180 };
export const FORT_CAP = 7;
export const BORDER_MARKET_COST = { gold: 150, friendlyFood: 320, coldFood: 220, relationGain: 4 };
export const SETTLE_COST = { food: 200, prosperityGain: 4, orderGain: 1 };
export const TRIBUTE_COST = { gold: 200, renown: 30 };
export const TRIBUTE_CHEAT_RENOWN = 300;
export const MOUNT_COST = { gold: 100, troops: 200, moraleGain: 2 };
export const MOUNT_CHEAT_TROOPS = 2_000;
export const HARASS_COST = { gold: 80, moraleDrop: 6, orderDrop: 4, renown: 8, floor: 15 };
export const DREDGE_COST = { gold: 220, prosperityGain: 3, orderGain: 2 };
export const LEVY_COST = { orderDrop: 5, goldGain: 180, minOrder: 40 };
export const DISBAND_COST = { troops: 300, minTroops: 500, foodGain: 160, moraleGain: 3 };
export const SURVEY_COST = { gold: 90, prosperityGain: 2, orderGain: 2 };
export const GOVERN_COST = { gold: 120, orderGain: 6 };
export const DAREDEVIL_COST = { gold: 80, food: 60, troops: 150, moraleDrop: 2, minMorale: 20 };
export const DAREDEVIL_CHEAT_TROOPS = 1_500;
export const MINT_COST = { prosperityDrop: 3, goldGain: 250, minProsperity: 30 };
export const OXEN_COST = { gold: 140, prosperityGain: 3 };
export const SALT_COST = { gold: 100, foodGain: 280 };
export const FARM_COST = { gold: 60, foodGain: 220 };
export const HERB_COST = { gold: 50, moraleGain: 5, minTroops: 100 };
export const BEACON_COST = { gold: 80, orderGain: 3, moraleGain: 2, minTroops: 100 };
export const GRAIN_SALE = { food: 240, goldGain: 160 };
export const ARCHERY_COST = { gold: 70, food: 40, moraleGain: 4, minTroops: 250 };
export const COURTESY_COST = { gold: 80, loyaltyGain: 6 };
export const DEVELOP_COST = { gold: 120 };
export const DEVELOP_CAP = 6;
export const TARIFF_COST = { goldGain: 90, orderDrop: 2, minOrder: 50, minProsperity: 40 };
export const HUNT_COST = { food: 50, moraleGain: 3, orderGain: 1, minTroops: 200 };
export const VOLUNTEER_COST = { gold: 40, troops: 80, orderDrop: 1, minOrder: 55 };
export const FISH_COST = { gold: 70, foodGain: 200 };
export const BANQUET_COST = { food: 60, loyaltyGain: 4 };
export const FEAST_COST = { gold: 40, food: 180, moraleGain: 14, minTroops: 300 };
export const TRIAGE_COST = { gold: 40, food: 100, moraleGain: 12, orderGain: 2, maxMorale: 90, minTroops: 200 };
export const GRANARY_DEPOSIT = 500;
export const GRANARY_CAP = 3_000;
export const GRANARY_RESERVE = 300;
export const SCOUT_GOLD_COST = 80;
export const SCOUT_ATTACK_BONUS = 0.08;
/** A report covers the turn it is written and the next two turns. */
export const SCOUT_DURATION = 2;
export const TAX_POLICIES = {
  light: { name: '薄赋养民', goldRate: 0.85, orderDelta: 3, summary: '金钱 −15%，每季民心 +3' },
  standard: { name: '常赋', goldRate: 1, orderDelta: 0, summary: '依常例征收' },
  heavy: { name: '重赋充帑', goldRate: 1.22, orderDelta: -4, summary: '金钱 +22%，每季民心 −4' },
} as const;
export type TaxPolicy = keyof typeof TAX_POLICIES;
export const TRADE_AMOUNT_LIMIT = 50_000;
export const REWARD_GENERAL_COST = 150;
export const PERSUADE_PRISONER_COST = 180;
export const STRATAGEM_COSTS: Record<StratagemKind, { gold: number; name: string; description: string }> = {
  rumor: { gold: 160, name: '流言离间', description: '动摇敌城民心、士气与守将忠诚。' },
  fire: { gold: 220, name: '火计焚营', description: '焚毁敌军 10%–18% 兵力并加剧围城。' },
  raid: { gold: 180, name: '夜袭扰粮', description: '挫伤敌军士气、消耗敌方粮草并加剧围城。' },
};
export const GENERAL_ARCHETYPES: Archetype[] = ['warlord', 'warrior', 'strategist', 'governor', 'cavalry', 'naval'];
export const UNIT_FORMATIONS: Record<UnitFormation, { name: string; glyph: string; baseGold: number; summary: string }> = {
  standard: { name: '常备正兵', glyph: '兵', baseGold: 0, summary: '均衡列阵，无额外整备花费。' },
  spear: { name: '精锐枪兵', glyph: '枪', baseGold: 60, summary: '螺旋突刺：克制骑兵 +18%，平原战力 +6%。' },
  halberd: { name: '重甲戟兵', glyph: '戟', baseGold: 70, summary: '大盾横扫：克制枪兵 +18%，所受兵损 −10%，山地关隘 +8%。' },
  cavalry: { name: '西凉铁骑', glyph: '骑', baseGold: 90, summary: '突击奔袭：克制戟兵 +18%，平原战力 +12%（山地江河 −10%）。' },
  crossbow: { name: '元戎强弩', glyph: '弩', baseGold: 80, summary: '齐射楼船：远程战力 +12%，江河沿海再 +12%。' },
  siege: { name: '冲车井阑', glyph: '械', baseGold: 110, summary: '攻城破垣：攻城战力 +22%，攻城受挫额外施加围城压力（野战 −12%）。' },
};
export const DUEL_STANCES: Record<DuelStance, { name: string; summary: string }> = {
  power: { name: '全力一击', summary: '以力破巧，克制疾风连刺。' },
  swift: { name: '疾风连刺', summary: '快攻抢先，克制诱敌伪退。' },
  feint: { name: '诱敌伪退', summary: '虚招反制，克制全力一击。' },
};
export const CITY_SPECIALTIES: Record<CitySpecialty, { name: string; glyph: string; building: CityBuilding; gold: number; food: number; description: string }> = {
  granary: { name: '军屯大仓', glyph: '仓', building: 'farm', gold: 420, food: 0, description: '需 3 级屯田：本城粮草产出 +32%，且免受敌军夜袭损粮。' },
  mint: { name: '大商铸币局', glyph: '铸', building: 'market', gold: 480, food: 0, description: '需 3 级街市：本城金钱产出 +32%，每季繁荣额外 +1.2。' },
  armory: { name: '神机武库', glyph: '武', building: 'barracks', gold: 460, food: 160, description: '需 3 级营地：募兵花费再降 20%，出征五兵科整备免费。' },
  citadel: { name: '瓮城巨垣', glyph: '垣', building: 'wall', gold: 520, food: 0, description: '需 3 级城防：守城战力额外 +22%，敌方对本城计略成功率 −18%。' },
  academy_hall: { name: '稷下大书院', glyph: '院', building: 'academy', gold: 450, food: 0, description: '需 3 级学舍：每季民心 +2.5、士气 +1.5，每年冬入春声望 +15。' },
};
export const GRANT_TRAIT_COST = 180;
export const TRAIN_GENERAL_COST = 220;
export const GENERAL_STAT_LABELS: Record<GeneralStatKey, string> = {
  warfare: '武力',
  strategy: '智力',
  governance: '政务',
  charisma: '魅力',
};
export const DEBATE_CARDS: Record<DebateCard, { name: string; beats: DebateCard; summary: string }> = {
  logic: { name: '道理', beats: 'passion', summary: '据理力争，克破「情义」。' },
  passion: { name: '情义', beats: 'interest', summary: '晓以信义，克破「利害」。' },
  interest: { name: '利害', beats: 'logic', summary: '剖析得失，克破「道理」。' },
};
export const DIPLOMACY_EXCHANGE_COSTS = {
  giftGold: 300,
  giftFood: 600,
  requestFood: 900,
  ransomGold: 320,
  debateGold: 100,
} as const;
export const SEARCH_TREASURE_COST = 240;
export const SWORN_OATH_COST = 300;
export const COALITION_CRUSADE_COST = 360;
export const IMPERIAL_RANK_ORDER: readonly ImperialRank[] = ['prefect', 'governor', 'general', 'duke', 'prince', 'emperor'];
export const IMPERIAL_RANKS: Record<ImperialRank, { name: string; minCities: number; minRenown: number; maxActions: number; goldBonus: number }> = {
  prefect: { name: '校尉', minCities: 0, minRenown: 0, maxActions: 2, goldBonus: 0 },
  governor: { name: '州牧', minCities: 3, minRenown: 180, maxActions: 2, goldBonus: 60 },
  general: { name: '大将军', minCities: 6, minRenown: 380, maxActions: 2, goldBonus: 120 },
  duke: { name: '国公', minCities: 10, minRenown: 650, maxActions: 3, goldBonus: 180 },
  prince: { name: '诸侯王', minCities: 16, minRenown: 1000, maxActions: 3, goldBonus: 260 },
  emperor: { name: '九五至尊', minCities: 24, minRenown: 1500, maxActions: 3, goldBonus: 360 },
};
export const DECREE_GOLD_COST = 260;
export const DECREE_COOLDOWN_TURNS = 4;
export const DECREE_DEFS: Record<DecreeKind, { name: string; seal: string; summary: string }> = {
  tuntian: { name: '屯田垦荒诏', seal: '屯', summary: '全境城池繁荣 +3%，并附 4 季每季 +480 粮草屯田增益。' },
  jianbi: { name: '坚壁清野诏', seal: '壁', summary: '全境城池士气 +8，并附 4 季守城战力 +22% 防御增益。' },
  anmin: { name: '招贤安民诏', seal: '安', summary: '麾下在阵武将忠诚 +8，并附 4 季全境民心每季额外 +5 恢复。' },
  dayue: { name: '大阅募勇诏', seal: '阅', summary: '所选主城立即补充 1,200 精兵、军心升至 100 并解除围城压力。' },
};
