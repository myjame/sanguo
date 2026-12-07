import { CITIES, CITY_BY_ID, FACTIONS, GENERAL_BY_ID as GENERAL_STATS, PUK_SECRET_TRAITS, TREASURE_BY_ID, type FactionId, type GeneralDefinition } from '../data/content';
import { HISTORICAL_EVENT_PROFILES_BY_ID } from '../data/historical-events';
import {
  applyCommandToDraft, estimateStratagemSuccess, getAvailableCommanders, getAvailableGeneralCandidates, getCityIncome, getCityIncomeWithGovernor, getEndTurnBlockReason, getFactionMaxActions, getNextImperialRank, getTroopTotal,
  AUTOMATED_ALLIANCE_ACCEPTANCE_THRESHOLD, getDiplomacyAcceptanceChance, getOwnedCities, getRecruitablePrisoners, getRecruitTroopCost, getScenarioObjectiveProgress, isTreatyProtected,
  applyAutoAttackToDraft, simulateCommands,
} from './engine';
import { BUILDING_COSTS, CITY_SPECIALTIES, GENERAL_RECRUIT_COST, IMPERIAL_RANKS, PATROL_COST, STRATAGEM_COSTS, type CityBuilding, type CitySpecialty, type CityState, type GameCommand, type GameState } from './types';

export type AutomationPreset = 'balanced' | 'stewardship' | 'defense' | 'unification';
export type AutomationExpansionRisk = 'cautious' | 'balanced' | 'bold';
export type AutomationFoodReserve = 300 | 900 | 1800;
export type AutomationHistoricalEventPolicy = 'automatic' | 'relief' | 'mobilize' | 'diplomacy' | 'pause';
export const AUTOMATION_TURN_CHOICES = [1, 4, 12, 24, 48, 96] as const;
export const AUTOMATION_TROOP_CAP_CHOICES = [14_000, 30_000, 60_000, 120_000] as const;
export type AutomationTroopCap = (typeof AUTOMATION_TROOP_CAP_CHOICES)[number];
type AutomationPolicy = 'governors' | 'patrol' | 'research' | 'generals' | 'construction' | 'troops' | 'reinforcements' | 'diplomacy' | 'stratagem' | 'expansion';
type TargetRouteDistances = ReadonlyMap<string, number> | undefined;

function applyPlannedCommand(state: GameState, command: GameCommand) {
  const error = applyCommandToDraft(state, command);
  if (error) throw new Error(`自动方案生成的军令无法执行：${error}`);
}

function getTargetRouteDistances(state: GameState, targetId: string, breakTreatiesForObjectives: boolean) {
  const breakableObjectives = breakTreatiesForObjectives ? getScenarioObjectiveProgress(state).requiredCityIds : [];
  const isPassable = (cityId: string) => {
    const { owner } = state.cities[cityId];
    return owner === null || owner === state.playerFaction || breakableObjectives.includes(cityId)
      || !isTreatyProtected(state, state.playerFaction, owner);
  };
  const distances = new Map<string, number>();
  if (!isPassable(targetId)) return distances;

  distances.set(targetId, 0);
  const queue = [targetId];
  for (let index = 0; index < queue.length; index += 1) {
    const currentId = queue[index];
    const nextDistance = distances.get(currentId)! + 1;
    for (const neighborId of CITY_BY_ID[currentId].neighbors) {
      if (distances.has(neighborId) || !isPassable(neighborId)) continue;
      distances.set(neighborId, nextDistance);
      queue.push(neighborId);
    }
  }
  return distances;
}

function followsTargetRoute(distances: TargetRouteDistances, fromId: string, toId: string): boolean {
  if (!distances) return true;
  const fromDistance = distances.get(fromId);
  const toDistance = distances.get(toId);
  return fromDistance !== undefined && toDistance !== undefined && toDistance < fromDistance;
}

const MAX_EXPANSION_CASUALTY_SHARE: Record<AutomationExpansionRisk, number> = {
  cautious: 0.25,
  balanced: 0.5,
  bold: 0.75,
};
const EXPANSION_GARRISON_SHARE = 0.7;
const EXPANSION_ADVANTAGE: Record<AutomationExpansionRisk, number> = { cautious: 1.75, balanced: 1.55, bold: 1.25 };

interface SimulatedExpansionProposal {
  commands: GameCommand[];
  state: GameState;
}

export interface AutomationOptions {
  preset: AutomationPreset;
  expansionTargetCityId: string | null;
  turns: (typeof AUTOMATION_TURN_CHOICES)[number];
  foodReserve: AutomationFoodReserve;
  troopCap: AutomationTroopCap;
  expansionRisk: AutomationExpansionRisk;
  historicalEventPolicy: AutomationHistoricalEventPolicy;
  governors: boolean;
  patrolLowOrder: boolean;
  research: boolean;
  recruitGenerals: boolean;
  construction: boolean;
  recruitTroops: boolean;
  reinforceFronts: boolean;
  diplomacy: boolean;
  useStratagems: boolean;
  developSpecialties: boolean;
  breakTreatiesForObjectives: boolean;
  expansion: boolean;
}

export interface AutomationStep {
  turn: number;
  season: GameState['season'];
  command: GameCommand;
  label: string;
}

export interface AutomationCampaignSnapshot {
  gold: number;
  food: number;
  troops: number;
  objectiveCities: number;
}

export interface AutomationExpansionAssessment {
  turn: number;
  sourceCityId: string;
  targetCityId: string;
  reason: 'treaty' | 'strength' | 'troop-cap' | 'defeat' | 'losses' | 'ready' | 'unavailable';
  committedTroops: number;
  requiredGarrison?: number;
  expectedLossPercent?: number;
  riskLimitPercent?: number;
}

export interface AutomationReport {
  before: AutomationCampaignSnapshot;
  after: AutomationCampaignSnapshot;
  notes: string[];
  expansionChecks: number;
  assessments: AutomationExpansionAssessment[];
}

export interface AutomationPlan {
  commands: GameCommand[];
  steps: AutomationStep[];
  finalState: GameState;
  completedTurns: number;
  ownedCitiesBefore: number;
  ownedCitiesAfter: number;
  report: AutomationReport;
}

export interface AutomationRunResult {
  state: GameState;
  applied: number;
  error?: string;
}

export async function executeAutomationCommands(
  initialState: GameState,
  commands: readonly GameCommand[],
  signal: AbortSignal,
  onCheckpoint: (state: GameState, applied: number, total: number) => void,
  yieldControl: () => Promise<void>,
): Promise<AutomationRunResult> {
  const stoppedMessage = '自动推演已停止，已完成进度已保留。';
  if (!commands.length) return { state: initialState, applied: 0 };
  if (signal.aborted) return { state: initialState, applied: 0, error: stoppedMessage };
  if (initialState.phase === 'ended') return { state: initialState, applied: 0, error: '本局战役已经结束。' };

  const state = structuredClone(initialState);
  let applied = 0;
  for (const command of commands) {
    if (signal.aborted) return { state, applied, error: stoppedMessage };
    const error = applyCommandToDraft(state, command);
    if (error) {
      // Discard any partial writes by replaying the accepted prefix on a clean draft.
      const { state: restoredState } = simulateCommands(initialState, commands.slice(0, applied));
      return { state: restoredState, applied, error };
    }
    applied += 1;
    if (command.type === 'END_TURN' || command.type === 'HISTORICAL_EVENT_CHOICE' || state.phase === 'ended') {
      onCheckpoint(structuredClone(state), applied, commands.length);
      await yieldControl();
    }
    if (state.phase === 'ended') break;
  }
  return { state, applied, error: undefined };
}

export const DEFAULT_AUTOMATION_OPTIONS: AutomationOptions = {
  preset: 'balanced',
  expansionTargetCityId: null,
  turns: 4,
  foodReserve: 300,
  troopCap: 30_000,
  expansionRisk: 'cautious',
  historicalEventPolicy: 'automatic',
  governors: true,
  patrolLowOrder: false,
  research: true,
  recruitGenerals: true,
  construction: true,
  recruitTroops: true,
  reinforceFronts: true,
  diplomacy: false,
  useStratagems: false,
  developSpecialties: false,
  breakTreatiesForObjectives: false,
  expansion: true,
};

export const AUTOMATION_PRESETS: Record<AutomationPreset, { name: string; description: string }> = {
  balanced: { name: '均衡经营', description: '先稳固治理与财计，再逐步整军拓土。' },
  stewardship: { name: '休养生息', description: '侧重治理、科技、招贤与农商发展，暂缓对外扩张。' },
  defense: { name: '边防备战', description: '优先军备、城防和粮道，谨慎选择可胜之战。' },
  unification: { name: '逐鹿天下', description: '强化军备与外交，主动自动结算优势战局。' },
};

const POLICY_ORDER: Record<AutomationPreset, AutomationPolicy[]> = {
  balanced: ['governors', 'patrol', 'research', 'generals', 'construction', 'troops', 'reinforcements', 'diplomacy', 'stratagem', 'expansion'],
  stewardship: ['governors', 'patrol', 'construction', 'research', 'generals', 'diplomacy', 'troops', 'reinforcements'],
  defense: ['governors', 'patrol', 'reinforcements', 'troops', 'research', 'stratagem', 'expansion', 'construction', 'generals', 'diplomacy'],
  unification: ['governors', 'patrol', 'reinforcements', 'troops', 'stratagem', 'expansion', 'diplomacy', 'research', 'generals', 'construction'],
};

export function supportsAutomationExpansion(preset: AutomationPreset): boolean {
  return POLICY_ORDER[preset].includes('expansion');
}

const BUILDING_NAME: Record<CityBuilding, string> = {
  farm: '屯田设施', market: '商贸街市', barracks: '征募营地', wall: '加固城防', academy: '讲武学舍',
};

function getAvailablePolicies(options: AutomationOptions): AutomationPolicy[] {
  const policies = POLICY_ORDER[options.preset].filter((policy) => {
    if (policy === 'governors') return options.governors;
    if (policy === 'patrol') return options.patrolLowOrder;
    if (policy === 'research') return options.research;
    if (policy === 'generals') return options.recruitGenerals;
    if (policy === 'construction') return options.construction;
    if (policy === 'troops') return options.recruitTroops;
    if (policy === 'reinforcements') return options.reinforceFronts;
    if (policy === 'diplomacy') return options.diplomacy;
    if (policy === 'stratagem') return options.useStratagems;
    return options.expansion;
  });
  if (!options.breakTreatiesForObjectives || !options.expansion) return policies;
  const diplomacyIndex = policies.indexOf('diplomacy');
  const expansionIndex = policies.indexOf('expansion');
  if (diplomacyIndex < 0 || expansionIndex < 0 || diplomacyIndex > expansionIndex) return policies;
  const [diplomacy] = policies.splice(diplomacyIndex, 1);
  policies.splice(policies.indexOf('expansion') + 1, 0, diplomacy);
  return policies;
}

function proposeGovernor(state: GameState): GameCommand | undefined {
  const faction = state.playerFaction;
  const eligibleCities = getOwnedCities(state, faction).filter((city) => !city.governorId && city.order < 92);
  let appointment: GameCommand | undefined;
  let highestGoldIncrease = 0;
  for (const city of eligibleCities) {
    const currentGoldIncome = getCityIncome(state, city.id).gold;
    for (const generalId of state.factions[faction].roster) {
      const person = state.generals[generalId];
      if (!person?.alive || person.capturedBy || person.governorCityId || !GENERAL_STATS[generalId]) continue;
      const goldIncrease = getCityIncomeWithGovernor(state, city.id, generalId).gold - currentGoldIncome;
      if (goldIncrease <= highestGoldIncrease) continue;
      appointment = { type: 'APPOINT_GOVERNOR', cityId: city.id, generalId };
      highestGoldIncrease = goldIncrease;
    }
  }
  return appointment;
}

function proposePatrol(state: GameState): GameCommand | undefined {
  const faction = state.factions[state.playerFaction];
  if (faction.gold < PATROL_COST.gold + 120) return undefined;
  let target: CityState | undefined;
  for (const city of getOwnedCities(state)) {
    if (city.order >= 58) continue;
    if (!target || city.order < target.order) target = city;
  }
  return target ? { type: 'PATROL_CITY', cityId: target.id } : undefined;
}

function proposeStratagem(state: GameState, attempted: Set<string>, distances: TargetRouteDistances): GameCommand | undefined {
  const faction = state.factions[state.playerFaction];
  if (faction.gold < 380) return undefined;
  const commanders = getAvailableCommanders(state);
  let commander: (typeof commanders)[number] | undefined;
  for (const candidate of commanders) {
    if (!commander || candidate.stats.strategy > commander.stats.strategy) commander = candidate;
  }
  if (!commander) return undefined;
  let bestChoice: { fromId: string; targetId: string; kind: 'fire' | 'rumor'; score: number } | undefined;
  for (const source of getOwnedCities(state)) {
    for (const targetId of CITY_BY_ID[source.id].neighbors) {
      const target = state.cities[targetId];
      if (!target || !target.owner || target.owner === state.playerFaction) continue;
      if (isTreatyProtected(state, state.playerFaction, target.owner)) continue;
      if (!followsTargetRoute(distances, source.id, targetId)) continue;
      if (attempted.has(`stratagem:${targetId}`)) continue;
      if (target.troops < 1400 && target.fort < 3) continue;
      const kind: 'fire' | 'rumor' = target.troops >= 1800 && faction.gold >= STRATAGEM_COSTS.fire.gold + 180 ? 'fire' : 'rumor';
      const chance = estimateStratagemSuccess(state, source.id, targetId, kind, commander.id);
      if (chance < 60) continue;
      const score = chance + target.fort * 5 + target.troops / 250;
      if (!bestChoice || score > bestChoice.score) bestChoice = { fromId: source.id, targetId, kind, score };
    }
  }
  if (!bestChoice) return undefined;
  attempted.add(`stratagem:${bestChoice.targetId}`);
  return { type: 'STRATAGEM', fromId: bestChoice.fromId, targetId: bestChoice.targetId, kind: bestChoice.kind, commanderId: commander.id };
}

function proposePukTraitResearch(state: GameState): GameCommand | undefined {
  const faction = state.factions[state.playerFaction];
  const unlocked = faction.unlockedTraits ?? [];
  const maxTech = Math.max(faction.technology.logistics, faction.technology.warfare, faction.technology.administration);
  const candidate = PUK_SECRET_TRAITS.find((trait) => !unlocked.includes(trait.id)
    && (faction.renown >= trait.renownRequired || maxTech >= 2)
    && faction.gold >= trait.goldCost + 240);
  return candidate ? { type: 'RESEARCH_PUK_TRAIT', trait: candidate.id } : undefined;
}

function proposeResearch(state: GameState, preset: AutomationPreset, developSpecialties: boolean): GameCommand | undefined {
  const faction = state.factions[state.playerFaction];
  const order: Array<keyof typeof faction.technology> = preset === 'defense'
    ? ['logistics', 'warfare', 'administration']
    : preset === 'unification'
      ? ['warfare', 'logistics', 'administration']
      : preset === 'stewardship'
        ? ['administration', 'logistics', 'warfare']
        : ['logistics', 'administration', 'warfare'];
  const branch = order.find((key) => faction.technology[key] < 3 && faction.gold >= 480 + faction.technology[key] * 360);
  if (developSpecialties) {
    const pukCommand = proposePukTraitResearch(state);
    if (pukCommand && (!branch || (faction.unlockedTraits?.length ?? 0) < 2)) return pukCommand;
  }
  return branch ? { type: 'RESEARCH_TECH', branch } : undefined;
}

function proposeGeneralRecruitment(state: GameState, preset: AutomationPreset): GameCommand | undefined {
  if (state.factions[state.playerFaction].gold < GENERAL_RECRUIT_COST.gold) return undefined;
  let person: GeneralDefinition | undefined;
  let highestValue = Number.NEGATIVE_INFINITY;
  let highestCharisma = Number.NEGATIVE_INFINITY;
  let selectedPrisoner = false;
  const consider = (candidate: GeneralDefinition, prisoner: boolean) => {
    const value = generalValue(candidate, preset);
    const breaksFreeOfficerTie = value === highestValue && !prisoner && !selectedPrisoner
      && candidate.stats.charisma > highestCharisma;
    if (value < highestValue || (value === highestValue && !breaksFreeOfficerTie)) return;
    person = candidate;
    highestValue = value;
    highestCharisma = candidate.stats.charisma;
    selectedPrisoner = prisoner;
  };
  for (const prisoner of getRecruitablePrisoners(state)) consider(prisoner, true);
  for (const general of getAvailableGeneralCandidates(state)) consider(general, false);
  if (!person) return undefined;

  let city: CityState | undefined;
  for (const candidate of getOwnedCities(state)) {
    if (!city || candidate.prosperity > city.prosperity) city = candidate;
  }
  return city ? { type: 'RECRUIT_GENERAL', generalId: person.id, cityId: city.id } : undefined;
}

function generalValue(person: GeneralDefinition, preset: AutomationPreset) {
  const stats = person.stats;
  if (preset === 'defense' || preset === 'unification') return stats.warfare * 0.45 + stats.strategy * 0.32 + stats.governance * 0.13 + stats.charisma * 0.1;
  return stats.governance * 0.42 + stats.strategy * 0.25 + stats.charisma * 0.2 + stats.warfare * 0.13;
}

function buildingOrder(state: GameState, preset: AutomationPreset, foodReserve: AutomationFoodReserve, upkeep: number): CityBuilding[] {
  const faction = state.factions[state.playerFaction];
  if (preset === 'defense') return ['farm', 'wall', 'barracks', 'market', 'academy'];
  if (preset === 'unification') return ['farm', 'barracks', 'market', 'wall', 'academy'];
  if (faction.food < upkeep + foodReserve + 600) return ['farm', 'market', 'academy', 'barracks', 'wall'];
  if (preset === 'stewardship') return ['market', 'farm', 'academy', 'barracks', 'wall'];
  return ['market', 'farm', 'barracks', 'academy', 'wall'];
}

function buildingCityScore(state: GameState, cityId: string, building: CityBuilding, preset: AutomationPreset, foodReserve: AutomationFoodReserve) {
  const city = state.cities[cityId];
  const definition = CITY_BY_ID[cityId];
  const neighbors = definition.neighbors.map((id) => state.cities[id]);
  const frontier = neighbors.filter((neighbor) => neighbor.owner && neighbor.owner !== state.playerFaction
    && !isTreatyProtected(state, state.playerFaction, neighbor.owner)).length;
  if (building === 'farm') return getCityIncome(state, cityId).food + (state.factions[state.playerFaction].food < foodReserve + 700 ? 400 : 0);
  if (building === 'market') return getCityIncome(state, cityId).gold;
  if (building === 'wall') return (preset === 'defense' ? 800 : 300) + frontier * 250 - city.fort * 30;
  if (building === 'barracks') return (preset === 'unification' || preset === 'defense' ? 650 : 350) + frontier * 90 - city.buildings.barracks * 40;
  return 200 + Math.max(0, 85 - city.order) * 2;
}

function proposeConstruction(state: GameState, preset: AutomationPreset, foodReserve: AutomationFoodReserve,
  developSpecialties: boolean): GameCommand | undefined {
  const faction = state.factions[state.playerFaction];
  const cities = getOwnedCities(state);
  const troopTotal = getTroopTotal(cities);
  const upkeep = Math.ceil(troopTotal * (0.024 - faction.technology.logistics * 0.003));
  if (developSpecialties) {
    const specialtyOrder: CitySpecialty[] = ['granary', 'mint', 'armory', 'citadel', 'academy_hall'];
    for (const city of [...cities].sort((a, b) => b.prosperity - a.prosperity)) {
      if (city.specialty) continue;
      const specialty = specialtyOrder.find((spec) => {
        const info = CITY_SPECIALTIES[spec];
        return city.buildings[info.building] >= 3
          && faction.gold >= info.gold + 240
          && faction.food >= info.food + foodReserve + Math.max(120, upkeep);
      });
      if (specialty) return { type: 'ABSORB_CITY_FACILITY', cityId: city.id, specialty };
    }
  }
  const reserve = Math.max(650, foodReserve, upkeep * 2.5);
  const buildings = buildingOrder(state, preset, foodReserve, upkeep);
  for (const building of buildings) {
    let candidate: CityState | undefined;
    let highestScore = -Infinity;
    for (const city of cities) {
      const level = city.buildings[building];
      if (level >= 3) continue;

      const cost = BUILDING_COSTS[building];
      const foodCost = cost.food * (level + 1);
      const protectedFood = foodCost > 0 ? foodReserve + Math.max(20, upkeep) : 0;
      const affordable = faction.gold >= cost.gold * (level + 1)
        && faction.food >= foodCost + protectedFood
        && (building !== 'farm' || faction.food < reserve + 1300)
        && (building !== 'market' || faction.gold < 9000 || faction.food >= reserve);
      if (!affordable) continue;

      const score = buildingCityScore(state, city.id, building, preset, foodReserve);
      if (candidate && score <= highestScore) continue;
      candidate = city;
      highestScore = score;
    }
    if (candidate) return { type: 'DEVELOP_CITY', cityId: candidate.id, building };
  }
  return undefined;
}

function proposeTroopRecruitment(state: GameState, options: AutomationOptions, distances: TargetRouteDistances): GameCommand | undefined {
  const faction = state.factions[state.playerFaction];
  const cities = getOwnedCities(state);
  const troops = getTroopTotal(cities);
  const upkeepRate = 0.024 - faction.technology.logistics * 0.003;
  if (faction.food <= options.foodReserve || faction.gold < 17) return undefined;
  const fronts = getFrontlineTroopTargets(state, options, distances);
  const candidates = cities.filter((city) => city.troops <= options.troopCap - 100).sort((a, b) => {
    const aDeficit = Math.max(0, (fronts.get(a.id) ?? 0) - a.troops);
    const bDeficit = Math.max(0, (fronts.get(b.id) ?? 0) - b.troops);
    if ((aDeficit >= 100) !== (bDeficit >= 100)) return aDeficit >= 100 ? -1 : 1;
    if (aDeficit >= 100 && bDeficit >= 100) {
      // Defensive plans cover the largest shortfall; expansion plans finish a readying army first.
      return options.preset === 'defense' || !options.expansion ? bDeficit - aDeficit : aDeficit - bDeficit;
    }
    return a.troops - b.troops;
  });
  for (const city of candidates) {
    const deficit = (fronts.get(city.id) ?? 0) - city.troops;
    const limit = Math.min(1000, options.troopCap - city.troops, deficit >= 100 ? Math.ceil(deficit / 100) * 100 : 1000);
    let lowestUnits = 1;
    let highestUnits = Math.floor(limit / 100);
    let affordableAmount = 0;
    // Recruitment costs and reserved upkeep rise monotonically with troop count.
    while (lowestUnits <= highestUnits) {
      const units = Math.floor((lowestUnits + highestUnits) / 2);
      const amount = units * 100;
      const cost = getRecruitTroopCost(state, city.id, amount);
      const nextUpkeep = Math.max(20, Math.ceil((troops + amount) * upkeepRate));
      if (faction.gold >= cost.gold && faction.food >= cost.food + options.foodReserve + nextUpkeep) {
        affordableAmount = amount;
        lowestUnits = units + 1;
      } else {
        highestUnits = units - 1;
      }
    }
    if (affordableAmount > 0) return { type: 'RAISE_TROOPS', cityId: city.id, amount: affordableAmount };
  }
  return undefined;
}

function getFrontlineTroopTargets(state: GameState, options: AutomationOptions, distances: TargetRouteDistances): Map<string, number> {
  const fronts = new Map<string, number>();
  const prepareExpansion = options.expansion;
  const breakableObjectives = options.breakTreatiesForObjectives
    ? new Set(getScenarioObjectiveProgress(state).requiredCityIds)
    : undefined;
  for (const city of getOwnedCities(state)) {
    const targets = CITY_BY_ID[city.id].neighbors.map((id) => state.cities[id])
      .filter((neighbor) => neighbor.owner !== state.playerFaction
        && followsTargetRoute(distances, city.id, neighbor.id)
        && (neighbor.owner
          ? !isTreatyProtected(state, state.playerFaction, neighbor.owner) || breakableObjectives?.has(neighbor.id) === true
          : prepareExpansion));
    if (!targets.length) continue;
    const requiredTroops = Math.max(...targets.map((target) => {
      const fortifiedPower = target.troops * (1 + target.fort * 0.13);
      if (!prepareExpansion) return fortifiedPower * 1.25 + 300;
      const advantage = target.owner ? EXPANSION_ADVANTAGE[options.expansionRisk] : Math.max(1.2, EXPANSION_ADVANTAGE[options.expansionRisk] - 0.2);
      const moraleRatio = Math.max(1, target.morale) / Math.max(1, city.morale);
      // Reverse the expansion filter, with a preparation margin for casualties.
      return fortifiedPower * advantage * moraleRatio / EXPANSION_GARRISON_SHARE * 1.2 + 300;
    }));
    const boundedTarget = Math.min(options.troopCap, Math.max(1800, Math.ceil(requiredTroops / 100) * 100));
    fronts.set(city.id, boundedTarget);
  }
  return fronts;
}

function proposeReinforcements(state: GameState, options: AutomationOptions, distances: TargetRouteDistances): GameCommand | undefined {
  const cities = getOwnedCities(state);
  const fronts = getFrontlineTroopTargets(state, options, distances);
  // A multi-source breadth-first search routes reserves through friendly territory only.
  // Every move gets closer to a front; border garrisons are never used as donors.
  const routes = new Map<string, { frontId: string; nextId: string; distance: number }>();
  const queue = cities.filter((city) => (fronts.get(city.id) ?? 0) - city.troops >= 100)
    .sort((a, b) => {
      if (distances) {
        const byDistance = distances.get(a.id)! - distances.get(b.id)!;
        if (byDistance) return byDistance;
      }
      return (fronts.get(b.id)! - b.troops) - (fronts.get(a.id)! - a.troops);
    })
    .map((city) => city.id);
  for (const frontId of queue) routes.set(frontId, { frontId, nextId: frontId, distance: 0 });
  for (let index = 0; index < queue.length; index += 1) {
    const cityId = queue[index];
    const route = routes.get(cityId)!;
    for (const neighborId of CITY_BY_ID[cityId].neighbors) {
      if (state.cities[neighborId].owner !== state.playerFaction || fronts.has(neighborId) || routes.has(neighborId)) continue;
      routes.set(neighborId, { frontId: route.frontId, nextId: cityId, distance: route.distance + 1 });
      queue.push(neighborId);
    }
  }
  const candidates = cities.flatMap((source) => {
    const route = routes.get(source.id);
    if (!route || route.distance === 0 || fronts.has(source.id)) return [];
    const target = state.cities[route.nextId];
    const deficit = fronts.get(route.frontId)! - state.cities[route.frontId].troops;
    const targetCapacity = target.id === route.frontId ? deficit : deficit + 300 - target.troops;
    const reserve = Math.max(300, Math.ceil(source.troops * 0.25));
    const amount = Math.floor(Math.min(3000, source.troops - reserve, targetCapacity, options.troopCap - target.troops) / 100) * 100;
    return amount >= 100 ? [{ source, target, amount, score: amount / route.distance }] : [];
  }).sort((a, b) => b.score - a.score);
  const candidate = candidates[0];
  return candidate ? { type: 'MOVE_TROOPS', fromId: candidate.source.id, toId: candidate.target.id, amount: candidate.amount } : undefined;
}

function proposeDiplomacy(state: GameState, attempted: Set<FactionId>): GameCommand | undefined {
  const actor = state.factions[state.playerFaction];
  const factionsWithCities = new Set<FactionId>();
  for (const city of Object.values(state.cities)) if (city.owner) factionsWithCities.add(city.owner);
  const candidates = FACTIONS.filter((faction) => faction.id !== state.playerFaction && state.factions[faction.id].active && !attempted.has(faction.id))
    .filter((faction) => factionsWithCities.has(faction.id))
    .filter((faction) => !(actor.treaties[faction.id]?.length))
    .map((faction) => ({
      faction,
      actorRelation: actor.relations[faction.id] ?? -20,
      reception: state.factions[faction.id].relations[state.playerFaction] ?? -20,
    }))
    .sort((a, b) => (b.actorRelation + b.reception) - (a.actorRelation + a.reception));
  for (const target of candidates) {
    if (target.reception >= 5 && actor.gold >= 260) {
      const allianceChance = getDiplomacyAcceptanceChance(state, state.playerFaction, target.faction.id, 'alliance', target.reception);
      if (allianceChance >= AUTOMATED_ALLIANCE_ACCEPTANCE_THRESHOLD) {
        attempted.add(target.faction.id);
        return { type: 'DIPLOMACY', target: target.faction.id, offer: 'alliance' };
      }
    }
    const canImprove = target.actorRelation >= -45 && target.reception >= -45
      && (target.actorRelation < 75 || target.reception < 75);
    if (actor.gold >= 120 && canImprove) {
      attempted.add(target.faction.id);
      return { type: 'DIPLOMACY', target: target.faction.id, offer: 'improve' };
    }
  }
  return undefined;
}

function proposeExpansion(state: GameState, attempted: Set<string>, options: AutomationOptions, distances: TargetRouteDistances,
  assess: (assessment: AutomationExpansionAssessment) => void,
  protectedObjectiveOnly = false): GameCommand | GameCommand[] | SimulatedExpansionProposal | undefined {
  const risk = options.expansionRisk;
  const requiredObjectives = new Set(getScenarioObjectiveProgress(state).requiredCityIds);
  const sources = getOwnedCities(state).filter((city) => city.troops >= 800);
  const commanders = getAvailableCommanders(state);
  let commander: (typeof commanders)[number] | undefined;
  let highestCommanderScore = -Infinity;
  for (const candidate of commanders) {
    const injury = Math.max(0, Math.min(100, state.generals[candidate.id]?.injury ?? 0));
    const score = (candidate.stats.warfare * 0.65 + candidate.stats.strategy * 0.35) * (1 - injury * 0.003);
    if (score > highestCommanderScore) {
      commander = candidate;
      highestCommanderScore = score;
    }
  }
  const candidates: Array<{
    source: CityState;
    target: CityState;
    targetDefinition: (typeof CITIES)[number];
    targetDistance: number;
    priorityScore: number;
  }> = sources.flatMap((source) => CITY_BY_ID[source.id].neighbors
    .map((targetId) => ({ source, target: state.cities[targetId], targetDefinition: CITY_BY_ID[targetId] }))
    .filter(({ source, target }) => {
      if (!target || target.owner === state.playerFaction || attempted.has(`${source.id}:${target.id}`) || attempted.has(target.id)) return false;
      if (!followsTargetRoute(distances, source.id, target.id)) return false;
      if (protectedObjectiveOnly && (!target.owner || !requiredObjectives.has(target.id)
        || !isTreatyProtected(state, state.playerFaction, target.owner))) return false;
      if (target.owner && isTreatyProtected(state, state.playerFaction, target.owner)) {
        const canBreakTreaty = options.breakTreatiesForObjectives
          && requiredObjectives.has(target.id)
          && state.factions[state.playerFaction].actionPoints >= 2;
        if (!canBreakTreaty) {
          assess({ turn: state.turn, sourceCityId: source.id, targetCityId: target.id, reason: 'treaty', committedTroops: 0 });
          return false;
        }
      }
      return true;
    })
    .map(({ source, target, targetDefinition }) => {
      const fortifiedPower = Math.max(1, target.troops * (1 + target.fort * 0.13));
      const availableTroops = Math.min(source.troops - 200, Math.floor(source.troops * EXPANSION_GARRISON_SHARE));
      const moraleAdjustedRatio = availableTroops / fortifiedPower
        * Math.max(1, source.morale) / Math.max(1, target.morale);
      const neutralBonus = target.owner === null ? 0.18 : 0;
      const terrainPenalty = targetDefinition.terrain === 'mountain' || targetDefinition.terrain === 'pass' ? 0.08 : 0;
      return {
        source,
        target,
        targetDefinition,
        targetDistance: distances?.get(target.id) ?? 0,
        priorityScore: moraleAdjustedRatio + neutralBonus - terrainPenalty,
      };
    })
  )
    .sort((a, b) => {
      return a.targetDistance - b.targetDistance || b.priorityScore - a.priorityScore;
    });
  const requiredAdvantage = EXPANSION_ADVANTAGE[risk];
  const likelyTargets = candidates.filter(({ source, target: city }) => {
    const troops = Math.floor(Math.min(source.troops - 200, source.troops * EXPANSION_GARRISON_SHARE) / 100) * 100;
    const cityAdvantage = city.owner ? requiredAdvantage : Math.max(1.2, requiredAdvantage - 0.2);
    const moraleAdjustedTroops = troops * Math.max(1, source.morale) / Math.max(1, city.morale);
    const sufficient = troops >= 300 && moraleAdjustedTroops >= city.troops * (1 + city.fort * 0.13) * cityAdvantage;
    if (!sufficient) {
      const requiredAttack = Math.max(300, Math.ceil(city.troops * (1 + city.fort * 0.13) * cityAdvantage
        * Math.max(1, city.morale) / Math.max(1, source.morale) / 100) * 100);
      const requiredGarrison = Math.ceil(Math.max(requiredAttack + 200, requiredAttack / EXPANSION_GARRISON_SHARE) / 100) * 100;
      assess({ turn: state.turn, sourceCityId: source.id, targetCityId: city.id,
        reason: source.troops <= options.troopCap && requiredGarrison > options.troopCap ? 'troop-cap' : 'strength', committedTroops: troops, requiredGarrison });
    }
    return sufficient;
  });
  for (const candidate of likelyTargets) {
    const { source, target } = candidate;
    const attemptKey = `${source.id}:${target.id}`;
    attempted.add(attemptKey);
    const amount = Math.floor(Math.min(source.troops - 200, source.troops * EXPANSION_GARRISON_SHARE) / 100) * 100;
    const lieutenant = options.developSpecialties && commander
      ? getAvailableCommanders(state).find((candidate) => candidate.id !== commander.id
        && (!state.generals[candidate.id]?.governorCityId || state.generals[candidate.id]?.swornId === commander.id))
      : undefined;
    const command: Extract<GameCommand, { type: 'START_ATTACK' }> & { mode: 'auto' } = {
      type: 'START_ATTACK', fromId: source.id, toId: target.id, amount,
      commanderId: commander?.id ?? '', mode: 'auto',
      ...(lieutenant ? { lieutenantId: lieutenant.id } : {}),
    };
    const treatyBreak: GameCommand | undefined = target.owner && isTreatyProtected(state, state.playerFaction, target.owner)
      ? { type: 'DIPLOMACY', target: target.owner, offer: 'break' }
      : undefined;
    const proposedCommands = treatyBreak ? [treatyBreak, command] : [command];
    if (!treatyBreak) {
      const result = applyAutoAttackToDraft(state, command, (occupyingTroops) => {
        const assessment = {
          turn: state.turn, sourceCityId: source.id, targetCityId: target.id, committedTroops: amount,
        };
        if (occupyingTroops === null) {
          assess({ ...assessment, reason: 'defeat' });
          return false;
        }
        const casualtyShare = Math.max(0, amount - occupyingTroops) / amount;
        if (casualtyShare > MAX_EXPANSION_CASUALTY_SHARE[risk]) {
          assess({
            ...assessment, reason: 'losses',
            expectedLossPercent: Math.ceil(casualtyShare * 1000) / 10,
            riskLimitPercent: Math.round(MAX_EXPANSION_CASUALTY_SHARE[risk] * 100),
          });
          return false;
        }
        return true;
      });
      if (result.error) {
        assess({ turn: state.turn, sourceCityId: source.id, targetCityId: target.id, reason: 'unavailable', committedTroops: amount });
        continue;
      }
      if (!result.applied) continue;
      assess({ turn: state.turn, sourceCityId: source.id, targetCityId: target.id, committedTroops: amount, reason: 'ready' });
      attempted.add(target.id);
      return { commands: proposedCommands, state };
    }
    const simulation = simulateCommands(state, proposedCommands);
    const assessment = { turn: state.turn, sourceCityId: source.id, targetCityId: target.id, committedTroops: amount };
    if (simulation.error) { assess({ ...assessment, reason: 'unavailable' }); continue; }
    const capturedCity = simulation.state.cities[target.id];
    if (capturedCity.owner !== state.playerFaction) { assess({ ...assessment, reason: 'defeat' }); continue; }
    const returnedTroops = Math.max(0, simulation.state.cities[source.id].troops - (source.troops - amount));
    const survivingAttackers = capturedCity.troops || returnedTroops;
    const casualtyShare = Math.max(0, amount - survivingAttackers) / amount;
    if (casualtyShare > MAX_EXPANSION_CASUALTY_SHARE[risk]) {
      assess({ ...assessment, reason: 'losses', expectedLossPercent: Math.ceil(casualtyShare * 1000) / 10, riskLimitPercent: Math.round(MAX_EXPANSION_CASUALTY_SHARE[risk] * 100) });
      continue;
    }
    assess({ ...assessment, reason: 'ready' });
    attempted.add(target.id);
    return { commands: proposedCommands, state: simulation.state };
  }
  return undefined;
}

function chooseHistoricalEventCity(state: GameState): CityState | undefined {
  return getOwnedCities(state).map((city) => {
    const threats = CITY_BY_ID[city.id].neighbors
      .map((cityId) => state.cities[cityId])
      .filter((neighbor) => neighbor.owner && neighbor.owner !== state.playerFaction
        && !isTreatyProtected(state, state.playerFaction, neighbor.owner));
    const pressure = threats.reduce((total, neighbor) => total + neighbor.troops + neighbor.fort * 200, 0);
    return { city, score: (threats.length * 1_000_000) + pressure * 10 - city.troops };
  }).sort((a, b) => b.score - a.score)[0]?.city;
}

function hasProtectedObjectiveFront(state: GameState, distances: TargetRouteDistances): boolean {
  const objectives = new Set(getScenarioObjectiveProgress(state).requiredCityIds);
  return getOwnedCities(state).some((city) => CITY_BY_ID[city.id].neighbors.some((targetId) => {
    const target = state.cities[targetId];
    return objectives.has(targetId)
      && followsTargetRoute(distances, city.id, targetId)
      && target.owner !== null
      && target.owner !== state.playerFaction
      && isTreatyProtected(state, state.playerFaction, target.owner);
  }));
}

function proposeHistoricalEventChoice(state: GameState, options: AutomationOptions): GameCommand | undefined {
  const event = state.pendingEvent;
  if (!event || options.historicalEventPolicy === 'pause') return undefined;
  const faction = state.factions[state.playerFaction];
  const reserve = Math.max(options.foodReserve, 500);
  let choice = options.historicalEventPolicy;
  if (choice === 'automatic') {
    const totalTroops = getTroopTotal(getOwnedCities(state));
    const upkeep = Math.ceil(totalTroops * (0.024 - faction.technology.logistics * 0.003));
    const needsFood = faction.food < reserve + upkeep;
    if ((needsFood || options.preset === 'stewardship') && faction.gold >= 180) choice = 'relief';
    else if ((options.preset === 'defense' || options.preset === 'unification') && faction.food >= 260) choice = 'mobilize';
    else if (faction.gold >= 240) choice = 'diplomacy';
    else if (faction.food >= 260) choice = 'mobilize';
    else if (faction.gold >= 180) choice = 'relief';
    else return undefined;
  }
  if (choice === 'relief') return faction.gold >= 180
    ? { type: 'HISTORICAL_EVENT_CHOICE', eventId: event.id, choice }
    : undefined;
  if (choice === 'diplomacy') return faction.gold >= 240
    ? { type: 'HISTORICAL_EVENT_CHOICE', eventId: event.id, choice }
    : undefined;
  if (faction.food < 260) return undefined;
  const city = chooseHistoricalEventCity(state);
  return city ? { type: 'HISTORICAL_EVENT_CHOICE', eventId: event.id, choice, cityId: city.id } : undefined;
}

function propose(policy: AutomationPolicy, state: GameState, options: AutomationOptions, distances: TargetRouteDistances,
  attemptedDiplomacy: Set<FactionId>, attemptedExpansion: Set<string>, assess: (assessment: AutomationExpansionAssessment) => void,
  protectedObjectiveOnly = false): GameCommand | GameCommand[] | SimulatedExpansionProposal | undefined {
  if (policy === 'governors') return proposeGovernor(state);
  if (policy === 'patrol') return proposePatrol(state);
  if (policy === 'research') return proposeResearch(state, options.preset, options.developSpecialties);
  if (policy === 'generals') return proposeGeneralRecruitment(state, options.preset);
  if (policy === 'construction') return proposeConstruction(state, options.preset, options.foodReserve, options.developSpecialties);
  if (policy === 'troops') return proposeTroopRecruitment(state, options, distances);
  if (policy === 'reinforcements') return proposeReinforcements(state, options, distances);
  if (policy === 'stratagem') return proposeStratagem(state, attemptedExpansion, distances);
  if (policy === 'diplomacy') {
    const canPrepareTreatyAttack = options.breakTreatiesForObjectives
      && options.expansion
      && supportsAutomationExpansion(options.preset)
      && state.factions[state.playerFaction].actionPoints >= 2
      && hasProtectedObjectiveFront(state, distances);
    if (canPrepareTreatyAttack) return undefined;
    return proposeDiplomacy(state, attemptedDiplomacy);
  }
  return proposeExpansion(state, attemptedExpansion, options, distances, assess, protectedObjectiveOnly);
}

function describeCommand(command: GameCommand, state: GameState) {
  if (command.type === 'APPOINT_GOVERNOR') {
    const cityName = CITY_BY_ID[command.cityId]?.name ?? '城池';
    if (!command.generalId) return `撤换${cityName}太守`;
    const generalName = GENERAL_STATS[command.generalId]?.name ?? '武将';
    return `为${cityName}安排${generalName}为太守`;
  }
  if (command.type === 'RESEARCH_TECH') return `研究${({ logistics: '军需调度', warfare: '阵法演练', administration: '政务制度' })[command.branch]}`;
  if (command.type === 'RESEARCH_PUK_TRAIT') return `研习秘传特技「${command.trait}」`;
  if (command.type === 'RECRUIT_GENERAL') return `招揽${GENERAL_STATS[command.generalId]?.name ?? '武将'}`;
  if (command.type === 'DEVELOP_CITY') return `${CITY_BY_ID[command.cityId]?.name ?? '城池'}建设${BUILDING_NAME[command.building]}`;
  if (command.type === 'ABSORB_CITY_FACILITY') return `${CITY_BY_ID[command.cityId]?.name ?? '城池'}合建${CITY_SPECIALTIES[command.specialty].name}`;
  if (command.type === 'PATROL_CITY') return `${CITY_BY_ID[command.cityId]?.name ?? '城池'}巡查安民`;
  if (command.type === 'STRATAGEM') return `对${CITY_BY_ID[command.targetId]?.name ?? '敌城'}施展${STRATAGEM_COSTS[command.kind].name}`;
  if (command.type === 'RAISE_TROOPS') return `${CITY_BY_ID[command.cityId]?.name ?? '城池'}补充 ${command.amount.toLocaleString()} 名士卒`;
  if (command.type === 'MOVE_TROOPS') return `调兵支援：${CITY_BY_ID[command.fromId].name} → ${CITY_BY_ID[command.toId].name} · ${command.amount.toLocaleString()} 人`;
  if (command.type === 'DIPLOMACY') {
    const targetName = FACTIONS.find((faction) => faction.id === command.target)?.name ?? command.target;
    const reception = state.factions[command.target]?.relations[state.playerFaction] ?? -20;
    if (command.offer === 'improve') {
      const currentChance = getDiplomacyAcceptanceChance(state, state.playerFaction, command.target, 'alliance', reception);
      const improvedChance = getDiplomacyAcceptanceChance(state, state.playerFaction, command.target, 'alliance', Math.min(100, reception + 14));
      return `向${targetName}派遣使者 · 预计结盟成功率 ${Math.round(currentChance)}% → ${Math.round(improvedChance)}%`;
    }
    if (command.offer === 'alliance') {
      return `向${targetName}提议结盟 · 预计接受率 ${Math.round(getDiplomacyAcceptanceChance(state, state.playerFaction, command.target, 'alliance', reception))}%`;
    }
    if (command.offer === 'break') return `与${targetName}解约，双方关系各降 35`;
    return `${targetName}提议结盟`;
  }
  if (command.type === 'HISTORICAL_EVENT_CHOICE') {
    const event = state.pendingEvent;
    const label = event?.choices.find((choice) => choice.id === command.choice)?.label ?? command.choice;
    const aftermath = event?.outcomeProfile
      ? HISTORICAL_EVENT_PROFILES_BY_ID[event.outcomeProfile]?.aftermath?.[command.choice]
      : undefined;
    const consequence = aftermath ? ` · 后续：${aftermath.title}（${aftermath.durationSeasons} 季）` : '';
    return event ? `史事「${event.title}」：${label}${consequence}` : `史事抉择：${label}`;
  }
  if (command.type === 'START_ATTACK') return `自动出征：${CITY_BY_ID[command.fromId]?.name ?? '己方城池'} → ${CITY_BY_ID[command.toId]?.name ?? '目标城池'}`;
  if (command.type === 'PROMOTE_RANK') {
    const rank = getNextImperialRank(state);
    return `受封晋爵：${rank ? IMPERIAL_RANKS[rank].name : '名爵'}`;
  }
  if (command.type === 'BESTOW_TREASURE') {
    const tName = command.treasureId ? (TREASURE_BY_ID[command.treasureId]?.name ?? command.treasureId) : '名宝';
    return `赏赐名宝「${tName}」予${GENERAL_STATS[command.generalId]?.name ?? '武将'}`;
  }
  if (command.type === 'DIPLOMACY_COALITION') {
    return `传檄合纵讨伐${FACTIONS.find((f) => f.id === command.target)?.name ?? command.target}`;
  }
  if (command.type === 'END_TURN') return '结算内政与群雄行动，推进一季';
  return command.type;
}

export interface AutomationPlanningProgress {
  completedTurns: number;
  totalTurns: number;
}

function snapshotCampaign(state: GameState): AutomationCampaignSnapshot {
  const faction = state.factions[state.playerFaction];
  return {
    gold: faction.gold,
    food: faction.food,
    troops: getTroopTotal(getOwnedCities(state)),
    objectiveCities: getScenarioObjectiveProgress(state).controlledCityIds.length,
  };
}

function* planAutomation(initialState: GameState, settings: AutomationOptions): Generator<AutomationPlanningProgress, AutomationPlan> {
  const options = settings.expansion && supportsAutomationExpansion(settings.preset) ? settings : {
    ...settings, expansion: false, expansionTargetCityId: null, breakTreatiesForObjectives: false,
  };
  const commands: GameCommand[] = [];
  const steps: AutomationStep[] = [];
  const policies = getAvailablePolicies(options);
  let state = initialState;
  if (state.phase === 'planning' && state.outcome === null) state = structuredClone(state);
  const targetCityId = options.expansionTargetCityId;
  const targetCity = targetCityId !== null && Object.hasOwn(CITY_BY_ID, targetCityId) ? CITY_BY_ID[targetCityId] : undefined;
  const hasReachedTarget = () => targetCity !== undefined && state.cities[targetCity.id].owner === state.playerFaction;
  // Only ownership and treaties affect route distances. Reuse them across domestic orders.
  let routeDistances: TargetRouteDistances;
  const getRouteDistances = () => targetCity && (routeDistances ??= getTargetRouteDistances(state, targetCity.id, options.breakTreatiesForObjectives));
  const targetOwnedInitially = hasReachedTarget();
  let policyCursor = 0;
  const requestedTurnTarget = state.turn + options.turns;
  const endTurnTarget = Math.min(Number.MAX_SAFE_INTEGER - 1, requestedTurnTarget);
  const ownedCitiesBefore = getOwnedCities(state).length;
  const before = snapshotCampaign(state);
  let expansionChecks = 0;
  let calendarLimitReason: string | undefined;
  const assessmentsByRoute = new Map<string, AutomationExpansionAssessment>();
  const assess = (assessment: AutomationExpansionAssessment) => {
    assessmentsByRoute.set(`${assessment.sourceCityId}:${assessment.targetCityId}`, assessment);
  };
  const resolvePendingEvent = () => {
    if (!state.pendingEvent) return true;
    const command = proposeHistoricalEventChoice(state, options);
    if (!command) return false;
    const label = describeCommand(command, state);
    applyPlannedCommand(state, command);
    routeDistances = undefined;
    commands.push(command);
    steps.push({ turn: state.turn, season: state.season, command, label });
    return state.pendingEvent == null;
  };
  while (state.phase === 'planning' && state.outcome === null && state.turn < endTurnTarget) {
    calendarLimitReason = getEndTurnBlockReason(state);
    if (calendarLimitReason) break;
    if (hasReachedTarget()) break;
    if (!resolvePendingEvent() || hasReachedTarget()) break;
    if (options.developSpecialties) {
      const rankCommand: GameCommand | undefined = getNextImperialRank(state) ? { type: 'PROMOTE_RANK' } : undefined;
      if (rankCommand) {
        const label = describeCommand(rankCommand, state);
        applyPlannedCommand(state, rankCommand);
        commands.push(rankCommand);
        steps.push({ turn: state.turn, season: state.season, command: rankCommand, label });
      }
      const nextTreasureId = state.factions[state.playerFaction].treasury?.[0];
      const treasureTarget = nextTreasureId
        ? getAvailableCommanders(state).find((officer) => !state.generals[officer.id]?.treasureId)
        : undefined;
      if (nextTreasureId && treasureTarget) {
        const bestowCmd: GameCommand = { type: 'BESTOW_TREASURE', generalId: treasureTarget.id, treasureId: nextTreasureId };
        const label = describeCommand(bestowCmd, state);
        applyPlannedCommand(state, bestowCmd);
        commands.push(bestowCmd);
        steps.push({ turn: state.turn, season: state.season, command: bestowCmd, label });
      }
    }
    let actionCount = 0;
    const maxTurnActions = getFactionMaxActions(state.factions[state.playerFaction]);
    const attemptedDiplomacy = new Set<FactionId>();
    const attemptedExpansion = new Set<string>();
    while (state.phase === 'planning' && state.factions[state.playerFaction].actionPoints > 0 && actionCount < maxTurnActions) {
      let accepted = false;
      const distances = getRouteDistances();
      const prioritizeObjectiveTreatyBreak = options.breakTreatiesForObjectives
        && state.factions[state.playerFaction].actionPoints >= 2
        && hasProtectedObjectiveFront(state, distances);
      const rotatedPolicies = prioritizeObjectiveTreatyBreak
        ? policies.slice(policyCursor).concat(policies.slice(0, policyCursor))
        : policies;
      const actionPolicies = prioritizeObjectiveTreatyBreak
        ? ['expansion' as const, ...rotatedPolicies.filter((policy) => policy !== 'expansion')]
        : policies;
      const policyStart = prioritizeObjectiveTreatyBreak ? 0 : policyCursor;
      for (let offset = 0; offset < actionPolicies.length; offset += 1) {
        const policy = actionPolicies[(policyStart + offset) % actionPolicies.length];
        if (policy === 'expansion') expansionChecks += 1;
        const proposal = propose(policy, state, options, distances, attemptedDiplomacy, attemptedExpansion, assess,
          prioritizeObjectiveTreatyBreak && policy === 'expansion');
        if (!proposal) continue;
        const proposedCommands = Array.isArray(proposal)
          ? proposal
          : 'commands' in proposal ? proposal.commands : [proposal];
        const turn = state.turn;
        const season = state.season;
        const labels = proposedCommands.map((command) => describeCommand(command, state));
        let nextState: GameState;
        if (Array.isArray(proposal)) {
          const simulation = simulateCommands(state, proposedCommands);
          if (simulation.error || simulation.state === state) continue;
          nextState = simulation.state;
        } else if ('commands' in proposal) {
          nextState = proposal.state;
        } else {
          applyPlannedCommand(state, proposal);
          nextState = state;
        }
        for (let index = 0; index < proposedCommands.length; index += 1) {
          const command = proposedCommands[index];
          commands.push(command);
          steps.push({ turn, season, command, label: labels[index] });
        }
        state = nextState;
        if (proposedCommands.some((command) => command.type === 'START_ATTACK' || command.type === 'DIPLOMACY')) {
          routeDistances = undefined;
        }
        policyCursor = (policies.indexOf(policy) + 1) % policies.length;
        actionCount += proposedCommands.length;
        accepted = true;
        break;
      }
      if (!accepted) break;
      if (hasReachedTarget()) break;
    }
    if (hasReachedTarget()) break;
    if (state.phase !== 'planning' || state.outcome) break;
    const command: GameCommand = { type: 'END_TURN' };
    applyPlannedCommand(state, command);
    routeDistances = undefined;
    commands.push(command);
    steps.push({ turn: state.turn - 1, season: ((state.season + 3) % 4) as GameState['season'], command, label: describeCommand(command, state) });
    const canContinue = resolvePendingEvent();
    yield { completedTurns: state.turn - initialState.turn, totalTurns: options.turns };
    if (!canContinue) break;
  }
  const ownedCitiesAfter = getOwnedCities(state);
  const finalDistances = state.phase === 'planning' && !hasReachedTarget() ? getRouteDistances() : undefined;
  const targetReachable = !finalDistances || ownedCitiesAfter.some((city) => finalDistances.has(city.id));
  const notes: string[] = [];
  if (calendarLimitReason || endTurnTarget < requestedTurnTarget && state.phase === 'planning' && state.outcome === null) {
    notes.push(calendarLimitReason ?? '回合数已达安全上限，自动方案提前结束。');
  }
  if (state.phase === 'ended') notes.push(`推演已${state.outcome === 'victory' ? '达成胜利' : '以失去最后城池结束'}，后续军令停止执行。`);
  if (state.pendingEvent) notes.push(`期末停在「${state.pendingEvent.title}」，等待史事方略或所需资源。`);
  if (!settings.expansion) notes.push('本方案关闭自动扩张，可照常执行内政与守备。');
  else if (!options.expansion) notes.push(`「${AUTOMATION_PRESETS[options.preset].name}」暂缓出征，可照常执行内政与守备。`);
  else if (!targetOwnedInitially && state.phase !== 'ended' && targetReachable) {
    if (expansionChecks === 0) notes.push('本方案尚未评估出征机会，军令可能已用于其他事项，或在史事处暂停。');
    else if (!assessmentsByRoute.size) notes.push('已检查出征机会，未发现同时达到自动出征准备门槛且可评估的相邻路线。');
  }
  const protectedObjectives = getScenarioObjectiveProgress(state).requiredCityIds.filter((cityId) => {
    const owner = state.cities[cityId]?.owner;
    return owner && owner !== state.playerFaction && isTreatyProtected(state, state.playerFaction, owner);
  });
  const brokenTreaties = commands
    .filter((command): command is Extract<GameCommand, { type: 'DIPLOMACY' }> => command.type === 'DIPLOMACY' && command.offer === 'break')
    .map((command) => FACTIONS.find((faction) => faction.id === command.target)?.name ?? command.target);
  if (targetCity) {
    if (hasReachedTarget()) {
      notes.push(targetOwnedInitially
        ? `当前已掌控目标城池${targetCity.name}，方案未继续推进回合。`
        : `已攻取目标城池${targetCity.name}，方案提前结束。`);
    } else if (finalDistances && !finalDistances.has(targetCity.id)) {
      notes.push(`目标城池${targetCity.name}受盟约或停战保护，当前无法出征。`);
    } else if (!targetReachable && ownedCitiesAfter.length) {
      notes.push(`暂无通往${targetCity.name}的可用道路。盟约或停战阻断了通路。`);
    } else {
      notes.push(`推演结束时尚未攻取目标城池${targetCity.name}。`);
    }
  }
  for (const factionName of new Set(brokenTreaties)) {
    notes.push(`为争夺关键城池，与${factionName}解约，双方关系各下降 35 点。`);
  }
  if (protectedObjectives.length) {
    const objectiveNames = protectedObjectives.map((id) => CITY_BY_ID[id].name).join('、');
    notes.push(options.breakTreatiesForObjectives
      ? `期末关键城池${objectiveNames}仍受约定保护，方案未找到可安全解约出征的路线。`
      : `期末关键城池${objectiveNames}受盟约或停战保护，需由你在外交中决定后续关系。`);
  }
  return {
    commands, steps, finalState: state, completedTurns: state.turn - initialState.turn,
    ownedCitiesBefore, ownedCitiesAfter: ownedCitiesAfter.length,
    report: {
      before, after: snapshotCampaign(state), notes, expansionChecks,
      assessments: [...assessmentsByRoute.values()].sort((a, b) => b.turn - a.turn).slice(0, 4),
    },
  };
}

export function buildAutomationPlan(initialState: GameState, options: AutomationOptions): AutomationPlan {
  const planner = planAutomation(initialState, options);
  let step = planner.next();
  while (!step.done) step = planner.next();
  return step.value;
}

export async function buildAutomationPlanAsync(
  initialState: GameState,
  options: AutomationOptions,
  signal: AbortSignal,
  onProgress: (progress: AutomationPlanningProgress) => void,
  yieldControl: () => Promise<void>,
): Promise<AutomationPlan | undefined> {
  if (signal.aborted) return undefined;
  const planner = planAutomation(initialState, options);
  let step = planner.next();
  while (!step.done) {
    if (signal.aborted) return undefined;
    onProgress(step.value);
    await yieldControl();
    if (signal.aborted) return undefined;
    step = planner.next();
  }
  return step.value;
}
