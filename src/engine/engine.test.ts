import { describe, expect, it, vi } from 'vitest';
import { CITIES, FACTIONS, GENERALS, SCENARIOS, isCanonicalGeneral, isGeneralAvailable, type FactionId } from '../data/content';
import { HISTORICAL_EVENT_PROFILES_BY_ID, HISTORICAL_EVENT_PROFILES_BY_TITLE } from '../data/historical-events';
import {
  applyCommandToDraft, createGameState, estimatePersuadeSuccess, estimateStratagemSuccess, executeCommand, getAIConstructionPlan, getAvailableCommanders,
  getAvailableGeneralCandidates, getAvailableGeneralCount, getAvailableGenerals, getCityDefinition, getCityIncome, getCityIncomeWithGovernor, getCityOrderEfficiency, getDiplomacyAcceptanceChance, getFactionEconomy,
  getCapturedPrisoners, getDefenderFormation, getEffectiveGeneralStats, getEffectiveGeneralTraits, getFactionPower, getFormationModifiers, getFormationOutfittingCost, getGeneral, getGeneralRecruitmentBlockReason, getOwnedCities, getRecruitablePrisoners, getRecruitTroopCost, getScenarioObjectiveProgress,
  getSeasonalGrainPrice, getTradeQuote, isTreatyProtected, simulateCommands,
} from './engine';
import { exportSave, parseImportedSave, validateSave } from './storage';
import { ACTIONS_PER_TURN, MAX_CITY_RECRUITMENT_TROOPS, type GameCommand, type GameState } from './types';

function start(scenarioId = 'yellow-turban-184', player: FactionId = 'han') {
  return createGameState(scenarioId, player, 123456);
}
function commander(state: GameState) {
  const leader = FACTIONS.find((item) => item.id === state.playerFaction)!.leader;
  const generalId = state.factions[state.playerFaction].roster.find((id) => getGeneral(id)?.name === leader)
    ?? state.factions[state.playerFaction].roster[0];
  expect(generalId).toBeTruthy();
  return generalId;
}
function prepareAIDiplomacyState(seed = 1) {
  const state = start('three-kingdoms-214', 'sun-wu');
  for (const faction of Object.values(state.factions)) {
    faction.active = faction.id === 'sun-wu' || faction.id === 'shu-han';
  }
  for (const city of Object.values(state.cities)) {
    city.owner = 'cao-wei';
    city.troops = 10000;
    city.governorId = null;
  }
  const pair = CITIES.flatMap((source) => source.neighbors.map((targetId) => ({ source, targetId })))[0];
  const source = state.cities[pair.source.id];
  const target = state.cities[pair.targetId];
  source.owner = 'shu-han';
  source.troops = 10000;
  target.owner = 'sun-wu';
  target.troops = 10000;
  state.factions['shu-han'].gold = 2000;
  state.factions['shu-han'].food = 4000;
  state.rngSeed = seed;
  state.eventIndex = SCENARIOS.find((scenario) => scenario.id === state.scenarioId)!.historicalEvents.length;
  return { state, source, target };
}

function prepareEconomyState() {
  const state = start('three-kingdoms-214', 'cao-wei');
  const ownedIds = new Set(['beiping', 'ji', 'xiangping']);
  for (const faction of Object.values(state.factions)) faction.active = faction.id === state.playerFaction;
  for (const city of Object.values(state.cities)) {
    city.owner = ownedIds.has(city.id) ? state.playerFaction : null;
    city.troops = city.owner ? 1000 : 0;
    city.governorId = null;
    city.order = 60;
    city.morale = 70;
    city.prosperity = 20.2;
    city.development = 0;
    city.buildings = { farm: 0, market: 0, barracks: 0, wall: 0, academy: 0 };
  }
  const faction = state.factions[state.playerFaction];
  faction.gold = 100;
  faction.food = 500;
  faction.technology = { administration: 0, logistics: 0, warfare: 0 };
  faction.actionPoints = 0;
  state.campaignEffects = [];
  return state;
}

describe('immutable strategic commands', () => {
  it('creates an updated campaign state without mutating the previous state', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 921);
    const original = structuredClone(state);
    const cityId = Object.keys(state.cities).find((id) => id !== state.selectedCityId)!;

    const result = executeCommand(state, { type: 'SELECT_CITY', cityId });

    expect(result.error).toBeUndefined();
    expect(result.state).not.toBe(state);
    expect(result.state.selectedCityId).toBe(cityId);
    expect(state).toEqual(original);
  });

  it.each([
    { type: 'RAISE_TROOPS', cityId: 'luoyang', amount: 100 },
    { type: 'DEVELOP_CITY', cityId: 'luoyang', building: 'market' },
    { type: 'MOVE_TROOPS', fromId: 'luoyang', toId: 'changan', amount: 100 },
    { type: 'RESEARCH_TECH', branch: 'logistics' },
    { type: 'DIPLOMACY', target: 'sun-wu', offer: 'ceasefire' },
  ] satisfies GameCommand[])('reuses unchanged officer data after $type', (command) => {
    const state = start('three-kingdoms-214', 'cao-wei');
    const original = structuredClone(state);
    for (const officer of Object.values(state.generals)) Object.freeze(officer);
    Object.freeze(state.generals);

    const result = executeCommand(state, command);
    const simulated = simulateCommands(state, [command]);

    expect(result.error).toBeUndefined();
    expect(simulated.error).toBeUndefined();
    expect(result.state).toEqual(simulated.state);
    expect(result.state.generals).toBe(state.generals);
    expect(state).toEqual(original);
  });
});

describe('strategic command validation', () => {
  it.each([
    { field: 'unknown building', payload: { type: 'DEVELOP_CITY', cityId: 'lujiang', building: 'unknown' }, error: '请选择有效的建设项目。' },
    { field: 'coerced building', payload: { type: 'DEVELOP_CITY', cityId: 'lujiang', building: ['farm'] }, error: '请选择有效的建设项目。' },
    { field: 'coerced building city', payload: { type: 'DEVELOP_CITY', cityId: ['lujiang'], building: 'farm' }, error: '找不到该城池。' },
    { field: 'coerced troop-recruitment city', payload: { type: 'RAISE_TROOPS', cityId: ['lujiang'], amount: 500 }, error: '找不到该城池。' },
    { field: 'inherited technology branch', payload: { type: 'RESEARCH_TECH', branch: 'constructor' }, error: '请选择有效的研究项目。' },
    { field: 'unknown diplomatic offer', payload: { type: 'DIPLOMACY', target: 'cao-wei', offer: 'unknown' }, error: '无法识别该外交提议。' },
    { field: 'coerced diplomatic target', payload: { type: 'DIPLOMACY', target: ['sun-wu'], offer: 'improve' }, error: '无法与该势力交涉。' },
    { field: 'unknown cheat resource', payload: { type: 'CHEAT', effect: 'supplies', resource: 'unknown', amount: 100 }, error: '秘籍只能添加金钱或粮草。' },
    { field: 'unrelated faction property', payload: { type: 'CHEAT', effect: 'supplies', resource: 'actionPoints', amount: 100 }, error: '秘籍只能添加金钱或粮草。' },
    { field: 'unknown cheat effect', payload: { type: 'CHEAT', effect: 'unknown' }, error: '无法识别该秘籍。' },
    { field: 'inherited city ID', payload: { type: 'SELECT_CITY', cityId: 'constructor' }, error: '找不到该城池。' },
    { field: 'coerced city ID', payload: { type: 'SELECT_CITY', cityId: ['lujiang'] }, error: '找不到该城池。' },
    { field: 'coerced cheat city', payload: { type: 'CHEAT', effect: 'troops', cityId: ['lujiang'], amount: 500 }, error: '找不到该城池。' },
    { field: 'coerced governor city', payload: { type: 'APPOINT_GOVERNOR', cityId: ['lujiang'], generalId: null }, error: '找不到该城池。' },
    { field: 'coerced movement route', payload: { type: 'MOVE_TROOPS', fromId: ['lujiang'], toId: 'shouchun', amount: 100 }, error: '调兵路线两端都必须是己方城池。' },
    { field: 'missing governor ID', payload: { type: 'APPOINT_GOVERNOR', cityId: 'lujiang' }, error: '该武将当前不可任命。' },
    { field: 'empty governor ID', payload: { type: 'APPOINT_GOVERNOR', cityId: 'lujiang', generalId: '' }, error: '该武将当前不可任命。' },
  ])('rejects $field without changing the campaign', ({ payload, error }) => {
    const state = start('three-kingdoms-214', 'sun-wu');
    const original = structuredClone(state);

    const result = executeCommand(state, payload as unknown as GameCommand);

    expect(result.error).toBe(error);
    expect(result.state).toBe(state);
    expect(state).toEqual(original);
  });

  it('uses null to explicitly dismiss a governor', () => {
    const initial = start('three-kingdoms-214', 'sun-wu');
    const generalId = commander(initial);
    const appointment = executeCommand(initial, { type: 'APPOINT_GOVERNOR', cityId: 'lujiang', generalId });
    expect(appointment.error).toBeUndefined();
    expect(appointment.state.cities.lujiang.governorId).toBe(generalId);

    const dismissal = executeCommand(appointment.state, { type: 'APPOINT_GOVERNOR', cityId: 'lujiang', generalId: null });

    expect(dismissal.error).toBeUndefined();
    expect(dismissal.state.cities.lujiang.governorId).toBeNull();
    expect(dismissal.state.generals[generalId].governorCityId).toBeNull();
  });

  it('rejects unchanged governor appointments before spending an action or logging', () => {
    const initial = start('three-kingdoms-214', 'sun-wu');
    const city = getOwnedCities(initial).find((candidate) => !candidate.governorId)!;
    const generalId = initial.factions[initial.playerFaction].roster
      .find((id) => !initial.generals[id].governorCityId)!;
    const unchangedAppointment = { type: 'APPOINT_GOVERNOR', cityId: city.id, generalId } as const;
    const unchangedDismissal = { type: 'APPOINT_GOVERNOR', cityId: city.id, generalId: null } as const;
    const original = structuredClone(initial);

    const dismissed = executeCommand(initial, unchangedDismissal);

    expect(dismissed.error).toBe('该城太守未发生变化。');
    expect(dismissed.state).toBe(initial);
    expect(initial).toEqual(original);

    const appointed = executeCommand(initial, unchangedAppointment);
    expect(appointed.error).toBeUndefined();
    const appointedState = structuredClone(appointed.state);
    const repeated = executeCommand(appointed.state, unchangedAppointment);

    expect(repeated.error).toBe('该城太守未发生变化。');
    expect(repeated.state).toBe(appointed.state);
    expect(appointed.state).toEqual(appointedState);
  });

  it('rejects an unknown battle mode before starting a valid attack', () => {
    const state = start('three-kingdoms-214', 'sun-wu');
    const command: GameCommand = {
      type: 'START_ATTACK', fromId: 'lujiang', toId: 'shouchun', amount: 300, commanderId: commander(state),
    };
    expect(executeCommand(state, command).state.phase).toBe('battle');
    const original = structuredClone(state);

    const result = executeCommand(state, { ...command, mode: 'unknown' } as unknown as GameCommand);

    expect(result.error).toBe('请选择有效的战斗方式。');
    expect(result.state).toBe(state);
    expect(state).toEqual(original);
  });

  it('rolls back a diplomatic order and its random draw when a later command is invalid', () => {
    const state = start('three-kingdoms-214', 'sun-wu');
    const original = structuredClone(state);
    const offer: GameCommand = { type: 'DIPLOMACY', target: 'cao-wei', offer: 'ceasefire' };
    const invalid = { type: 'CHEAT', effect: 'unknown' } as unknown as GameCommand;
    const first = executeCommand(state, offer);
    expect(first.error).toBeUndefined();
    expect(first.state.rngSeed).not.toBe(state.rngSeed);
    expect(first.state.factions['sun-wu'].gold).toBeLessThan(state.factions['sun-wu'].gold);
    expect(first.state.factions['sun-wu'].relations).not.toEqual(state.factions['sun-wu'].relations);

    const result = simulateCommands(state, [offer, invalid]);

    expect(result.error).toBe('无法识别该秘籍。');
    expect(result.state).toBe(state);
    expect(state).toEqual(original);
  });

  it('returns a clear error for a missing command without changing the campaign', () => {
    const state = start();
    const original = structuredClone(state);

    const result = executeCommand(state, null as unknown as GameCommand);

    expect(result.error).toBe('无法识别这项指令。');
    expect(result.state).toBe(state);
    expect(state).toEqual(original);
  });
});

describe('public game-data lookups', () => {
  it.each(['constructor', '__proto__', 'toString'])('rejects inherited properties for the %s key', (key) => {
    const state = start('three-kingdoms-214', 'sun-wu');

    expect(getRecruitTroopCost(state, key, 500)).toEqual({ gold: 0, food: 0 });
    expect(getGeneral(key)).toBeUndefined();
    expect(getCityDefinition(key)).toBeUndefined();
  });

  it('keeps valid data lookups unchanged', () => {
    const state = start('three-kingdoms-214', 'sun-wu');

    expect(getRecruitTroopCost(state, 'lujiang', 500)).toEqual({ gold: 120, food: 160 });
    expect(getGeneral(state.factions[state.playerFaction].roster[0])?.id)
      .toBe(state.factions[state.playerFaction].roster[0]);
    expect(getCityDefinition('lujiang')?.id).toBe('lujiang');
  });
});

describe('safe integer boundaries for imported campaigns', () => {
  const limit = Number.MAX_SAFE_INTEGER;

  function roundTrip(state: GameState) {
    expect(validateSave(state)).toBe(true);
    return parseImportedSave(exportSave(state));
  }

  function openGranaryEvent() {
    const state = start('guandu-200', 'cao-wei');
    const profile = HISTORICAL_EVENT_PROFILES_BY_ID['ucha-granary'];
    state.pendingEvent = {
      id: 'guandu-200:granary-boundary', title: '乌巢粮仓', description: profile.description,
      year: state.year, choices: profile.choices, outcomeProfile: profile.id,
    };
    return state;
  }

  it('rejects a transfer beyond the destination capacity without spending a command', () => {
    const initial = start('three-kingdoms-214', 'cao-wei');
    initial.cities.beiping.troops = limit;
    initial.cities.ji.troops = limit;
    const state = roundTrip(initial);

    const result = executeCommand(state, { type: 'MOVE_TROOPS', fromId: 'beiping', toId: 'ji', amount: limit - 100 });

    expect(result.error).toBe('目标城池可接收的兵力不足 100 人。');
    expect(result.state).toBe(state);
    expect(result.state.factions[state.playerFaction].actionPoints).toBe(ACTIONS_PER_TURN);
    expect(roundTrip(result.state)).toEqual(initial);
  });

  it('allows a transfer that fills the exact destination capacity', () => {
    const initial = start('three-kingdoms-214', 'cao-wei');
    initial.cities.beiping.troops = 333;
    initial.cities.ji.troops = limit - 177;
    const state = roundTrip(initial);

    const result = executeCommand(state, { type: 'MOVE_TROOPS', fromId: 'beiping', toId: 'ji', amount: 177 });

    expect(result.error).toBeUndefined();
    expect(result.state.cities.beiping.troops).toBe(156);
    expect(result.state.cities.ji.troops).toBe(limit);
    expect(result.state.factions[state.playerFaction].actionPoints).toBe(ACTIONS_PER_TURN - 1);
    expect(roundTrip(result.state)).toEqual(result.state);
  });

  it('caps seasonal projections and settlement at safe balances', () => {
    const initial = prepareEconomyState();
    initial.factions[initial.playerFaction].gold = limit - 10;
    initial.factions[initial.playerFaction].food = limit - 10;
    const state = roundTrip(initial);

    expect(getFactionEconomy(state)).toMatchObject({ projectedGold: limit, projectedFood: limit, wouldStarve: false });
    const result = executeCommand(state, { type: 'END_TURN' });

    expect(result.error).toBeUndefined();
    expect(result.state.factions[state.playerFaction]).toMatchObject({ gold: limit, food: limit });
    expect(roundTrip(result.state)).toEqual(result.state);
  });

  it('keeps aggregate force and upkeep safe when imported cities each hold the maximum force', () => {
    const initial = prepareEconomyState();
    for (const city of getOwnedCities(initial)) city.troops = limit;
    initial.factions[initial.playerFaction].food = limit;
    const state = roundTrip(initial);

    const economy = getFactionEconomy(state);
    expect(economy.troops).toBe(limit);
    expect(Number.isSafeInteger(economy.upkeep)).toBe(true);
    expect(Number.isSafeInteger(economy.projectedFood)).toBe(true);

    const result = executeCommand(state, { type: 'END_TURN' });

    expect(result.error).toBeUndefined();
    expect(getFactionPower(result.state, state.playerFaction)).toBe(limit);
    expect(validateSave(result.state)).toBe(true);
    expect(roundTrip(result.state)).toEqual(result.state);
  });

  it.each(SCENARIOS)('settles every opening in $name with maximum-size imported balances and garrisons', (scenario) => {
    const playerFaction = scenario.activeFactions[0];
    const initial = createGameState(scenario, playerFaction, 943);
    for (const city of Object.values(initial.cities)) city.troops = limit;
    for (const factionId of scenario.activeFactions) {
      initial.factions[factionId].gold = limit;
      initial.factions[factionId].food = limit;
      initial.factions[factionId].renown = limit;
    }
    const state = roundTrip(initial);

    const result = executeCommand(state, { type: 'END_TURN' });

    expect(result.error).toBeUndefined();
    expect(validateSave(result.state)).toBe(true);
    expect(Object.values(result.state.cities).every((city) => Number.isSafeInteger(city.troops))).toBe(true);
    expect(Object.values(result.state.factions).every((faction) =>
      Number.isSafeInteger(faction.gold) && Number.isSafeInteger(faction.food) && Number.isSafeInteger(faction.renown))).toBe(true);
    expect(roundTrip(result.state)).toEqual(result.state);
  });

  it('reports only the food actually stored by a relief award and caps renown', () => {
    const initial = openGranaryEvent();
    initial.factions[initial.playerFaction].food = limit - 75;
    initial.factions[initial.playerFaction].renown = limit;
    const state = roundTrip(initial);

    const result = executeCommand(state, { type: 'HISTORICAL_EVENT_CHOICE', eventId: state.pendingEvent!.id, choice: 'relief' });

    expect(result.error).toBeUndefined();
    expect(result.state.factions[state.playerFaction]).toMatchObject({ food: limit, renown: limit });
    expect(result.state.log.some((entry) => entry.text.includes('增加 75 粮草'))).toBe(true);
    expect(result.state.campaignEffects?.[0]).toMatchObject({ kind: 'food-income' });
    expect(roundTrip(result.state)).toEqual(result.state);
  });

  it.each([
    { room: 75, logText: '增兵 75 人' },
    { room: 0, logText: '驻军已达数值上限' },
  ])('applies mobilization with $room places left in the garrison', ({ room, logText }) => {
    const initial = openGranaryEvent();
    const cityId = initial.selectedCityId;
    initial.cities[cityId].troops = limit - room;
    const state = roundTrip(initial);

    const result = executeCommand(state, { type: 'HISTORICAL_EVENT_CHOICE', eventId: state.pendingEvent!.id, choice: 'mobilize', cityId });

    expect(result.error).toBeUndefined();
    expect(result.state.cities[cityId].troops).toBe(limit);
    expect(result.state.cities[cityId].morale).toBe(state.cities[cityId].morale + 8);
    expect(result.state.factions[state.playerFaction].food).toBe(state.factions[state.playerFaction].food - 260);
    expect(result.state.log.some((entry) => entry.text.includes(logText))).toBe(true);
    expect(result.state.campaignEffects?.[0]).toMatchObject({ kind: 'defense-power', cityIds: [cityId] });
    expect(roundTrip(result.state)).toEqual(result.state);
  });

  it('keeps renown in range after a historical diplomatic award', () => {
    const initial = openGranaryEvent();
    initial.factions[initial.playerFaction].renown = limit - 1;
    const state = roundTrip(initial);

    const result = executeCommand(state, { type: 'HISTORICAL_EVENT_CHOICE', eventId: state.pendingEvent!.id, choice: 'diplomacy' });

    expect(result.error).toBeUndefined();
    expect(result.state.factions[state.playerFaction].renown).toBe(limit);
    expect(roundTrip(result.state)).toEqual(result.state);
  });

  it('keeps renown in range after capturing a city', () => {
    const initial = start('three-kingdoms-214', 'sun-wu');
    initial.factions[initial.playerFaction].renown = limit - 1;
    initial.cities.shouchun.troops = 0;
    const state = roundTrip(initial);

    const result = executeCommand(state, {
      type: 'START_ATTACK', fromId: 'lujiang', toId: 'shouchun', amount: 300, commanderId: commander(state), mode: 'auto',
    });

    expect(result.error).toBeUndefined();
    expect(result.state.cities.shouchun.owner).toBe(state.playerFaction);
    expect(result.state.factions[state.playerFaction].renown).toBe(limit);
    expect(roundTrip(result.state)).toEqual(result.state);
  });

  it('keeps returning survivors within the capacity of an imported battle’s source city', () => {
    const initial = start('three-kingdoms-214', 'sun-wu');
    const opened = executeCommand(initial, {
      type: 'START_ATTACK', fromId: 'lujiang', toId: 'shouchun', amount: 300, commanderId: commander(initial),
    });
    expect(opened.error).toBeUndefined();
    opened.state.cities.lujiang.troops = limit - 50;
    const state = roundTrip(opened.state);

    const result = executeCommand(state, { type: 'BATTLE_RETREAT' });

    expect(result.error).toBeUndefined();
    expect(result.state.battle).toBeNull();
    expect(result.state.cities.lujiang.troops).toBe(limit);
    expect(result.state.log[0].text).toContain('仅有 50 人归营');
    expect(roundTrip(result.state)).toEqual(result.state);
  });

  it.each([
    { counter: 'turn' as const, starting: { turn: limit - 2 }, reason: '回合数' },
    { counter: 'year' as const, starting: { year: limit - 1, season: 2 as const }, reason: '年份' },
  ])('allows the last valid season and rejects further advancement at the $counter limit', ({ counter, starting, reason }) => {
    const state = roundTrip(Object.assign(prepareEconomyState(), starting));
    const lastSeason = executeCommand(state, { type: 'END_TURN' });
    expect(lastSeason.error).toBeUndefined();
    expect(lastSeason.state[counter]).toBe(limit - 1);
    const lastSave = roundTrip(lastSeason.state);

    const result = executeCommand(lastSave, { type: 'END_TURN' });

    expect(result.error).toContain(reason);
    expect(result.state).toBe(lastSave);
    expect(result.state).toEqual(lastSeason.state);
  });
});

describe('published faction economy', () => {
  it('aggregates city fractions before rounding and does not mutate the campaign', () => {
    const state = prepareEconomyState();
    const original = structuredClone(state);
    const economy = getFactionEconomy(state);

    expect(economy).toEqual({
      currentGold: 100, currentFood: 500,
      cityCount: 3, troops: 3000, goldIncome: 199, cityFoodIncome: 162.57, eventFoodIncome: 0,
      foodIncome: 163, upkeep: 72, netFood: 91, projectedGold: 299, projectedFood: 591,
      wouldStarve: false, foodSeasonsRemaining: null,
    });
    const individuallyRounded = getOwnedCities(state).reduce((sum, city) => sum + Math.round(getCityIncome(state, city.id).food), 0);
    expect(individuallyRounded).toBe(162);
    expect(getFactionEconomy(state, state.playerFaction)).toEqual(economy);
    expect(state).toEqual(original);
  });

  it('forecasts appointed-governor income with the same calculation used at settlement', () => {
    const state = prepareEconomyState();
    const cityId = 'beiping';
    const generalId = 'cao-wei-06';
    state.factions[state.playerFaction].actionPoints = 1;
    state.generals[generalId].loyalty = 37;

    const forecast = getCityIncomeWithGovernor(state, cityId, generalId);
    const appointment = executeCommand(state, { type: 'APPOINT_GOVERNOR', cityId, generalId });
    expect(appointment.error).toBeUndefined();
    expect(getCityIncome(appointment.state, cityId)).toEqual(forecast);

    const expectedGoldIncome = Math.round(getOwnedCities(appointment.state)
      .reduce((total, city) => total + getCityIncome(appointment.state, city.id).gold, 0));
    const initialGold = appointment.state.factions[appointment.state.playerFaction].gold;
    const settled = executeCommand(appointment.state, { type: 'END_TURN' });

    expect(settled.error).toBeUndefined();
    expect(settled.state.factions[state.playerFaction].gold - initialGold).toBe(expectedGoldIncome);
    expect(state.cities[cityId].governorId).toBeNull();
    expect(state.generals[generalId].governorCityId).toBeNull();
  });

  it('includes only the faction’s unexpired food effects and rounds them together with city output', () => {
    const state = prepareEconomyState();
    const effect = {
      id: 'supply', sourceEventId: 'supply-event', title: '临时粮道', description: '提供季粮。',
      factionId: state.playerFaction, remainingSeasons: 1, kind: 'food-income' as const, amount: 2.5, cityIds: [],
    };
    state.campaignEffects = [
      effect,
      { ...effect, id: 'expired', remainingSeasons: 0, amount: 999 },
      { ...effect, id: 'foreign', factionId: 'sun-wu', amount: 999 },
      { ...effect, id: 'fortification', kind: 'defense-power', amount: 999 },
    ];
    const economy = getFactionEconomy(state);
    expect(economy.cityFoodIncome).toBeCloseTo(162.57);
    expect(economy.eventFoodIncome).toBe(2.5);
    expect(economy.foodIncome).toBe(165);
    expect(economy.projectedFood).toBe(593);

    const next = executeCommand(state, { type: 'END_TURN' });
    expect(next.error).toBeUndefined();
    expect(next.state.factions[state.playerFaction].food).toBe(economy.projectedFood);
    expect(next.state.campaignEffects).toEqual([]);
    expect(getFactionEconomy(next.state).eventFoodIncome).toBe(0);
  });

  it('uses logistics technology for army upkeep and retains the minimum upkeep with empty garrisons', () => {
    const state = prepareEconomyState();
    const ordinary = getFactionEconomy(state);
    state.factions[state.playerFaction].technology.logistics = 3;
    const efficient = getFactionEconomy(state);
    expect(ordinary.upkeep).toBe(72);
    expect(efficient.upkeep).toBe(45);
    expect(efficient.foodIncome).toBe(ordinary.foodIncome);
    expect(efficient.netFood).toBe(118);
    for (const city of getOwnedCities(state)) city.troops = 0;
    expect(getFactionEconomy(state)).toMatchObject({ troops: 0, upkeep: 20 });
  });

  it('does not charge upkeep or grant income to an inactive or landless faction', () => {
    const state = prepareEconomyState();
    state.factions[state.playerFaction].active = false;
    expect(getFactionEconomy(state)).toEqual({
      currentGold: 100, currentFood: 500,
      cityCount: 3, troops: 3000, goldIncome: 0, cityFoodIncome: 0, eventFoodIncome: 0,
      foodIncome: 0, upkeep: 0, netFood: 0, projectedGold: 100, projectedFood: 500,
      wouldStarve: false, foodSeasonsRemaining: null,
    });
    state.factions[state.playerFaction].active = true;
    for (const city of getOwnedCities(state)) city.owner = null;
    expect(getFactionEconomy(state)).toMatchObject({ cityCount: 0, troops: 0, goldIncome: 0, foodIncome: 0, upkeep: 0, projectedGold: 100, projectedFood: 500 });
  });

  it('distinguishes an exactly affordable final season from an actual food shortage', () => {
    const state = prepareEconomyState();
    for (const city of getOwnedCities(state)) city.troops = 10000;
    state.factions[state.playerFaction].food = 557;
    const exact = getFactionEconomy(state);
    expect(exact).toMatchObject({ foodIncome: 163, upkeep: 720, netFood: -557, projectedFood: 0, wouldStarve: false, foodSeasonsRemaining: 1 });
    const funded = executeCommand(state, { type: 'END_TURN' }).state;
    expect(funded.factions[state.playerFaction].food).toBe(exact.projectedFood);
    expect(funded.log.some((entry) => entry.text.includes('军粮不足'))).toBe(false);
    expect(funded.cities.beiping.morale).toBeCloseTo(70.55);

    state.factions[state.playerFaction].food = 556;
    const shortage = getFactionEconomy(state);
    expect(shortage).toMatchObject({ projectedFood: 0, wouldStarve: true, foodSeasonsRemaining: 0 });
    const starved = executeCommand(state, { type: 'END_TURN' }).state;
    expect(starved.factions[state.playerFaction].food).toBe(shortage.projectedFood);
    expect(starved.log.some((entry) => entry.text.includes('军粮不足'))).toBe(true);
    expect(starved.cities.beiping.morale).toBeCloseTo(58.55);
    expect(starved.cities.beiping.order).toBeCloseTo(53.7);
  });

  it('settles the published projection before city recovery, prosperity and governor loyalty change', () => {
    const state = prepareEconomyState();
    const governorId = 'cao-wei-06';
    state.cities.beiping.governorId = governorId;
    state.generals[governorId].governorCityId = 'beiping';
    state.generals[governorId].loyalty = 35;
    state.factions[state.playerFaction].technology.administration = 2;
    state.factions[state.playerFaction].technology.logistics = 2;
    const original = structuredClone(state);
    const economy = getFactionEconomy(state);
    const result = executeCommand(state, { type: 'END_TURN' });
    expect(result.error).toBeUndefined();
    expect(result.state.factions[state.playerFaction]).toMatchObject({ gold: economy.projectedGold, food: economy.projectedFood });
    expect(result.state.cities.beiping.order).toBeGreaterThan(state.cities.beiping.order);
    expect(result.state.cities.beiping.prosperity).toBeGreaterThan(state.cities.beiping.prosperity);
    expect(result.state.generals[governorId].loyalty).toBe(36);
    expect(state).toEqual(original);
  });
});

describe('battle tactics and routed armies', () => {
  function prepareBattle() {
    const state = start('three-kingdoms-214', 'sun-wu');
    state.cities.lujiang.troops = 20000;
    state.cities.lujiang.morale = 82;
    state.cities.shouchun.troops = 20000;
    state.cities.shouchun.morale = 70;
    state.cities.shouchun.fort = 2;
    const begun = executeCommand(state, {
      type: 'START_ATTACK', fromId: 'lujiang', toId: 'shouchun', amount: 10000, commanderId: commander(state),
    });
    expect(begun.error).toBeUndefined();
    return begun.state;
  }

  it('simulates a command batch on one clone and rolls it back if a later command fails', () => {
    const initial = prepareBattle();
    const original = structuredClone(initial);
    const commands = [{ type: 'BATTLE_SPEED' }, { type: 'BATTLE_TICK' }] as const;
    const clone = vi.spyOn(globalThis, 'structuredClone');

    try {
      const simulated = simulateCommands(initial, [...commands]);
      expect(clone).toHaveBeenCalledOnce();

      let replay = initial;
      for (const command of commands) replay = executeCommand(replay, command).state;
      expect(simulated.error).toBeUndefined();
      expect(simulated.state).toEqual(replay);
      expect(initial).toEqual(original);

      const failed = simulateCommands(initial, [
        { type: 'BATTLE_PAUSE' },
        { type: 'SELECT_CITY', cityId: 'missing-city' },
      ]);
      expect(failed).toMatchObject({ state: initial, error: '当前战斗中不能执行这项操作。' });
      expect(initial).toEqual(original);
    } finally {
      clone.mockRestore();
    }
  });

  it('uses defender skills and rally only on unpaused tactical ticks, including at double speed', () => {
    const begun = prepareBattle();
    begun.battle!.defender.morale = 30;
    const paused = executeCommand(begun, { type: 'BATTLE_TICK' });
    expect(paused.state.battle).toEqual(begun.battle);
    const resumed = executeCommand(paused.state, { type: 'BATTLE_PAUSE' });
    const firstTick = executeCommand(resumed.state, { type: 'BATTLE_TICK' });
    const defender = firstTick.state.battle!.defender;
    expect(defender.skillCooldown).toBeGreaterThan(0);
    expect(defender.rallyCooldown).toBe(44);
    expect(defender.morale).toBeGreaterThan(43);
    expect(firstTick.state.battle!.logs.some((line) => line.includes(`${getGeneral(defender.commanderId)!.name}发动`))).toBe(true);

    const beforeNextTactics = structuredClone(firstTick.state);
    beforeNextTactics.battle!.elapsedTicks = 14;
    Object.assign(beforeNextTactics.battle!.defender, { skillCooldown: 0, rallyCooldown: 0, morale: 30 });
    const faster = executeCommand(beforeNextTactics, { type: 'BATTLE_SPEED' });
    const tacticalPair = executeCommand(faster.state, { type: 'BATTLE_TICK' }).state;
    expect(tacticalPair.battle!.elapsedTicks).toBe(16);
    expect(tacticalPair.battle!.defender.skillCooldown).toBeGreaterThan(0);
    expect(tacticalPair.battle!.defender.rallyCooldown).toBe(44);

    const betweenTactics = structuredClone(tacticalPair);
    Object.assign(betweenTactics.battle!.defender, { skillCooldown: 0, rallyCooldown: 0, morale: 30 });
    const quietPair = executeCommand(betweenTactics, { type: 'BATTLE_TICK' }).state;
    expect(quietPair.battle!.elapsedTicks).toBe(18);
    expect(quietPair.battle!.defender.skillCooldown).toBe(0);
    expect(quietPair.battle!.defender.rallyCooldown).toBe(0);
    expect(quietPair.battle!.defender.morale).toBeLessThan(30);
  });

  it('matches a manually issued attacker policy to automatic battle without duplicate defender tactics', () => {
    const initial = prepareBattle();
    const automatic = executeCommand(initial, { type: 'BATTLE_AUTO_RESOLVE' });
    let manual = executeCommand(initial, { type: 'BATTLE_PAUSE' }).state;
    for (let tick = 0; tick < 181 && manual.battle; tick += 1) {
      const battle = manual.battle;
      if (battle.elapsedTicks % 15 === 0) {
        const nextOrder = battle.elapsedTicks % 30 === 0 ? 'flank' : 'charge';
        if (battle.attacker.morale < 35 && (battle.attacker.rallyCooldown ?? 0) === 0) {
          manual = executeCommand(manual, { type: 'BATTLE_ORDER', order: 'rally' }).state;
        }
        manual = executeCommand(manual, { type: 'BATTLE_ORDER', order: nextOrder }).state;
        if (manual.battle!.attacker.skillCooldown === 0) {
          manual = executeCommand(manual, { type: 'BATTLE_SKILL' }).state;
        }
      }
      manual = executeCommand(manual, { type: 'BATTLE_TICK' }).state;
    }
    expect(automatic.error).toBeUndefined();
    expect(manual).toEqual(automatic.state);
  });

  it('ends a battle when an automatic attacker skill routs the guard before it can counterattack', () => {
    const state = start('three-kingdoms-214', 'sun-wu');
    state.cities.lujiang.troops = 11000;
    state.cities.shouchun.troops = 10;
    state.cities.shouchun.fort = 0;
    const warrior = getAvailableCommanders(state).find((general) => general.archetype === 'warrior');
    expect(warrior).toBeDefined();
    const resolved = executeCommand(state, {
      type: 'START_ATTACK', fromId: 'lujiang', toId: 'shouchun', amount: 10000, commanderId: warrior!.id, mode: 'auto',
    });
    expect(resolved.error).toBeUndefined();
    expect(resolved.state.battle).toBeNull();
    expect(resolved.state.cities.shouchun).toMatchObject({ owner: state.playerFaction, troops: 10000 });
    expect(resolved.state.cities.lujiang.troops).toBe(1000);
  });

  it.each(['manual', 'auto'] as const)('takes an empty city in %s mode without receiving phantom casualties', (mode) => {
    const state = start('three-kingdoms-214', 'sun-wu');
    state.cities.lujiang.troops = 11000;
    state.cities.shouchun.troops = 0;
    state.cities.shouchun.fort = 0;
    const original = structuredClone(state);
    const begun = executeCommand(state, {
      type: 'START_ATTACK', fromId: 'lujiang', toId: 'shouchun', amount: 10000, commanderId: commander(state), mode,
    });
    const resolved = mode === 'auto' ? begun : executeCommand(
      executeCommand(begun.state, { type: 'BATTLE_PAUSE' }).state,
      { type: 'BATTLE_TICK' },
    );
    expect(resolved.error).toBeUndefined();
    expect(resolved.state.battle).toBeNull();
    expect(resolved.state.cities.shouchun).toMatchObject({ owner: state.playerFaction, troops: 10000 });
    expect(resolved.state.cities.lujiang.troops).toBe(1000);
    expect(state).toEqual(original);
    expect(validateSave(resolved.state)).toBe(true);
  });

  it.each([
    { side: 'attacker' as const, morale: 0 }, { side: 'attacker' as const, morale: 13 },
    { side: 'defender' as const, morale: 0 }, { side: 'defender' as const, morale: 13 },
  ])('settles a previously routed $side at morale $morale before any further attack', ({ side, morale }) => {
    const state = prepareBattle();
    state.battle![side].morale = morale;
    state.battle!.paused = false;
    state.battle!.speed = 2;
    const resolved = executeCommand(state, { type: 'BATTLE_TICK' });
    expect(resolved.error).toBeUndefined();
    expect(resolved.state.battle).toBeNull();
    if (side === 'attacker') {
      expect(resolved.state.cities.lujiang.troops).toBe(20000);
      expect(resolved.state.cities.shouchun).toMatchObject({ owner: 'cao-wei', troops: 20000 });
    } else {
      expect(resolved.state.cities.lujiang.troops).toBe(10000);
      expect(resolved.state.cities.shouchun).toMatchObject({ owner: state.playerFaction, troops: 10000 });
    }
    expect(validateSave(resolved.state)).toBe(true);
  });
});

describe('strategy engine', () => {
  it('uses one pure acceptance estimate that rises with the target faction’s attitude', () => {
    const state = start('three-kingdoms-214', 'cao-wei');
    const original = structuredClone(state);
    const cautiousReception = getDiplomacyAcceptanceChance(state, 'cao-wei', 'sun-wu', 'alliance', 5);
    const improvedReception = getDiplomacyAcceptanceChance(state, 'cao-wei', 'sun-wu', 'alliance', 19);

    expect(improvedReception - cautiousReception).toBeCloseTo(7.7);
    expect(cautiousReception).toBeGreaterThanOrEqual(8);
    expect(improvedReception).toBeLessThanOrEqual(92);
    expect(state).toEqual(original);
  });

  it('ties city income and food output to a readable public-order efficiency', () => {
    const state = start('three-kingdoms-214', 'cao-wei');
    const city = getOwnedCities(state)[0];
    city.order = 100;
    const prosperousOrderIncome = getCityIncome(state, city.id);
    city.order = 60;
    const stableOrderIncome = getCityIncome(state, city.id);
    city.order = 40;
    const lowOrderIncome = getCityIncome(state, city.id);
    city.order = 0;
    const collapsedOrderIncome = getCityIncome(state, city.id);

    expect(getCityOrderEfficiency(100)).toBe(1);
    expect(getCityOrderEfficiency(60)).toBe(1);
    expect(getCityOrderEfficiency(40)).toBeCloseTo(0.85);
    expect(getCityOrderEfficiency(0)).toBe(0.55);
    expect(stableOrderIncome).toEqual(prosperousOrderIncome);
    expect(lowOrderIncome.gold).toBeCloseTo(prosperousOrderIncome.gold * 0.85);
    expect(lowOrderIncome.food).toBeCloseTo(prosperousOrderIncome.food * 0.85);
    expect(collapsedOrderIncome.gold).toBeCloseTo(prosperousOrderIncome.gold * 0.55);
    expect(collapsedOrderIncome.food).toBeCloseTo(prosperousOrderIncome.food * 0.55);
  });

  it('gives AI factions distinct construction priorities based on temperament and food reserves', () => {
    const prepare = (factionId: FactionId, food = 2400) => {
      const state = start();
      for (const city of Object.values(state.cities)) {
        city.owner = null;
        city.troops = 0;
        city.fort = 1;
        city.prosperity = 50;
        city.buildings = { farm: 0, market: 0, barracks: 0, wall: 0, academy: 0 };
      }
      for (const faction of Object.values(state.factions)) faction.active = false;

      const sourceDefinition = CITIES.find((city) => city.neighbors.length > 0)!;
      const enemyId: FactionId = factionId === 'cao-wei' ? 'sun-wu' : 'cao-wei';
      state.cities[sourceDefinition.id].owner = factionId;
      state.cities[sourceDefinition.neighbors[0]].owner = enemyId;
      state.factions[factionId].active = true;
      state.factions[factionId].food = food;
      state.factions[factionId].gold = 4000;
      state.factions[enemyId].active = true;
      return { state, cityId: sourceDefinition.id };
    };

    const priorities: Array<[FactionId, string]> = [
      ['cao-wei', 'wall'],
      ['dong-zhuo', 'barracks'],
      ['yellow-turban', 'barracks'],
      ['shu-han', 'market'],
    ];
    for (const [factionId, building] of priorities) {
      const { state, cityId } = prepare(factionId);
      expect(getAIConstructionPlan(state, factionId)).toEqual({ cityId, building });
    }

    const lowFood = prepare('cao-wei', 0);
    expect(getAIConstructionPlan(lowFood.state, 'cao-wei')).toEqual({
      cityId: lowFood.cityId,
      building: 'farm',
    });
  });

  it('builds AI fortifications during a normal turn before spending actions on routine recruitment', () => {
    const state = start('three-kingdoms-214', 'sun-wu');
    const pair = CITIES.flatMap((source) => source.neighbors.map((targetId) => ({ source, target: state.cities[targetId] })))
      .find(({ source, target }) => state.cities[source.id].owner === 'cao-wei' && target?.owner === state.playerFaction);
    expect(pair).toBeDefined();

    for (const city of Object.values(state.cities)) {
      city.owner = null;
      city.troops = 0;
      city.governorId = null;
      city.fort = 1;
      city.buildings = { farm: 0, market: 0, barracks: 0, wall: 0, academy: 0 };
    }
    const source = state.cities[pair!.source.id];
    source.owner = 'cao-wei';
    const target = state.cities[pair!.target.id];
    target.owner = state.playerFaction;
    target.troops = 10000;

    const ai = state.factions['cao-wei'];
    ai.gold = 1000;
    ai.food = 1000;
    state.factions[state.playerFaction].actionPoints = 0;
    const result = executeCommand(state, { type: 'END_TURN' });

    expect(result.error).toBeUndefined();
    expect(result.state.cities[source.id].buildings.wall).toBeGreaterThan(0);
    expect(result.state.log.some((entry) => entry.text.includes('建成加固城防'))).toBe(true);
  });

  it('starts every scenario with coherent city, faction and general ownership', () => {
    for (const scenario of SCENARIOS) {
      const faction = scenario.activeFactions[0];
      const state = createGameState(scenario, faction, 77);
      expect(Object.keys(state.cities)).toHaveLength(CITIES.length);
      expect(state.phase).toBe('planning');
      expect(state.playerFaction).toBe(faction);
      expect(getOwnedCities(state)).toHaveLength(scenario.holdings[faction]?.length ?? 0);
      const rosterNames = state.factions[faction].roster.map((generalId) => getGeneral(generalId)!.name);
      expect(new Set(rosterNames).size).toBe(rosterNames.length);
      for (const generalId of state.factions[faction].roster) {
        expect(state.generals[generalId].faction).toBe(faction);
        expect(isCanonicalGeneral(getGeneral(generalId)!)).toBe(true);
        expect(isGeneralAvailable(getGeneral(generalId)!, state.year)).toBe(true);
      }
      expect(validateSave(state)).toBe(true);
    }
  });

  it('opens a choice after a scenario historical event and resolves its strategic tradeoff', () => {
    let state = start('three-kingdoms-214', 'cao-wei');
    state.factions[state.playerFaction].actionPoints = 0;
    for (let season = 0; season < 4; season += 1) {
      const next = executeCommand(state, { type: 'END_TURN' });
      expect(next.error).toBeUndefined();
      state = next.state;
    }
    const event = state.pendingEvent;
    expect(event?.title).toBe('汉中争夺');
    expect(event?.choices.map((choice) => choice.id)).toEqual(['relief', 'mobilize', 'diplomacy']);
    const city = getOwnedCities(state)[0];
    const initialGold = state.factions[state.playerFaction].gold;
    const initialFood = state.factions[state.playerFaction].food;
    const initialOrder = city.order;

    const resolved = executeCommand(state, { type: 'HISTORICAL_EVENT_CHOICE', eventId: event!.id, choice: 'relief' });
    expect(resolved.error).toBeUndefined();
    expect(resolved.state.pendingEvent).toBeNull();
    expect(resolved.state.factions[state.playerFaction].gold).toBe(initialGold - 180);
    expect(resolved.state.factions[state.playerFaction].food).toBe(initialFood + 300);
    const relief = HISTORICAL_EVENT_PROFILES_BY_ID[event!.outcomeProfile!].effects.relief;
    expect(resolved.state.cities[city.id].order).toBe(initialOrder + relief.order);
    expect(resolved.state.log[0].text).toContain(event!.choices[0].label);
  });

  it('turns the Guandu granary crisis into a themed three-way supply decision', () => {
    const state = start('guandu-200', 'cao-wei');
    state.season = 3;
    state.eventIndex = 1;
    state.factions[state.playerFaction].actionPoints = 0;
    const opened = executeCommand(state, { type: 'END_TURN' });
    const event = opened.state.pendingEvent;

    expect(event?.title).toBe('乌巢粮仓');
    expect(event?.description).toContain('官渡战线');
    expect(event?.choices.map((choice) => choice.label)).toEqual(['稳住军粮', '护送粮车', '联络诸侯']);

    const foodPlan = executeCommand(opened.state, { type: 'HISTORICAL_EVENT_CHOICE', eventId: event!.id, choice: 'relief' });
    expect(foodPlan.state.factions[state.playerFaction].food).toBe(opened.state.factions[state.playerFaction].food + 650);
    expect(foodPlan.state.factions[state.playerFaction].gold).toBe(opened.state.factions[state.playerFaction].gold - 180);

    const cityId = getOwnedCities(opened.state)[0].id;
    const troopPlan = executeCommand(opened.state, { type: 'HISTORICAL_EVENT_CHOICE', eventId: event!.id, choice: 'mobilize', cityId });
    expect(troopPlan.state.cities[cityId].troops).toBe(opened.state.cities[cityId].troops + 650);
    expect(troopPlan.state.cities[cityId].morale).toBe(opened.state.cities[cityId].morale + 8);

    const diplomacyPlan = executeCommand(opened.state, { type: 'HISTORICAL_EVENT_CHOICE', eventId: event!.id, choice: 'diplomacy' });
    const otherFaction = SCENARIOS.find((scenario) => scenario.id === state.scenarioId)!.activeFactions.find((factionId) => factionId !== state.playerFaction)!;
    expect(diplomacyPlan.state.factions[state.playerFaction].relations[otherFaction]).toBe(opened.state.factions[state.playerFaction].relations[otherFaction]! + 12);
    expect(diplomacyPlan.state.factions[otherFaction].relations[state.playerFaction]).toBe(opened.state.factions[otherFaction].relations[state.playerFaction]! + 12);
    expect(diplomacyPlan.state.factions[state.playerFaction].renown).toBe(opened.state.factions[state.playerFaction].renown + 4);
  });

  it('limits historical diplomacy to active factions that still control cities', () => {
    const state = start('guandu-200', 'cao-wei');
    const scenario = SCENARIOS.find((item) => item.id === state.scenarioId)!;
    const targetFaction = scenario.activeFactions.find((factionId) => factionId !== state.playerFaction
      && Object.values(state.cities).some((city) => city.owner === factionId))!;
    const remainingFaction = scenario.activeFactions.find((factionId) => factionId !== state.playerFaction
      && factionId !== targetFaction && Object.values(state.cities).some((city) => city.owner === factionId))!;
    expect(remainingFaction).toBeDefined();

    for (const city of Object.values(state.cities)) {
      if (city.owner === targetFaction) city.owner = null;
    }
    state.factions[targetFaction].active = true;
    const profile = HISTORICAL_EVENT_PROFILES_BY_ID['ucha-granary'];
    state.pendingEvent = {
      id: 'guandu-200:test-landless-diplomacy',
      title: '乌巢粮仓',
      description: '联络诸侯。',
      year: state.year,
      choices: profile.choices,
      outcomeProfile: profile.id,
    };
    const playerRelationBefore = state.factions[state.playerFaction].relations[remainingFaction] ?? 0;
    const livingFactionRelationBefore = state.factions[remainingFaction].relations[state.playerFaction] ?? 0;
    const targetRelationBefore = state.factions[state.playerFaction].relations[targetFaction] ?? 0;
    const landlessFactionRelationBefore = state.factions[targetFaction].relations[state.playerFaction] ?? 0;

    const result = executeCommand(state, {
      type: 'HISTORICAL_EVENT_CHOICE', eventId: state.pendingEvent.id, choice: 'diplomacy',
    });

    expect(result.error).toBeUndefined();
    expect(result.state.factions[state.playerFaction].relations[remainingFaction])
      .toBe(Math.min(100, playerRelationBefore + profile.effects.diplomacy.relation));
    expect(result.state.factions[remainingFaction].relations[state.playerFaction])
      .toBe(Math.min(100, livingFactionRelationBefore + profile.effects.diplomacy.relation));
    expect(result.state.factions[state.playerFaction].relations[targetFaction]).toBe(targetRelationBefore);
    expect(result.state.factions[targetFaction].relations[state.playerFaction]).toBe(landlessFactionRelationBefore);
  });

  it('lets a historical diplomatic initiative improve an opponent attitude enough to consider an alliance', () => {
    const state = start('guandu-200', 'cao-wei');
    const targetFaction: FactionId = 'shu-han';
    state.rngSeed = 1;
    state.factions[targetFaction].relations[state.playerFaction] = -4;
    state.pendingEvent = {
      id: 'guandu-200:test-diplomacy',
      title: '乌巢粮仓',
      description: '联络诸侯。',
      year: state.year,
      choices: HISTORICAL_EVENT_PROFILES_BY_ID['ucha-granary'].choices,
      outcomeProfile: 'ucha-granary',
    };

    const initiative = executeCommand(state, {
      type: 'HISTORICAL_EVENT_CHOICE', eventId: state.pendingEvent.id, choice: 'diplomacy',
    });
    expect(initiative.state.factions[targetFaction].relations[state.playerFaction]).toBe(8);

    const alliance = executeCommand(initiative.state, { type: 'DIPLOMACY', target: targetFaction, offer: 'alliance' });
    expect(alliance.error).toBeUndefined();
    expect(alliance.state.factions[state.playerFaction].gold).toBe(initiative.state.factions[state.playerFaction].gold - 260);
    expect(alliance.state.log[0].text).toMatch(/接受了.*结盟|婉拒了.*结盟/);
  });

  it('keeps the Ucha supply choice active for its stated seasons', () => {
    const state = start('guandu-200', 'cao-wei');
    state.season = 3;
    state.eventIndex = 1;
    state.factions[state.playerFaction].actionPoints = 0;
    const opened = executeCommand(state, { type: 'END_TURN' }).state;
    const event = opened.pendingEvent!;
    const relief = executeCommand(opened, { type: 'HISTORICAL_EVENT_CHOICE', eventId: event.id, choice: 'relief' });
    const modifier = relief.state.campaignEffects?.[0];

    expect(relief.error).toBeUndefined();
    expect(modifier).toMatchObject({
      title: '乌巢转运粮道', kind: 'food-income', amount: 120, remainingSeasons: 3,
      factionId: state.playerFaction, cityIds: [],
    });
    expect(validateSave(relief.state)).toBe(true);
    expect(parseImportedSave(exportSave(relief.state))).toEqual(relief.state);

    const foodBeforeSettlement = relief.state.factions[state.playerFaction].food;
    const cities = getOwnedCities(relief.state);
    const seasonalIncome = Math.round(cities.reduce((sum, city) => sum + getCityIncome(relief.state, city.id).food, 0));
    const totalTroops = cities.reduce((sum, city) => sum + city.troops, 0);
    const logistics = relief.state.factions[state.playerFaction].technology.logistics;
    const upkeep = Math.max(20, Math.ceil(totalTroops * (0.024 - logistics * 0.003)));
    let next = executeCommand(relief.state, { type: 'END_TURN' }).state;

    expect(next.factions[state.playerFaction].food).toBe(foodBeforeSettlement + seasonalIncome + 120 - upkeep);
    expect(next.campaignEffects?.[0].remainingSeasons).toBe(2);
    next = executeCommand(next, { type: 'END_TURN' }).state;
    expect(next.campaignEffects?.[0].remainingSeasons).toBe(1);
    next = executeCommand(next, { type: 'END_TURN' }).state;
    expect(next.campaignEffects).toEqual([]);
  });

  it('applies a historical fortification to the affected city defense in battle', () => {
    const state = start('three-kingdoms-214', 'cao-wei');
    const source = getOwnedCities(state).find((city) => CITIES.find((definition) => definition.id === city.id)!
      .neighbors.some((id) => state.cities[id].owner && state.cities[id].owner !== state.playerFaction))!;
    const targetId = CITIES.find((definition) => definition.id === source.id)!.neighbors
      .find((id) => state.cities[id].owner && state.cities[id].owner !== state.playerFaction)!;
    source.troops = 8000;
    state.cities[targetId].troops = 3000;
    const begun = executeCommand(state, {
      type: 'START_ATTACK', fromId: source.id, toId: targetId, amount: 5000, commanderId: commander(state),
    });
    const targetFaction = begun.state.cities[targetId].owner!;
    const fortified = structuredClone(begun.state);
    fortified.campaignEffects = [{
      id: 'test:fortification', sourceEventId: 'test', title: '守城工事', description: '守城战力提高。',
      factionId: targetFaction, remainingSeasons: 3, kind: 'defense-power', amount: 0.4, cityIds: [targetId],
    }];
    const tick = (battleState: GameState) => executeCommand(
      executeCommand(battleState, { type: 'BATTLE_PAUSE' }).state,
      { type: 'BATTLE_TICK' },
    ).state;
    const ordinaryTick = tick(begun.state);
    const fortifiedTick = tick(fortified);

    expect(ordinaryTick.battle).not.toBeNull();
    expect(fortifiedTick.battle).not.toBeNull();
    expect(fortifiedTick.battle!.attacker.troops).toBeLessThan(ordinaryTick.battle!.attacker.troops);
  });

  it('applies Red Cliffs training to the river cities held when the choice is made', () => {
    const state = createGameState('red-cliffs-208', 'sun-wu', 822);
    const profile = HISTORICAL_EVENT_PROFILES_BY_TITLE['赤壁之战'];
    const eventId = `${state.scenarioId}:${state.year}:test`;
    state.pendingEvent = {
      id: eventId, title: '赤壁之战', description: profile.description, year: state.year,
      choices: structuredClone(profile.choices), outcomeProfile: profile.id,
    };
    const result = executeCommand(state, { type: 'HISTORICAL_EVENT_CHOICE', eventId, choice: 'mobilize', cityId: state.selectedCityId });
    const expectedRiverCities = getOwnedCities(state)
      .filter((city) => CITIES.find((definition) => definition.id === city.id)?.terrain === 'river')
      .map((city) => city.id);

    expect(expectedRiverCities.length).toBeGreaterThan(0);
    expect(result.state.campaignEffects?.[0]).toMatchObject({
      title: '长江水寨操练', kind: 'defense-power', amount: 0.18, remainingSeasons: 3,
      cityIds: expectedRiverCities,
    });
  });

  it('applies Red Cliffs training to the deployed city when the faction holds no river city', () => {
    const state = createGameState('red-cliffs-208', 'cao-wei', 824);
    const profile = HISTORICAL_EVENT_PROFILES_BY_TITLE['赤壁之战'];
    const city = CITIES.find((definition) => definition.terrain !== 'river')!;
    for (const ownedCity of Object.values(state.cities)) ownedCity.owner = null;
    state.cities[city.id].owner = state.playerFaction;
    state.selectedCityId = city.id;
    const eventId = `${state.scenarioId}:${state.year}:no-river`;
    state.pendingEvent = {
      id: eventId, title: '赤壁之战', description: profile.description, year: state.year,
      choices: structuredClone(profile.choices), outcomeProfile: profile.id,
    };

    const result = executeCommand(state, {
      type: 'HISTORICAL_EVENT_CHOICE', eventId, choice: 'mobilize', cityId: city.id,
    });

    expect(result.error).toBeUndefined();
    expect(result.state.campaignEffects?.[0].cityIds).toEqual([city.id]);
    expect(profile.aftermath?.mobilize?.description).toContain('若尚未控制江河城池');
  });

  it('keeps the Yiling relief order recovery active across seasonal settlement', () => {
    const state = createGameState('yiling-221', 'shu-han', 823);
    const profile = HISTORICAL_EVENT_PROFILES_BY_TITLE['夷陵决战'];
    const eventId = `${state.scenarioId}:${state.year}:test`;
    state.pendingEvent = {
      id: eventId, title: '夷陵决战', description: profile.description, year: state.year,
      choices: structuredClone(profile.choices), outcomeProfile: profile.id,
    };
    const relief = executeCommand(state, { type: 'HISTORICAL_EVENT_CHOICE', eventId, choice: 'relief' }).state;
    const withoutAftermath = structuredClone(relief);
    withoutAftermath.campaignEffects = [];
    const cityId = getOwnedCities(relief).sort((a, b) => a.order - b.order)[0].id;
    const ordinaryNext = executeCommand(withoutAftermath, { type: 'END_TURN' }).state;
    const recoveryNext = executeCommand(relief, { type: 'END_TURN' }).state;

    expect(recoveryNext.cities[cityId].order - ordinaryNext.cities[cityId].order).toBe(2);
    expect(recoveryNext.campaignEffects?.[0].remainingSeasons).toBe(2);
  });

  it('applies every historical profile outcome and keeps the resulting save valid', () => {
    for (const [title, profile] of Object.entries(HISTORICAL_EVENT_PROFILES_BY_TITLE)) {
      const scenario = SCENARIOS.find((item) => item.historicalEvents.includes(title))!;
      const factionId = scenario.activeFactions[0];
      const initial = createGameState(scenario, factionId, 820);
      const city = getOwnedCities(initial)[0];
      const eventId = `${scenario.id}:${initial.year}:${title}`;

      for (const choice of profile.choices) {
        const state = structuredClone(initial);
        state.pendingEvent = {
          id: eventId,
          title,
          description: profile.description,
          year: state.year,
          choices: structuredClone(profile.choices),
          outcomeProfile: profile.id,
        };
        const result = executeCommand(state, {
          type: 'HISTORICAL_EVENT_CHOICE', eventId, choice: choice.id,
          ...(choice.id === 'mobilize' ? { cityId: city.id } : {}),
        });
        const player = result.state.factions[factionId];

        expect(result.error, `${title} ${choice.id}`).toBeUndefined();
        expect(result.state.pendingEvent, `${title} ${choice.id}`).toBeNull();
        if (choice.id === 'relief') {
          const effect = profile.effects.relief;
          expect(player.food).toBe(initial.factions[factionId].food + effect.food);
          expect(player.gold).toBe(initial.factions[factionId].gold - 180);
          expect(result.state.cities[city.id].order).toBe(Math.min(100, city.order + effect.order));
          expect(player.renown).toBe(initial.factions[factionId].renown + effect.renown);
        } else if (choice.id === 'mobilize') {
          const effect = profile.effects.mobilize;
          expect(player.food).toBe(initial.factions[factionId].food - 260);
          expect(result.state.cities[city.id].troops).toBe(city.troops + effect.troops);
          expect(result.state.cities[city.id].morale).toBe(Math.min(100, city.morale + effect.morale));
          expect(result.state.cities[city.id].fort).toBe(Math.min(7, city.fort + effect.fort));
        } else {
          const effect = profile.effects.diplomacy;
          expect(player.gold).toBe(initial.factions[factionId].gold - 240);
          for (const activeOtherFaction of scenario.activeFactions.filter((id) => id !== factionId)) {
            expect(player.relations[activeOtherFaction]).toBe(Math.min(
              100,
              initial.factions[factionId].relations[activeOtherFaction]! + effect.relation,
            ));
            expect(result.state.factions[activeOtherFaction].relations[factionId]).toBe(Math.min(
              100,
              initial.factions[activeOtherFaction].relations[factionId]! + effect.relation,
            ));
          }
          expect(player.renown).toBe(initial.factions[factionId].renown + effect.renown);
        }
        expect(validateSave(result.state), `${title} ${choice.id}`).toBe(true);
      }
    }
  });

  it('rejects invalid historical-event choices without consuming or replacing the event', () => {
    let state = start('three-kingdoms-214', 'cao-wei');
    state.factions[state.playerFaction].actionPoints = 0;
    for (let season = 0; season < 4; season += 1) state = executeCommand(state, { type: 'END_TURN' }).state;
    const original = structuredClone(state);

    const stale = executeCommand(state, { type: 'HISTORICAL_EVENT_CHOICE', eventId: 'other-event', choice: 'relief' });
    expect(stale.error).toContain('已经过期');
    expect(stale.state).toBe(state);

    const invalidCity = executeCommand(state, { type: 'HISTORICAL_EVENT_CHOICE', eventId: state.pendingEvent!.id, choice: 'mobilize', cityId: 'jianye' });
    expect(invalidCity.error).toContain('己方城池');
    expect(invalidCity.state).toBe(state);
    expect(state).toEqual(original);
  });

  it('auto-resolves an unanswered historical event before opening the next one', () => {
    let state = start('three-kingdoms-214', 'cao-wei');
    state.factions[state.playerFaction].actionPoints = 0;
    for (let season = 0; season < 8; season += 1) state = executeCommand(state, { type: 'END_TURN' }).state;

    expect(state.pendingEvent?.title).toBe('荆州风云');
    expect(state.eventIndex).toBe(2);
    expect(state.log.some((entry) => entry.text.includes('抉择逾期未议'))).toBe(true);
    expect(state.log.some((entry) => entry.text.includes('军府暂以安抚民心'))).toBe(true);
  });

  it('removes all same-year deaths from their faction roster and clears each governed city', () => {
    const state = start('yellow-turban-184', 'han');
    const faction = state.factions[state.playerFaction];
    const dyingGenerals = faction.roster.filter((id) =>
      GENERALS.find((general) => general.id === id)?.died === 189);
    expect(dyingGenerals.length).toBeGreaterThan(1);

    const governedCities = getOwnedCities(state).slice(0, dyingGenerals.length);
    expect(governedCities).toHaveLength(dyingGenerals.length);
    dyingGenerals.forEach((generalId, index) => {
      const city = governedCities[index];
      city.governorId = generalId;
      state.generals[generalId].governorCityId = city.id;
    });
    const originalRoster = [...faction.roster];
    state.year = 188;
    state.season = 3;
    state.eventIndex = SCENARIOS.find((scenario) => scenario.id === state.scenarioId)!.historicalEvents.length;

    const result = executeCommand(state, { type: 'END_TURN' });

    expect(result.error).toBeUndefined();
    expect(dyingGenerals.every((id) => !result.state.generals[id].alive && result.state.generals[id].governorCityId === null)).toBe(true);
    expect(result.state.factions[state.playerFaction].roster)
      .toEqual(originalRoster.filter((id) => !dyingGenerals.includes(id)));
    expect(governedCities.every((city) => result.state.cities[city.id].governorId === null)).toBe(true);
    const deathLogs = result.state.log.filter((entry) => entry.text.includes('病逝'));
    const dyingNames = dyingGenerals.map((id) => GENERALS.find((general) => general.id === id)!.name);
    expect(deathLogs.filter((entry) => dyingNames.some((name) => entry.text.includes(name))))
      .toHaveLength(dyingGenerals.length);
    expect(validateSave(result.state)).toBe(true);
  });

  it('expires the final historical event at the next year and keeps the save valid', () => {
    const state = start('three-kingdoms-214', 'cao-wei');
    const scenario = SCENARIOS.find((item) => item.id === state.scenarioId)!;
    state.season = 3;
    state.eventIndex = scenario.historicalEvents.length;
    state.pendingEvent = {
      id: `${scenario.id}:${state.year}:final`, title: scenario.historicalEvents.at(-1)!,
      description: '选择应对方略。', year: state.year,
      choices: [
        { id: 'relief', label: '赈济屯粮', description: '改善民心。' },
        { id: 'mobilize', label: '整军备战', description: '补充驻军。' },
        { id: 'diplomacy', label: '修好诸侯', description: '改善关系。' },
      ],
    };

    const next = executeCommand(state, { type: 'END_TURN' });

    expect(next.error).toBeUndefined();
    expect(next.state.year).toBe(state.year + 1);
    expect(next.state.pendingEvent).toBeNull();
    expect(next.state.log.some((entry) => entry.text.includes('抉择逾期未议'))).toBe(true);
    expect(validateSave(next.state)).toBe(true);
  });

  it('continues loading version-one saves that predate pending historical events', () => {
    const state = start();
    delete (state as Partial<GameState>).pendingEvent;
    expect(validateSave(state)).toBe(true);
    const loaded = parseImportedSave(exportSave(state));
    expect(loaded.scenarioId).toBe(state.scenarioId);
    expect(loaded.pendingEvent).toBeUndefined();
  });

  it('preserves the chosen AI difficulty as part of the campaign state', () => {
    expect(createGameState('dong-zhuo-190', 'yuan-shao', 11, 'veteran').difficulty).toBe('veteran');
    expect(createGameState('dong-zhuo-190', 'yuan-shao', 11, 'story').difficulty).toBe('story');
  });

  it('applies bounded cheat effects without spending action points', () => {
    const state = start();
    const city = getOwnedCities(state)[0];
    const startingActions = state.factions[state.playerFaction].actionPoints;
    const startingGold = state.factions[state.playerFaction].gold;
    const startingTroops = city.troops;
    const supplies = executeCommand(state, { type: 'CHEAT', effect: 'supplies', resource: 'gold', amount: 5000 });
    expect(supplies.error).toBeUndefined();
    expect(supplies.state.factions[state.playerFaction].gold).toBe(startingGold + 5000);
    const troops = executeCommand(supplies.state, { type: 'CHEAT', effect: 'troops', cityId: city.id, amount: 2500 });
    expect(troops.error).toBeUndefined();
    expect(troops.state.cities[city.id].troops).toBe(startingTroops + 2500);
    expect(troops.state.factions[state.playerFaction].actionPoints).toBe(startingActions);
    expect(troops.state.log[0].text).toContain('秘籍工具');
  });

  it('rejects invalid cheat amounts and foreign city targets without mutating state', () => {
    const state = start('three-kingdoms-214', 'cao-wei');
    const original = structuredClone(state);
    const invalidAmount = executeCommand(state, { type: 'CHEAT', effect: 'supplies', resource: 'gold', amount: -1 });
    expect(invalidAmount.error).toContain('整数');
    expect(invalidAmount.state).toBe(state);
    const foreignCity = Object.values(state.cities).find((city) => city.owner !== state.playerFaction)!;
    const invalidTarget = executeCommand(state, { type: 'CHEAT', effect: 'troops', cityId: foreignCity.id, amount: 500 });
    expect(invalidTarget.error).toContain('己方城池');
    expect(invalidTarget.state).toBe(state);
    expect(state).toEqual(original);
  });

  it('does not lower existing resources or troops that already exceed cheat caps', () => {
    const state = start();
    const city = getOwnedCities(state)[0];
    state.factions[state.playerFaction].gold = 10_500_000;
    city.troops = 10_500_000;
    const original = structuredClone(state);

    const supplies = executeCommand(state, { type: 'CHEAT', effect: 'supplies', resource: 'gold', amount: 1000 });
    const troops = executeCommand(state, { type: 'CHEAT', effect: 'troops', cityId: city.id, amount: 1000 });
    expect(supplies.error).toContain('秘籍上限');
    expect(troops.error).toContain('秘籍上限');
    expect(supplies.state).toBe(state);
    expect(troops.state).toBe(state);
    expect(state).toEqual(original);
  });

  it('can restore actions, max out a city and unlock the available roster through cheats', () => {
    const state = start();
    const city = getOwnedCities(state)[0];
    state.factions[state.playerFaction].actionPoints = 0;
    state.cities[city.id].buildings.farm = 0;
    const restored = executeCommand(state, { type: 'CHEAT', effect: 'restore-actions' });
    expect(restored.state.factions[state.playerFaction].actionPoints).toBe(2);
    const developed = executeCommand(restored.state, { type: 'CHEAT', effect: 'develop-city', cityId: city.id });
    expect(developed.error).toBeUndefined();
    expect(developed.state.cities[city.id]).toMatchObject({ fort: 7, order: 100, morale: 100, prosperity: 100, development: 6 });
    expect(developed.state.cities[city.id].buildings).toEqual({ farm: 3, market: 3, barracks: 3, wall: 3, academy: 3 });
    expect(developed.state.log[0].text).toContain('设施、城防、民心、士气、繁荣度和发展值升至上限');
    const general = getAvailableGenerals(developed.state)[0];
    const recruited = executeCommand(developed.state, { type: 'CHEAT', effect: 'recruit-general', cityId: city.id, generalId: general.id });
    expect(recruited.error).toBeUndefined();
    expect(recruited.state.factions[state.playerFaction].roster).toContain(general.id);
    const learned = executeCommand(recruited.state, { type: 'CHEAT', effect: 'technology' });
    expect(learned.state.factions[state.playerFaction].technology).toEqual({ logistics: 3, warfare: 3, administration: 3 });
  });

  it('rejects maxed-out development cheats without adding no-op battle-log entries', () => {
    const state = start();
    const city = getOwnedCities(state)[0];
    city.buildings = { farm: 3, market: 3, barracks: 3, wall: 3, academy: 3 };
    city.fort = 7;
    city.order = 100;
    city.morale = 100;
    city.prosperity = 100;
    city.development = 6;
    state.factions[state.playerFaction].actionPoints = ACTIONS_PER_TURN;
    state.factions[state.playerFaction].technology = { logistics: 3, warfare: 3, administration: 3 };
    const original = structuredClone(state);
    const commands: GameCommand[] = [
      { type: 'CHEAT', effect: 'restore-actions' },
      { type: 'CHEAT', effect: 'develop-city', cityId: city.id },
      { type: 'CHEAT', effect: 'technology' },
    ];
    const errors = [
      '本回合军令已满。',
      '此城各项已达秘籍上限。',
      '全部科技已达秘籍上限。',
    ];

    commands.forEach((command, index) => {
      const result = executeCommand(state, command);
      expect(result.error).toBe(errors[index]);
      expect(result.state).toBe(state);
      expect(state).toEqual(original);
    });
  });

  it('rejects invalid commands without changing the live game', () => {
    const state = start();
    const original = structuredClone(state);
    const result = executeCommand(state, { type: 'RAISE_TROOPS', cityId: 'jianye', amount: 250 });
    expect(result.error).toMatch(/整百/);
    expect(result.state).toBe(state);
    expect(state).toEqual(original);
  });

  it('spends action points and resources for recruitment and development', () => {
    const state = start();
    const city = getOwnedCities(state)[0];
    const oldTroops = city.troops;
    const oldFood = state.factions[state.playerFaction].food;
    const recruited = executeCommand(state, { type: 'RAISE_TROOPS', cityId: city.id, amount: 500 });
    expect(recruited.error).toBeUndefined();
    expect(recruited.state.cities[city.id].troops).toBe(oldTroops + 500);
    expect(recruited.state.factions[state.playerFaction].food).toBe(oldFood - 160);
    expect(recruited.state.factions[state.playerFaction].actionPoints).toBe(1);
    const developed = executeCommand(recruited.state, { type: 'DEVELOP_CITY', cityId: city.id, building: 'farm' });
    expect(developed.error).toBeUndefined();
    expect(developed.state.cities[city.id].buildings.farm).toBe(1);
    expect(developed.state.factions[state.playerFaction].actionPoints).toBe(0);
  });

  it('allows recruitment up to the city limit and rejects any excess without spending resources', () => {
    const state = start('three-kingdoms-214', 'cao-wei');
    const city = getOwnedCities(state)[0];
    city.troops = MAX_CITY_RECRUITMENT_TROOPS - 400;

    const reachesLimit = executeCommand(state, {
      type: 'RAISE_TROOPS', cityId: city.id, amount: 400,
    });
    expect(reachesLimit.error).toBeUndefined();
    expect(reachesLimit.state.cities[city.id].troops).toBe(MAX_CITY_RECRUITMENT_TROOPS);

    const beforeExcessRecruitment = structuredClone(reachesLimit.state);
    const excess = executeCommand(reachesLimit.state, {
      type: 'RAISE_TROOPS', cityId: city.id, amount: 100,
    });
    expect(excess.error).toContain('驻军募兵上限');
    expect(excess.state).toBe(reachesLimit.state);
    expect(reachesLimit.state).toEqual(beforeExcessRecruitment);
  });

  it('recruits an unaligned, age-eligible general', () => {
    const state = start();
    const recruitable = getAvailableGenerals(state)[0];
    expect(recruitable).toBeDefined();
    const cityId = getOwnedCities(state)[0].id;
    const next = executeCommand(state, { type: 'RECRUIT_GENERAL', cityId, generalId: recruitable.id });
    expect(next.error).toBeUndefined();
    expect(next.state.generals[recruitable.id].faction).toBe(state.playerFaction);
    expect(next.state.factions[state.playerFaction].roster).toContain(recruitable.id);
  });

  it('keeps duplicate historical names out of the recruitable pool', () => {
    const state = start('three-kingdoms-214', 'cao-wei');
    const sameName = GENERALS.filter((general) => general.name === '赵云');
    expect(sameName.length).toBeGreaterThan(1);
    state.generals[sameName[0].id].faction = 'cao-wei';

    expect(getAvailableGenerals(state).some((general) => general.id === sameName[1].id)).toBe(false);
  });

  it('matches historical-name eligibility and charisma ordering across scenario years', () => {
    for (const scenario of SCENARIOS) {
      const state = createGameState(scenario, scenario.activeFactions[0], 941);
      const years = [...new Set([
        scenario.year - 20, scenario.year, scenario.year + 15, scenario.year + 35, 240, 260,
      ])].sort((left, right) => left - right);

      for (const year of years) {
        state.year = year;
        const assignedNames = new Set(GENERALS
          .filter((general) => state.generals[general.id]?.faction)
          .map((general) => general.name));
        const expectedInContentOrder = GENERALS.filter((general) => {
          const person = state.generals[general.id];
          return person?.alive && !person.faction && !person.capturedBy
            && isGeneralAvailable(general, year) && !assignedNames.has(general.name);
        });
        const expected = [...expectedInContentOrder]
          .sort((left, right) => right.stats.charisma - left.stats.charisma);

        expect(getAvailableGeneralCandidates(state).map((general) => general.id))
          .toEqual(expectedInContentOrder.map((general) => general.id));
        expect(getAvailableGenerals(state).map((general) => general.id)).toEqual(expected.map((general) => general.id));
        expect(getAvailableGeneralCount(state)).toBe(expected.length);
      }
    }
  });

  it('scales recruitment costs to troop count and applies barracks training discounts', () => {
    const state = start();
    const city = getOwnedCities(state)[0];
    expect(getRecruitTroopCost(state, city.id, 100)).toEqual({ gold: 24, food: 32 });
    expect(getRecruitTroopCost(state, city.id, 500)).toEqual({ gold: 120, food: 160 });
    city.buildings.barracks = 2;
    expect(getRecruitTroopCost(state, city.id, 500)).toEqual({ gold: 96, food: 128 });
    const prior = { gold: state.factions[state.playerFaction].gold, food: state.factions[state.playerFaction].food, troops: city.troops };
    const raised = executeCommand(state, { type: 'RAISE_TROOPS', cityId: city.id, amount: 100 });
    expect(raised.error).toBeUndefined();
    expect(raised.state.cities[city.id].troops).toBe(prior.troops + 100);
    expect(raised.state.factions[state.playerFaction].gold).toBe(prior.gold - 20);
    expect(raised.state.factions[state.playerFaction].food).toBe(prior.food - 26);
  });

  it('releases captured officers and returns them to the recruitable pool', () => {
    const state = start('three-kingdoms-214', 'sun-wu');
    const enemyId = state.factions['shu-han'].roster[0];
    const prisoner = state.generals[enemyId];
    prisoner.capturedBy = state.playerFaction;
    const released = executeCommand(state, { type: 'RELEASE_PRISONER', generalId: enemyId });
    expect(released.error).toBeUndefined();
    expect(released.state.generals[enemyId].capturedBy).toBeNull();
    expect(released.state.generals[enemyId].faction).toBeNull();
    expect(released.state.factions['sun-wu'].roster).not.toContain(enemyId);
    expect(getAvailableGenerals(released.state).some((general) => general.id === enemyId)).toBe(true);
    expect(released.state.factions[released.state.playerFaction].actionPoints).toBe(state.factions[state.playerFaction].actionPoints - 1);
  });

  it('allows the captor to recruit a prisoner as a new officer', () => {
    const state = start('three-kingdoms-214', 'sun-wu');
    const generalId = state.factions['shu-han'].roster[0];
    state.generals[generalId].capturedBy = state.playerFaction;
    const beforeGold = state.factions[state.playerFaction].gold;
    const cityId = getOwnedCities(state)[0].id;
    const recruited = executeCommand(state, { type: 'RECRUIT_GENERAL', generalId, cityId });
    expect(recruited.error).toBeUndefined();
    expect(recruited.state.generals[generalId].faction).toBe(state.playerFaction);
    expect(recruited.state.generals[generalId].capturedBy).toBeNull();
    expect(recruited.state.factions[state.playerFaction].roster).toContain(generalId);
    expect(recruited.state.factions['shu-han'].roster).not.toContain(generalId);
    expect(recruited.state.factions[state.playerFaction].gold).toBe(beforeGold - 360);
  });

  it('blocks an ineligible same-name prisoner without spending resources and still allows release', () => {
    const state = start('three-kingdoms-214', 'shu-han');
    const duplicatePrisonerId = 'gongsun-08';
    expect(getGeneral(duplicatePrisonerId)?.name).toBe('赵云');
    expect(state.factions[state.playerFaction].roster).toContain('shu-han-05');
    state.generals[duplicatePrisonerId].capturedBy = state.playerFaction;
    expect(validateSave(state)).toBe(true);
    expect(getCapturedPrisoners(state).some((general) => general.id === duplicatePrisonerId)).toBe(true);
    expect(getRecruitablePrisoners(state).some((general) => general.id === duplicatePrisonerId)).toBe(false);
    expect(getGeneralRecruitmentBlockReason(state, duplicatePrisonerId)).toBe('同名武将已经在我方名册中。');
    const beforeRecruitment = structuredClone(state);

    const rejected = executeCommand(state, {
      type: 'RECRUIT_GENERAL', cityId: state.selectedCityId, generalId: duplicatePrisonerId,
    });
    expect(rejected.error).toBe('同名武将已经在我方名册中。');
    expect(rejected.state).toBe(state);
    expect(state).toEqual(beforeRecruitment);

    const released = executeCommand(state, { type: 'RELEASE_PRISONER', generalId: duplicatePrisonerId });
    expect(released.error).toBeUndefined();
    expect(released.state.generals[duplicatePrisonerId].capturedBy).toBeNull();
  });

  it('does not enroll the same officer twice and rejects release of an uncaptured officer', () => {
    const state = start();
    const generalId = state.factions[state.playerFaction].roster[0];
    const cityId = getOwnedCities(state)[0].id;
    expect(executeCommand(state, { type: 'RECRUIT_GENERAL', generalId, cityId }).error).toMatch(/已经在我方名册/);
    expect(executeCommand(state, { type: 'RELEASE_PRISONER', generalId }).error).toMatch(/俘虏/);
    expect(getAvailableCommanders(state)).toHaveLength(state.factions[state.playerFaction].roster.length);
  });

  it('only allows marching through reciprocal adjacent friendly cities', () => {
    const state = start();
    const pair = CITIES.flatMap((from) => from.neighbors.map((toId) => ({ from, to: state.cities[toId] })))
      .find(({ from, to }) => state.cities[from.id].owner === state.playerFaction && to?.owner === state.playerFaction);
    expect(pair).toBeDefined();
    const from = state.cities[pair!.from.id];
    const toTroops = state.cities[pair!.to.id].troops;
    const moved = executeCommand(state, { type: 'MOVE_TROOPS', fromId: from.id, toId: pair!.to.id, amount: 100 });
    expect(moved.error).toBeUndefined();
    expect(moved.state.cities[from.id].troops).toBe(from.troops - 100);
    expect(moved.state.cities[pair!.to.id].troops).toBe(toTroops + 100);
    const invalid = executeCommand(state, { type: 'MOVE_TROOPS', fromId: from.id, toId: CITIES[35].id, amount: 100 });
    expect(invalid.error).toBeDefined();
  });

  it('runs manual command, tactical battle resolution and retreats coherently', () => {
    const state = start('three-kingdoms-214', 'sun-wu');
    const city = getOwnedCities(state).find((ownedCity) => ownedCity.id === 'jianye')!;
    const target = CITIES.find((definition) => definition.id === city.id)!.neighbors
      .map((id) => state.cities[id]).find((candidate) => candidate.owner !== state.playerFaction)!;
    expect(target).toBeDefined();
    const result = executeCommand(state, { type: 'START_ATTACK', fromId: city.id, toId: target.id, amount: 300, commanderId: commander(state) });
    expect(result.error).toBeUndefined();
    expect(result.state.phase).toBe('battle');
    const tactical = executeCommand(result.state, { type: 'BATTLE_ORDER', order: 'flank' });
    expect(tactical.state.battle?.attacker.order).toBe('flank');
    const activated = executeCommand(tactical.state, { type: 'BATTLE_SKILL' });
    expect(activated.state.battle?.attacker.skillCooldown).toBeGreaterThan(0);
    const paused = executeCommand(activated.state, { type: 'BATTLE_PAUSE' });
    expect(paused.state.battle?.paused).toBe(false);
    const retreat = executeCommand(paused.state, { type: 'BATTLE_RETREAT' });
    expect(retreat.state.phase).toBe('planning');
    expect(retreat.state.battle).toBeNull();
    expect(retreat.state.cities[city.id].troops).toBeGreaterThan(0);
    expect(validateSave(retreat.state)).toBe(true);
  });

  it('reduces a wounded commander’s battle power and restores injury each season', () => {
    const state = start('three-kingdoms-214', 'sun-wu');
    const commanderId = commander(state);
    state.cities.jianye.troops = 5000;
    const targetId = CITIES.find((definition) => definition.id === 'jianye')!.neighbors.find((id) => state.cities[id].owner && state.cities[id].owner !== state.playerFaction)!;
    const battleWithInjury = (injury: number) => {
      const draft = structuredClone(state);
      draft.generals[commanderId].injury = injury;
      draft.cities[targetId].troops = 10000;
      const attack = executeCommand(draft, { type: 'START_ATTACK', fromId: 'jianye', toId: targetId, amount: 3000, commanderId });
      expect(attack.error).toBeUndefined();
      const running = executeCommand(attack.state, { type: 'BATTLE_PAUSE' });
      return executeCommand(running.state, { type: 'BATTLE_TICK' }).state;
    };
    const healthyBattle = battleWithInjury(0);
    const injuredBattle = battleWithInjury(100);
    expect(injuredBattle.battle?.defender.troops).toBeGreaterThan(healthyBattle.battle!.defender.troops);

    const decisiveState = structuredClone(state);
    decisiveState.cities[targetId].troops = 1;
    const decisiveAttack = executeCommand(decisiveState, { type: 'START_ATTACK', fromId: 'jianye', toId: targetId, amount: 3000, commanderId });
    expect(decisiveAttack.error).toBeUndefined();
    const routedCommanderId = decisiveAttack.state.battle!.defender.commanderId;
    const decisiveWin = executeCommand(decisiveAttack.state, { type: 'BATTLE_AUTO_RESOLVE' });
    expect(decisiveWin.state.cities[targetId].owner).toBe('sun-wu');
    expect(decisiveWin.state.generals[routedCommanderId].injury).toBe(22);

    let recovery = structuredClone(state);
    recovery.generals[commanderId].injury = 22;
    recovery = executeCommand(recovery, { type: 'END_TURN' }).state;
    expect(recovery.generals[commanderId].injury).toBe(14);
    recovery = executeCommand(recovery, { type: 'END_TURN' }).state;
    recovery = executeCommand(recovery, { type: 'END_TURN' }).state;
    expect(recovery.generals[commanderId].injury).toBe(0);
    expect(validateSave(recovery)).toBe(true);
  });

  it('builds siege pressure, empowers later assaults, breaches a held wall, and resets on capture', () => {
    const initial = start('three-kingdoms-214', 'sun-wu');
    const source = initial.cities.jianye;
    const targetId = CITIES.find((city) => city.id === source.id)!.neighbors
      .find((id) => initial.cities[id].owner && initial.cities[id].owner !== initial.playerFaction)!;
    const target = initial.cities[targetId];
    source.troops = 30000;
    target.troops = 10000;
    target.fort = 2;

    const assault = (state: GameState, attackerTroops = 3000) => {
      const ready = structuredClone(state);
      ready.factions[ready.playerFaction].actionPoints = 2;
      return executeCommand(ready, {
        type: 'START_ATTACK', fromId: source.id, toId: targetId, amount: attackerTroops, commanderId: commander(ready),
      });
    };
    const failSiege = (state: GameState) => {
      const begun = assault(state);
      expect(begun.error).toBeUndefined();
      const forcedRout = structuredClone(begun.state);
      forcedRout.battle!.attacker.troops = 0;
      forcedRout.battle!.paused = false;
      const result = executeCommand(forcedRout, { type: 'BATTLE_TICK' });
      expect(result.error).toBeUndefined();
      expect(result.state.battle).toBeNull();
      return result.state;
    };

    expect(target.siege).toBe(0);
    expect(validateSave(initial)).toBe(true);
    let pressured = failSiege(initial);
    expect(pressured.cities[targetId].siege).toBe(1);
    expect(pressured.cities[targetId].fort).toBe(2);
    pressured = failSiege(pressured);
    expect(pressured.cities[targetId].siege).toBe(2);
    pressured = failSiege(pressured);
    expect(pressured.cities[targetId].siege).toBe(3);
    expect(pressured.cities[targetId].fort).toBe(2);
    expect(pressured.log[0].text).toContain('3/3');

    const withPressure = structuredClone(initial);
    withPressure.cities[targetId].siege = 2;
    const unpressuredAttack = assault(initial);
    const pressuredAttack = assault(withPressure);
    expect(unpressuredAttack.error).toBeUndefined();
    expect(pressuredAttack.error).toBeUndefined();
    unpressuredAttack.state.battle!.paused = false;
    pressuredAttack.state.battle!.paused = false;
    const unpressuredTick = executeCommand(unpressuredAttack.state, { type: 'BATTLE_TICK' });
    const pressuredTick = executeCommand(pressuredAttack.state, { type: 'BATTLE_TICK' });
    expect(pressuredTick.state.battle!.defender.troops).toBeLessThan(unpressuredTick.state.battle!.defender.troops);

    const beforeBreach = structuredClone(pressured);
    const breached = failSiege(beforeBreach);
    expect(breached.cities[targetId].fort).toBe(1);
    expect(breached.cities[targetId].siege).toBe(0);

    const retreatState = structuredClone(initial);
    retreatState.cities[targetId].siege = 2;
    const retreatBattle = assault(retreatState);
    expect(retreatBattle.error).toBeUndefined();
    const retreated = executeCommand(retreatBattle.state, { type: 'BATTLE_RETREAT' });
    expect(retreated.state.cities[targetId].siege).toBe(2);
    expect(retreated.state.cities[targetId].fort).toBe(2);

    const captureState = structuredClone(initial);
    captureState.cities[targetId].troops = 1;
    captureState.cities[targetId].siege = 3;
    const captureBattle = assault(captureState, 10000);
    expect(captureBattle.error).toBeUndefined();
    const captured = executeCommand(captureBattle.state, { type: 'BATTLE_AUTO_RESOLVE' });
    expect(captured.state.cities[targetId].owner).toBe(initial.playerFaction);
    expect(captured.state.cities[targetId].fort).toBe(1);
    expect(captured.state.cities[targetId].siege).toBe(0);
    expect(validateSave(captured.state)).toBe(true);

    const invalidPressure = structuredClone(initial);
    (invalidPressure.cities[targetId] as { siege: number }).siege = 4;
    expect(validateSave(invalidPressure)).toBe(false);
  });

  it('makes rally a one-use morale action with cooldown instead of a persistent order', () => {
    const state = start('three-kingdoms-214', 'sun-wu');
    const source = state.cities.lujiang;
    const target = state.cities.shouchun;
    source.troops = 10200;
    target.troops = 9000;
    target.fort = 2;
    const begun = executeCommand(state, {
      type: 'START_ATTACK', fromId: source.id, toId: target.id, amount: 10000, commanderId: commander(state),
    });
    expect(begun.error).toBeUndefined();
    begun.state.battle!.attacker.morale = 40;

    const rallied = executeCommand(begun.state, { type: 'BATTLE_ORDER', order: 'rally' });
    expect(rallied.error).toBeUndefined();
    expect(rallied.state.battle?.attacker.morale).toBe(54);
    expect(rallied.state.battle?.attacker.order).toBe('charge');
    expect(rallied.state.battle?.attacker.rallyCooldown).toBe(45);
    expect(rallied.state.battle?.logs[0]).toContain('士气恢复 14');

    const repeated = executeCommand(rallied.state, { type: 'BATTLE_ORDER', order: 'rally' });
    expect(repeated.error).toContain('尚未恢复');
    expect(repeated.state).toBe(rallied.state);
    expect(validateSave(rallied.state)).toBe(true);

    let cooldownElapsed = executeCommand(rallied.state, { type: 'BATTLE_PAUSE' });
    for (let tick = 0; tick < 45; tick += 1) {
      cooldownElapsed = executeCommand(cooldownElapsed.state, { type: 'BATTLE_TICK' });
      expect(cooldownElapsed.state.battle).not.toBeNull();
    }
    expect(cooldownElapsed.state.battle?.attacker.rallyCooldown).toBe(0);
    const rallyAgain = executeCommand(cooldownElapsed.state, { type: 'BATTLE_ORDER', order: 'rally' });
    expect(rallyAgain.error).toBeUndefined();
    expect(rallyAgain.state.battle?.attacker.morale).toBeGreaterThan(cooldownElapsed.state.battle!.attacker.morale);

    const legacy = structuredClone(rallied.state);
    delete legacy.battle!.attacker.rallyCooldown;
    delete legacy.battle!.defender.rallyCooldown;
    expect(validateSave(legacy)).toBe(true);

    const legacyRally = structuredClone(legacy);
    legacyRally.battle!.attacker.order = 'rally';
    legacyRally.battle!.defender.order = 'rally';
    const migrated = parseImportedSave(exportSave(legacyRally));
    expect(migrated.battle?.attacker.order).toBe('charge');
    expect(migrated.battle?.defender.order).toBe('hold');
  });

  it('lets automated commanders use rally as a recovery pulse at low morale', () => {
    const state = start('three-kingdoms-214', 'sun-wu');
    const source = state.cities.lujiang;
    const target = state.cities.shouchun;
    source.troops = 10200;
    target.troops = 1;
    target.fort = 2;
    const begun = executeCommand(state, {
      type: 'START_ATTACK', fromId: source.id, toId: target.id, amount: 10000, commanderId: commander(state),
    });
    expect(begun.error).toBeUndefined();
    begun.state.battle!.attacker.morale = 34;
    begun.state.battle!.defender.morale = 37;

    const rallyResolved = executeCommand(begun.state, { type: 'BATTLE_AUTO_RESOLVE' });
    const cooldownState = structuredClone(begun.state);
    cooldownState.battle!.attacker.rallyCooldown = 45;
    const cooldownResolved = executeCommand(cooldownState, { type: 'BATTLE_AUTO_RESOLVE' });

    expect(rallyResolved.state.battle).toBeNull();
    expect(cooldownResolved.state.battle).toBeNull();
    expect(rallyResolved.state.cities.shouchun.owner).toBe('sun-wu');
    expect(rallyResolved.state.cities.shouchun.morale).toBe(cooldownResolved.state.cities.shouchun.morale + 14);
  });

  it('keeps cheat actions unavailable while a manual battle is active', () => {
    const state = start('three-kingdoms-214', 'sun-wu');
    const source = state.cities.jianye;
    const targetId = CITIES.find((definition) => definition.id === source.id)!.neighbors.find((id) => state.cities[id].owner !== state.playerFaction)!;
    const battle = executeCommand(state, { type: 'START_ATTACK', fromId: source.id, toId: targetId, amount: 300, commanderId: commander(state) });
    const originalBattle = structuredClone(battle.state);

    const cheat = executeCommand(battle.state, { type: 'CHEAT', effect: 'supplies', resource: 'gold', amount: 5000 });
    expect(cheat.error).toContain('当前战斗中');
    expect(cheat.state).toBe(battle.state);
    expect(battle.state).toEqual(originalBattle);
  });

  it('automatically resolves a battle using the same rules and advances the AI turn', () => {
    const state = start('three-kingdoms-214', 'sun-wu');
    const targetId = CITIES.find((definition) => definition.id === 'jianye')!.neighbors.find((id) => state.cities[id].owner !== state.playerFaction)!;
    const attack = executeCommand(state, { type: 'START_ATTACK', fromId: 'jianye', toId: targetId, amount: 300, commanderId: commander(state) });
    expect(attack.error).toBeUndefined();
    const resolved = executeCommand(attack.state, { type: 'BATTLE_AUTO_RESOLVE' });
    expect(resolved.state.phase).toBe('planning');
    expect(resolved.state.battle).toBeNull();
    expect(resolved.state.log.some((entry) => entry.kind === 'battle')).toBe(true);
    let turn = resolved.state;
    const before = turn.turn;
    turn.factions[turn.playerFaction].actionPoints = 0;
    for (let index = 0; index < 4; index += 1) turn = executeCommand(turn, { type: 'END_TURN' }).state;
    expect(turn.turn).toBe(before + 4);
    expect(turn.year).toBeGreaterThan(resolved.state.year);
    expect(turn.factions[turn.playerFaction].actionPoints).toBe(2);
    expect(turn.phase).toBe('planning');
  });

  it('supports automatic resolution immediately on the attack order', () => {
    const state = start('three-kingdoms-214', 'sun-wu');
    const targetId = CITIES.find((definition) => definition.id === 'jianye')!.neighbors.find((id) => state.cities[id].owner !== state.playerFaction)!;
    const result = executeCommand(state, { type: 'START_ATTACK', fromId: 'jianye', toId: targetId, amount: 300, commanderId: commander(state), mode: 'auto' });
    expect(result.error).toBeUndefined();
    expect(result.state.phase).toBe('planning');
    expect(result.state.battle).toBeNull();
    expect(result.state.log.some((entry) => entry.text.includes('易手') || entry.text.includes('击退'))).toBe(true);
    expect(result.state.factions[result.state.playerFaction].actionPoints).toBe(state.factions[state.playerFaction].actionPoints - 1);
  });

  it('lets an AI faction attack with deputy command when all its officers are unavailable', () => {
    const state = start('three-kingdoms-214', 'sun-wu');
    const pair = CITIES.flatMap((source) => source.neighbors.map((targetId) => ({ source, target: state.cities[targetId] })))
      .find(({ source, target }) => state.cities[source.id].owner === 'cao-wei' && target && target.owner !== 'cao-wei');
    expect(pair).toBeDefined();
    state.cities[pair!.source.id].troops = 4000;
    state.cities[pair!.target.id].troops = 100;
    for (const generalId of state.factions['cao-wei'].roster) state.generals[generalId].alive = false;
    const result = executeCommand(state, { type: 'END_TURN' });
    expect(result.error).toBeUndefined();
    expect(result.state.cities[pair!.target.id].owner).toBe('cao-wei');
    expect(result.state.log.some((entry) => entry.text.includes('曹魏') && entry.text.includes('占领城池'))).toBe(true);
  });

  it('screens AI attacks using the dispatched army rather than the source garrison', () => {
    const state = start('three-kingdoms-214', 'sun-wu');
    const pair = CITIES.flatMap((source) => source.neighbors.map((targetId) => ({ source, target: state.cities[targetId] })))
      .find(({ source, target }) => state.cities[source.id].owner === 'cao-wei' && target?.owner === state.playerFaction);
    expect(pair).toBeDefined();

    for (const city of Object.values(state.cities)) {
      city.owner = null;
      city.troops = 0;
      city.governorId = null;
      city.prosperity = 10;
      city.development = 0;
      city.buildings = { farm: 0, market: 0, barracks: 0, wall: 0, academy: 0 };
    }
    state.cities[pair!.source.id].owner = 'cao-wei';
    state.cities[pair!.source.id].troops = 1000;
    state.cities[pair!.target.id].owner = state.playerFaction;
    state.cities[pair!.target.id].troops = 1000;
    state.factions['cao-wei'].gold = 0;
    state.factions['cao-wei'].food = 0;

    const result = executeCommand(state, { type: 'END_TURN' });
    const sourceName = CITIES.find((city) => city.id === pair!.source.id)!.name;
    const targetName = CITIES.find((city) => city.id === pair!.target.id)!.name;

    expect(result.error).toBeUndefined();
    expect(result.state.cities[pair!.target.id].owner).toBe(state.playerFaction);
    expect(result.state.log.some((entry) => entry.text.includes(`自${sourceName}向${targetName}发起`))).toBe(false);
  });

  it('gives AI factions distinct attack thresholds from their strategic temperament', () => {
    const attemptedAttack = (factionId: 'dong-zhuo' | 'yuan-shao' | 'cao-wei' | 'shu-han') => {
      const state = createGameState('dong-zhuo-190', 'sun-wu', 938);
      for (const faction of Object.values(state.factions)) faction.active = faction.id === 'sun-wu' || faction.id === factionId;
      for (const city of Object.values(state.cities)) {
        city.owner = null;
        city.troops = 0;
        city.governorId = null;
      }

      const source = state.cities.beiping;
      const targetId = CITIES.find((city) => city.id === source.id)!.neighbors[0];
      source.owner = factionId;
      source.troops = 6000;
      state.cities[targetId].owner = state.playerFaction;
      state.cities[targetId].troops = 5000;
      state.cities[targetId].fort = 0;
      for (const neighborId of CITIES.find((city) => city.id === source.id)!.neighbors) {
        if (neighborId !== targetId) state.cities[neighborId].troops = 10000;
      }
      state.factions[factionId].gold = 0;
      state.factions[factionId].food = 0;

      const result = executeCommand(state, { type: 'END_TURN' });
      const sourceName = CITIES.find((city) => city.id === source.id)!.name;
      const targetName = CITIES.find((city) => city.id === targetId)!.name;
      return result.state.log.some((entry) => entry.text.includes(`自${sourceName}向${targetName}发起`));
    };

    expect(attemptedAttack('dong-zhuo')).toBe(true);
    expect(attemptedAttack('yuan-shao')).toBe(true);
    expect(attemptedAttack('cao-wei')).toBe(false);
    expect(attemptedAttack('shu-han')).toBe(false);
  });

  it.each([119_900, 119_950, MAX_CITY_RECRUITMENT_TROOPS])(
    'respects the AI city recruitment cap when starting at %i troops',
    (startingTroops) => {
      const state = start('three-kingdoms-214', 'sun-wu');
      const pair = CITIES.flatMap((source) => source.neighbors.map((targetId) => ({ source, targetId })))
        .find(({ source, targetId }) => state.cities[source.id].owner === 'cao-wei'
          && state.cities[targetId].owner === state.playerFaction);
      expect(pair).toBeDefined();

      for (const city of Object.values(state.cities)) {
        city.owner = null;
        city.troops = 1_000_000;
        city.governorId = null;
      }
      const source = state.cities[pair!.source.id];
      source.owner = 'cao-wei';
      source.troops = startingTroops;
      source.fort = 7;
      source.order = 100;
      source.morale = 100;
      source.prosperity = 100;
      source.buildings = { farm: 3, market: 3, barracks: 3, wall: 3, academy: 3 };
      const target = state.cities[pair!.targetId];
      target.owner = state.playerFaction;
      target.troops = 1_000_000;

      const ai = state.factions['cao-wei'];
      for (const generalId of ai.roster) state.generals[generalId].governorCityId = source.id;
      source.governorId = ai.roster[0] ?? null;
      ai.gold = 10_000;
      ai.food = 100_000;
      ai.technology.warfare = 3;
      ai.relations[state.playerFaction] = -100;
      state.factions[state.playerFaction].relations['cao-wei'] = -100;

      const recruitmentAmount = Math.floor(Math.min(500, MAX_CITY_RECRUITMENT_TROOPS - startingTroops) / 100) * 100;
      const cost = recruitmentAmount >= 100 ? getRecruitTroopCost(state, source.id, recruitmentAmount) : { gold: 0, food: 0 };
      const economy = getFactionEconomy(state, 'cao-wei');
      const result = executeCommand(state, { type: 'END_TURN' });

      expect(result.error).toBeUndefined();
      expect(result.state.cities[source.id].troops).toBe(startingTroops + recruitmentAmount);
      expect(result.state.cities[source.id].troops).toBeLessThanOrEqual(MAX_CITY_RECRUITMENT_TROOPS);
      expect(result.state.factions['cao-wei'].gold).toBe(economy.projectedGold - cost.gold);
      expect(result.state.factions['cao-wei'].food).toBe(economy.projectedFood - cost.food);
    },
  );

  it('keeps map-neighbor order when AI attack scores are tied', () => {
    const state = start('three-kingdoms-214', 'sun-wu');
    const sourceDefinition = CITIES.find((city) => city.id === 'changan')!;
    const [firstTargetId, secondTargetId, ...otherTargetIds] = sourceDefinition.neighbors;

    for (const faction of Object.values(state.factions)) faction.active = faction.id === 'sun-wu' || faction.id === 'cao-wei';
    for (const city of Object.values(state.cities)) {
      city.owner = null;
      city.troops = 0;
      city.fort = 0;
      city.governorId = null;
    }

    state.cities.changan.owner = 'cao-wei';
    state.cities.changan.troops = 6000;
    state.cities[firstTargetId].troops = 100;
    state.cities[secondTargetId].troops = 100;
    for (const cityId of otherTargetIds) state.cities[cityId].troops = 10000;
    state.cities.jianye.owner = 'sun-wu';

    const result = executeCommand(state, { type: 'END_TURN' });
    const sourceName = sourceDefinition.name;
    const firstTargetName = CITIES.find((city) => city.id === firstTargetId)!.name;
    const aiAttacks = result.state.log.filter((entry) => entry.text.includes(`自${sourceName}向`));

    expect(result.error).toBeUndefined();
    expect(aiAttacks.at(-1)?.text).toContain(`向${firstTargetName}发起`);
  });

  it('preserves player diplomacy costs and reciprocal relationship gains', () => {
    const state = start('three-kingdoms-214', 'sun-wu');
    const actor = state.factions[state.playerFaction];
    const target = state.factions['cao-wei'];
    const gold = actor.gold;
    const actorRelation = actor.relations['cao-wei'] ?? 0;
    const targetRelation = target.relations[state.playerFaction] ?? 0;

    const result = executeCommand(state, { type: 'DIPLOMACY', target: 'cao-wei', offer: 'improve' });

    expect(result.error).toBeUndefined();
    expect(result.state.factions[state.playerFaction].gold).toBe(gold - 120);
    expect(result.state.factions[state.playerFaction].actionPoints).toBe(actor.actionPoints - 1);
    expect(result.state.factions[state.playerFaction].relations['cao-wei']).toBe(actorRelation + 20);
    expect(result.state.factions['cao-wei'].relations[state.playerFaction]).toBe(targetRelation + 14);
    expect(result.state.log[0].text).toContain('我方');
  });

  it('rejects improving fully maxed relations without changing the simulation draft', () => {
    const state = start('three-kingdoms-214', 'sun-wu');
    state.factions['sun-wu'].relations['cao-wei'] = 100;
    state.factions['cao-wei'].relations['sun-wu'] = 100;
    const before = structuredClone(state);
    const command = { type: 'DIPLOMACY', target: 'cao-wei', offer: 'improve' } as const;

    const result = executeCommand(state, command);
    expect(result.error).toBe('双方关系已达上限。');
    expect(result.state).toBe(state);
    expect(applyCommandToDraft(state, command)).toBe(result.error);
    expect(state).toEqual(before);
  });

  it.each(['improve', 'alliance', 'ceasefire', 'break'] as const)(
    'rejects %s diplomacy with an active faction that has lost all cities',
    (offer) => {
      const state = start('three-kingdoms-214', 'sun-wu');
      state.factions['cao-wei'].active = true;
      for (const city of Object.values(state.cities)) {
        if (city.owner === 'cao-wei') city.owner = null;
      }
      const before = structuredClone(state);
      const command = { type: 'DIPLOMACY', target: 'cao-wei', offer } as const;

      const result = executeCommand(state, command);

      expect(result.error).toBe('该势力已失去全部城池，无法交涉。');
      expect(result.state).toBe(state);
      expect(applyCommandToDraft(state, command)).toBe(result.error);
      expect(state).toEqual(before);
    },
  );

  it.each([
    { cappedFaction: 'sun-wu', actorRelation: 100, targetRelation: 90, expectedActor: 100, expectedTarget: 100 },
    { cappedFaction: 'cao-wei', actorRelation: 70, targetRelation: 100, expectedActor: 90, expectedTarget: 100 },
  ])('can still improve relations when only $cappedFaction has reached the cap', ({ actorRelation, targetRelation, expectedActor, expectedTarget }) => {
    const state = start('three-kingdoms-214', 'sun-wu');
    const actor = state.factions['sun-wu'];
    actor.relations['cao-wei'] = actorRelation;
    state.factions['cao-wei'].relations['sun-wu'] = targetRelation;

    const result = executeCommand(state, { type: 'DIPLOMACY', target: 'cao-wei', offer: 'improve' });

    expect(result.error).toBeUndefined();
    expect(result.state.factions['sun-wu'].relations['cao-wei']).toBe(expectedActor);
    expect(result.state.factions['cao-wei'].relations['sun-wu']).toBe(expectedTarget);
    expect(result.state.factions['sun-wu'].gold).toBe(actor.gold - 120);
    expect(result.state.factions['sun-wu'].actionPoints).toBe(actor.actionPoints - 1);
  });

  it('lets a materially weaker AI request a reciprocal ceasefire and respect the pact', () => {
    const state = createGameState('three-kingdoms-214', 'sun-wu', 1);
    const pair = CITIES.flatMap((source) => source.neighbors.map((targetId) => ({ source, target: state.cities[targetId] })))
      .find(({ source, target }) => state.cities[source.id].owner === 'cao-wei' && target?.owner === state.playerFaction);
    expect(pair).toBeDefined();

    for (const city of Object.values(state.cities)) {
      city.owner = null;
      city.troops = 0;
      city.governorId = null;
      city.prosperity = 10;
      city.development = 0;
      city.buildings = { farm: 0, market: 0, barracks: 0, wall: 0, academy: 0 };
    }
    for (const faction of Object.values(state.factions)) {
      if (faction.id !== 'cao-wei' && faction.id !== state.playerFaction) faction.active = false;
    }
    const source = state.cities[pair!.source.id];
    const target = state.cities[pair!.target.id];
    source.owner = 'cao-wei';
    source.troops = 500;
    target.owner = state.playerFaction;
    target.troops = 10000;
    state.factions['cao-wei'].gold = 500;
    state.factions['cao-wei'].food = 0;
    state.factions[state.playerFaction].relations['cao-wei'] = 70;

    const expectedIncome = Math.round(getCityIncome(state, source.id).gold);
    const result = executeCommand(state, { type: 'END_TURN' });

    expect(result.error).toBeUndefined();
    expect(result.state.factions['cao-wei'].treaties[state.playerFaction]).toContain('ceasefire');
    expect(result.state.factions[state.playerFaction].treaties['cao-wei']).toContain('ceasefire');
    expect(result.state.factions['cao-wei'].gold).toBe(500 + expectedIncome - 150);
    expect(result.state.log.some((entry) => entry.text.includes('曹魏') && entry.text.includes('停战提议'))).toBe(true);
    expect(result.state.log.some((entry) => entry.text.includes(`自${CITIES.find((city) => city.id === source.id)!.name}向${CITIES.find((city) => city.id === target.id)!.name}发起`))).toBe(false);

    const attackThroughPact = executeCommand(result.state, {
      type: 'START_ATTACK', fromId: target.id, toId: source.id, amount: 300, commanderId: commander(result.state),
    });
    expect(attackThroughPact.error).toContain('约定');
    expect(attackThroughPact.state).toBe(result.state);
  });

  it('lets a diplomatic AI form a reciprocal alliance with a trusted faction', () => {
    const { state, source, target } = prepareAIDiplomacyState();
    state.factions['shu-han'].relations['sun-wu'] = 70;
    state.factions['sun-wu'].relations['shu-han'] = 70;
    const initialGold = state.factions['shu-han'].gold;
    const expectedIncome = Math.round(getCityIncome(state, source.id).gold);

    const result = executeCommand(state, { type: 'END_TURN' });

    expect(result.error).toBeUndefined();
    expect(result.state.factions['shu-han'].treaties['sun-wu']).toContain('alliance');
    expect(result.state.factions['sun-wu'].treaties['shu-han']).toContain('alliance');
    expect(result.state.factions['shu-han'].gold).toBe(initialGold + expectedIncome - 260);
    expect(result.state.factions['shu-han'].relations['sun-wu']).toBe(88);
    expect(result.state.factions['sun-wu'].relations['shu-han']).toBe(84);
    expect(isTreatyProtected(result.state, 'shu-han', 'sun-wu')).toBe(true);
    expect(result.state.log.some((entry) => entry.text.includes('接受了') && entry.text.includes('结盟'))).toBe(true);

    const attackThroughAlliance = executeCommand(result.state, {
      type: 'START_ATTACK', fromId: target.id, toId: source.id, amount: 300, commanderId: commander(result.state),
    });
    expect(attackThroughAlliance.error).toContain('约定');
    expect(attackThroughAlliance.state).toBe(result.state);
  });

  it('lets a diplomatic AI improve reciprocal relations before proposing an alliance', () => {
    const { state, source } = prepareAIDiplomacyState();
    const initialGold = state.factions['shu-han'].gold;
    const expectedIncome = Math.round(getCityIncome(state, source.id).gold);

    let result = executeCommand(state, { type: 'END_TURN' });

    expect(result.error).toBeUndefined();
    expect(result.state.factions['shu-han'].relations['sun-wu']).toBe(12);
    expect(result.state.factions['sun-wu'].relations['shu-han']).toBe(6);
    expect(result.state.factions['shu-han'].gold).toBe(initialGold + expectedIncome - 120);
    expect(result.state.factions['shu-han'].treaties['sun-wu'] ?? []).toEqual([]);
    expect(result.state.log.some((entry) => entry.text.includes('关系有所改善'))).toBe(true);

    for (let season = 0; season < 4; season += 1) {
      result = executeCommand(result.state, { type: 'END_TURN' });
      expect(result.error).toBeUndefined();
    }
    expect(result.state.factions['shu-han'].treaties['sun-wu']).toContain('alliance');
    expect(isTreatyProtected(result.state, 'sun-wu', 'shu-han')).toBe(true);
  });

  it('recruits a historic general when its roster is below the holdings-based target', () => {
    const state = start('three-kingdoms-214', 'sun-wu');
    const pair = CITIES.flatMap((source) => source.neighbors.map((targetId) => ({ source, target: state.cities[targetId] })))
      .find(({ source, target }) => state.cities[source.id].owner === 'cao-wei' && target?.owner === state.playerFaction);
    expect(pair).toBeDefined();

    for (const city of Object.values(state.cities)) {
      city.owner = null;
      city.troops = 0;
      city.governorId = null;
      city.prosperity = 10;
      city.development = 0;
      city.buildings = { farm: 0, market: 0, barracks: 0, wall: 0, academy: 0 };
    }
    const source = state.cities[pair!.source.id];
    source.owner = 'cao-wei';
    source.troops = 500;
    const target = state.cities[pair!.target.id];
    target.owner = state.playerFaction;
    target.troops = 10000;

    const ai = state.factions['cao-wei'];
    ai.roster = [];
    ai.gold = 1000;
    ai.food = 0;
    const candidate = getAvailableGenerals(state)[0];
    expect(candidate).toBeDefined();
    const expectedGold = ai.gold + Math.round(getCityIncome(state, source.id).gold) - 720;

    const firstSeason = executeCommand(state, { type: 'END_TURN' });

    expect(firstSeason.error).toBeUndefined();
    expect(firstSeason.state.season).toBe(1);
    expect(firstSeason.state.factions['cao-wei'].roster).toHaveLength(2);
    expect(firstSeason.state.factions['cao-wei'].roster).toContain(candidate!.id);
    expect(firstSeason.state.generals[candidate!.id].faction).toBe('cao-wei');
    expect(getAvailableCommanders(firstSeason.state, 'cao-wei').map((general) => general.id)).toContain(candidate!.id);
    expect(firstSeason.state.factions['cao-wei'].gold).toBe(expectedGold);
    expect(firstSeason.state.factions['cao-wei'].food).toBeLessThan(160);
    expect(firstSeason.state.cities[target.id].owner).toBe(state.playerFaction);

    const secondSeason = executeCommand(firstSeason.state, { type: 'END_TURN' });
    expect(secondSeason.error).toBeUndefined();
    expect(secondSeason.state.season).toBe(2);
    expect(secondSeason.state.factions['cao-wei'].roster).toHaveLength(2);
  });

  it('assigns an available governor and develops food production without exceeding seasonal resources or actions', () => {
    const state = start('three-kingdoms-214', 'sun-wu');
    const pair = CITIES.flatMap((source) => source.neighbors.map((targetId) => ({ source, target: state.cities[targetId] })))
      .find(({ source, target }) => state.cities[source.id].owner === 'cao-wei' && target?.owner === state.playerFaction);
    expect(pair).toBeDefined();

    for (const city of Object.values(state.cities)) {
      city.owner = null;
      city.troops = 0;
      city.governorId = null;
      city.prosperity = 45;
      city.development = 1;
      city.buildings = { farm: 0, market: 0, barracks: 0, wall: 0, academy: 0 };
    }
    const source = state.cities[pair!.source.id];
    source.owner = 'cao-wei';
    source.troops = 500;
    const target = state.cities[pair!.target.id];
    target.owner = state.playerFaction;
    target.troops = 10000;

    const ai = state.factions['cao-wei'];
    const existingGenerals = ai.roster.slice(0, 2);
    ai.roster = existingGenerals;
    for (const generalId of existingGenerals) {
      state.generals[generalId].governorCityId = null;
      expect(state.generals[generalId].alive).toBe(true);
    }
    ai.gold = 1000;
    ai.food = 0;

    let result = executeCommand(state, { type: 'END_TURN' });
    expect(result.error).toBeUndefined();
    expect(result.state.cities[source.id].governorId).toBeTruthy();
    expect(result.state.cities[source.id].buildings.farm).toBe(1);
    expect(result.state.factions['cao-wei'].gold).toBeGreaterThanOrEqual(0);
    expect(result.state.factions['cao-wei'].food).toBeGreaterThanOrEqual(0);
    expect(result.state.factions['cao-wei'].actionPoints).toBe(ACTIONS_PER_TURN);
    expect(result.state.log.filter((entry) => entry.turn === state.turn && /任命.+为太守|建成屯田设施/.test(entry.text))).toHaveLength(2);
    expect(result.state.cities[target.id].owner).toBe(state.playerFaction);

    result = executeCommand(result.state, { type: 'END_TURN' });
    expect(result.error).toBeUndefined();
    expect(result.state.cities[source.id].buildings.farm).toBeGreaterThanOrEqual(1);
    expect(result.state.factions['cao-wei'].gold).toBeGreaterThanOrEqual(0);
    expect(result.state.factions['cao-wei'].food).toBeGreaterThanOrEqual(0);
    expect(result.state.factions['cao-wei'].actionPoints).toBeLessThanOrEqual(ACTIONS_PER_TURN);
    expect(result.state.log.filter((entry) => entry.turn === result.state.turn - 1 && /任命.+为太守|建成|新募|完成「|接受招揽/.test(entry.text)).length).toBeLessThanOrEqual(ACTIONS_PER_TURN);
    expect(result.state.cities[target.id].owner).toBe(state.playerFaction);
  });

  it('charges AI the published cost when researching a higher technology level', () => {
    const state = start('three-kingdoms-214', 'sun-wu');
    const borderingPair = CITIES.flatMap((source) => source.neighbors.map((targetId) => ({ source, target: state.cities[targetId] })))
      .find(({ source, target }) => state.cities[source.id].owner === 'cao-wei' && target?.owner === state.playerFaction);
    expect(borderingPair).toBeDefined();

    for (const city of Object.values(state.cities)) {
      city.owner = state.playerFaction;
      city.troops = 100000;
      city.governorId = null;
    }
    const source = state.cities[borderingPair!.source.id];
    source.owner = 'cao-wei';
    source.troops = 20000;
    source.buildings = { farm: 3, market: 3, barracks: 3, wall: 3, academy: 3 };
    const target = state.cities[borderingPair!.target.id];
    target.owner = state.playerFaction;
    target.troops = 100000;

    const ai = state.factions['cao-wei'];
    ai.roster = ai.roster.slice(0, 2);
    ai.technology.warfare = 1;
    ai.gold = 840;
    ai.food = 0;
    ai.relations[state.playerFaction] = -100;
    state.factions[state.playerFaction].relations['cao-wei'] = -100;
    for (const person of Object.values(state.generals)) person.governorCityId = null;
    source.governorId = ai.roster[0] ?? null;
    if (source.governorId) state.generals[source.governorId].governorCityId = source.id;

    const expectedIncome = Math.round(getCityIncome(state, source.id).gold);
    const result = executeCommand(state, { type: 'END_TURN' });

    expect(result.error).toBeUndefined();
    expect(result.state.factions['cao-wei'].technology.warfare).toBe(2);
    expect(result.state.factions['cao-wei'].gold).toBe(expectedIncome);
    expect(result.state.log.some((entry) => entry.text.includes('完成「阵法演练」研究，当前 2 级'))).toBe(true);
  });

  it('settles exactly the published city income forecast before changing city prosperity', () => {
    const state = start();
    const faction = state.factions[state.playerFaction];
    faction.actionPoints = 0;
    faction.technology.administration = 2;
    const before = faction.gold;
    const expectedIncome = getOwnedCities(state).reduce((total, city) => total + getCityIncome(state, city.id).gold, 0);
    const next = executeCommand(state, { type: 'END_TURN' }).state;
    expect(next.factions[state.playerFaction].gold - before).toBe(Math.round(expectedIncome));
  });

  it('uses governor loyalty and traits in the published income and seasonal city recovery', () => {
    const initial = start('three-kingdoms-214', 'cao-wei');
    const cityId = getOwnedCities(initial)[0].id;
    const governorId = 'cao-wei-06';
    expect(initial.factions[initial.playerFaction].roster).toContain(governorId);

    const prepare = (loyalty: number) => {
      const state = structuredClone(initial);
      state.factions[state.playerFaction].actionPoints = 0;
      state.cities[cityId].governorId = governorId;
      state.generals[governorId].governorCityId = cityId;
      state.generals[governorId].loyalty = loyalty;
      return state;
    };
    const lowLoyalty = prepare(35);
    const highLoyalty = prepare(100);
    const lowIncome = getCityIncome(lowLoyalty, cityId);
    const highIncome = getCityIncome(highLoyalty, cityId);
    const expectedLowIncome = getOwnedCities(lowLoyalty).reduce((total, city) => total + getCityIncome(lowLoyalty, city.id).gold, 0);
    const expectedHighIncome = getOwnedCities(highLoyalty).reduce((total, city) => total + getCityIncome(highLoyalty, city.id).gold, 0);
    const initialGoldLow = lowLoyalty.factions[lowLoyalty.playerFaction].gold;
    const initialGoldHigh = highLoyalty.factions[highLoyalty.playerFaction].gold;
    const initialOrderLow = lowLoyalty.cities[cityId].order;
    const initialOrderHigh = highLoyalty.cities[cityId].order;
    const settledLow = executeCommand(lowLoyalty, { type: 'END_TURN' }).state;
    const settledHigh = executeCommand(highLoyalty, { type: 'END_TURN' }).state;

    expect(lowIncome.gold).toBeLessThan(highIncome.gold);
    expect(lowIncome.food).toBe(highIncome.food);
    expect(settledLow.factions[settledLow.playerFaction].gold - initialGoldLow).toBe(Math.round(expectedLowIncome));
    expect(settledHigh.factions[settledHigh.playerFaction].gold - initialGoldHigh).toBe(Math.round(expectedHighIncome));
    expect(settledLow.cities[cityId].order - initialOrderLow).toBeLessThan(settledHigh.cities[cityId].order - initialOrderHigh);
    expect(settledLow.generals[governorId].loyalty).toBe(36);
    expect(settledHigh.generals[governorId].loyalty).toBe(100);
  });

  it('applies commander loyalty to battle power and the sagacious trait to skill cooldown', () => {
    const battleAtLoyalty = (loyalty: number) => {
      const state = start('three-kingdoms-214', 'sun-wu');
      const source = state.cities.jianye;
      source.troops = 20200;
      const targetId = CITIES.find((city) => city.id === source.id)!.neighbors.find((id) => state.cities[id].owner !== state.playerFaction)!;
      state.cities[targetId].troops = 9000;
      state.cities[targetId].fort = 0;
      state.generals['sun-wu-08'].loyalty = loyalty;
      const begun = executeCommand(state, {
        type: 'START_ATTACK', fromId: source.id, toId: targetId, amount: 15000, commanderId: 'sun-wu-08',
      });
      expect(begun.error).toBeUndefined();
      begun.state.battle!.attacker.morale = 82;
      begun.state.battle!.paused = false;
      return executeCommand(begun.state, { type: 'BATTLE_TICK' }).state.battle!.defender.troops;
    };
    expect(battleAtLoyalty(100)).toBeLessThan(battleAtLoyalty(35));

    const state = start('three-kingdoms-214', 'cao-wei');
    const source = getOwnedCities(state).find((city) => CITIES.find((definition) => definition.id === city.id)!
      .neighbors.some((id) => state.cities[id].owner !== state.playerFaction))!;
    state.cities[source.id].troops = 1000;
    const targetId = CITIES.find((city) => city.id === source.id)!.neighbors.find((id) => state.cities[id].owner !== state.playerFaction)!;
    const begun = executeCommand(state, {
      type: 'START_ATTACK', fromId: source.id, toId: targetId, amount: 300, commanderId: 'cao-wei-08',
    });
    expect(begun.error).toBeUndefined();
    const skill = executeCommand(begun.state, { type: 'BATTLE_SKILL' });
    expect(skill.state.battle?.attacker.skillCooldown).toBe(32);
  });

  it('keeps battle casualty results within the troops committed to the campaign', () => {
    const state = start('three-kingdoms-214', 'sun-wu');
    const source = getOwnedCities(state).find((city) => city.id === 'jianye')!;
    const targetId = CITIES.find((definition) => definition.id === source.id)!.neighbors.find((id) => state.cities[id].owner !== state.playerFaction)!;
    const begun = executeCommand(state, { type: 'START_ATTACK', fromId: source.id, toId: targetId, amount: 300, commanderId: commander(state) }).state;
    const target = begun.cities[targetId];
    begun.battle!.attacker.troops = 110;
    begun.battle!.defender.troops = 1;
    begun.battle!.defender.morale = 14;
    begun.battle!.paused = false;
    const result = executeCommand(begun, { type: 'BATTLE_TICK' });
    expect(result.state.cities[targetId].owner).toBe(state.playerFaction);
    expect(result.state.cities[targetId].troops).toBeLessThan(120);
    expect(result.state.cities[targetId].troops).toBeLessThanOrEqual(110);
    expect(target.owner).not.toBe(state.playerFaction);
  });

  it('wins by controlling scenario objectives or by unifying every city', () => {
    const state = start('yiling-221', 'cao-wei');
    const progress = getScenarioObjectiveProgress(state);
    expect(progress.requiredCityIds).toEqual(['yongan', 'jiangling', 'xiangyang']);
    expect(progress.controlledCityIds).toEqual(['xiangyang']);
    expect(progress.complete).toBe(false);

    for (const faction of Object.values(state.factions)) {
      if (faction.id !== state.playerFaction) faction.active = false;
    }
    for (const cityId of progress.requiredCityIds) state.cities[cityId].owner = state.playerFaction;
    const objectiveVictory = executeCommand(state, { type: 'END_TURN' });
    expect(objectiveVictory.error).toBeUndefined();
    expect(objectiveVictory.state.outcome).toBe('victory');
    expect(objectiveVictory.state.phase).toBe('ended');
    expect(getOwnedCities(objectiveVictory.state).length).toBeLessThan(CITIES.length);
    expect(objectiveVictory.state.log[0].text).toContain('目标达成');

    const unified = start('three-kingdoms-214', 'cao-wei');
    for (const city of Object.values(unified.cities)) city.owner = unified.playerFaction;
    const unificationVictory = executeCommand(unified, { type: 'END_TURN' });
    expect(unificationVictory.state.outcome).toBe('victory');
    expect(unificationVictory.state.log[0].text).toContain('天下归一');
  });

  it('ends on objective victory as soon as a battle captures the final required city', () => {
    const state = start('yiling-221', 'cao-wei');
    const source = state.cities.jiangling;
    source.owner = state.playerFaction;
    source.troops = 5000;
    state.cities.yongan.troops = 100;

    const begun = executeCommand(state, {
      type: 'START_ATTACK', fromId: source.id, toId: 'yongan', amount: 300, commanderId: commander(state),
    });
    expect(begun.error).toBeUndefined();
    begun.state.pendingEvent = {
      id: 'test-event', title: '夷陵决战', description: '选择应对方略。', year: begun.state.year,
      choices: [
        { id: 'relief', label: '赈济屯粮', description: '改善民心。' },
        { id: 'mobilize', label: '整军备战', description: '补充驻军。' },
        { id: 'diplomacy', label: '修好诸侯', description: '改善关系。' },
      ],
    };
    begun.state.battle!.attacker.troops = 300;
    begun.state.battle!.defender.troops = 1;
    begun.state.battle!.defender.morale = 14;
    begun.state.battle!.paused = false;

    const capture = executeCommand(begun.state, { type: 'BATTLE_TICK' });
    expect(capture.state.cities.yongan.owner).toBe(state.playerFaction);
    expect(capture.state.outcome).toBe('victory');
    expect(capture.state.phase).toBe('ended');
    expect(capture.state.log.some((entry) => entry.text.includes('目标达成'))).toBe(true);
    expect(capture.state.pendingEvent).toBeNull();
    expect(capture.state.log.some((entry) => entry.text.includes('抉择逾期未议'))).toBe(true);
  });

  it('round-trips versioned JSON saves and rejects corrupted or incompatible data', () => {
    const state = start();
    const json = exportSave(state);
    const restored = parseImportedSave(json);
    expect(restored).toEqual(state);
    expect(validateSave({ ...(state as object), schemaVersion: 99 })).toBe(false);
    expect(() => parseImportedSave('{broken')).toThrow();
    expect(() => parseImportedSave(JSON.stringify({ version: 99, state }))).toThrow(/版本/);
  });

  it('supports patrolling cities to restore public order and morale without copying generals', () => {
    const state = start('three-kingdoms-214', 'cao-wei');
    const cityId = state.selectedCityId;
    state.cities[cityId].order = 50;
    state.cities[cityId].morale = 60;
    const goldBefore = state.factions[state.playerFaction].gold;
    const res = executeCommand(state, { type: 'PATROL_CITY', cityId });
    expect(res.error).toBeUndefined();
    expect(res.state.generals).toBe(state.generals);
    expect(res.state.factions[state.playerFaction].gold).toBe(goldBefore - 100);
    expect(res.state.factions[state.playerFaction].actionPoints).toBe(ACTIONS_PER_TURN - 1);
    expect(res.state.cities[cityId].order).toBeGreaterThan(50);
    expect(res.state.cities[cityId].morale).toBeGreaterThan(60);

    res.state.cities[cityId].order = 100;
    res.state.cities[cityId].morale = 100;
    const full = executeCommand(res.state, { type: 'PATROL_CITY', cityId });
    expect(full.error).toContain('满值');
  });

  it('executes rumor, fire, and raid stratagems and respects treaties and failures', () => {
    const base = start('three-kingdoms-214', 'cao-wei');
    const source = base.cities.xuchang;
    source.owner = 'cao-wei';
    const targetId = 'wan';
    base.cities[targetId].owner = 'shu-han';
    base.cities[targetId].troops = 3000;
    base.cities[targetId].order = 80;
    base.cities[targetId].morale = 80;
    base.cities[targetId].fort = 1;
    base.cities[targetId].governorId = base.factions['shu-han'].roster[0];
    base.generals[base.cities[targetId].governorId!].governorCityId = targetId;
    base.factions['cao-wei'].gold = 2000;
    base.factions['shu-han'].food = 1000;
    base.factions['cao-wei'].technology.administration = 3;
    const cmdId = commander(base);

    expect(estimateStratagemSuccess(base, source.id, targetId, 'rumor', cmdId)).toBeGreaterThanOrEqual(15);

    const rumorSeed = structuredClone(base);
    rumorSeed.rngSeed = 1;
    // Guarantee success by giving high strategy difference and checking both success & treaty block
    const rumor = executeCommand(rumorSeed, { type: 'STRATAGEM', fromId: source.id, targetId, kind: 'rumor', commanderId: cmdId });
    expect(rumor.error).toBeUndefined();
    expect(rumor.state.factions['cao-wei'].actionPoints).toBe(ACTIONS_PER_TURN - 1);

    const fireState = structuredClone(base);
    fireState.factions['cao-wei'].actionPoints = 2;
    // Find a seed that hits
    let hitFire = executeCommand(fireState, { type: 'STRATAGEM', fromId: source.id, targetId, kind: 'fire', commanderId: cmdId });
    for (let s = 1; s < 50 && hitFire.state.cities[targetId].troops === 3000; s += 1) {
      fireState.rngSeed = s;
      hitFire = executeCommand(fireState, { type: 'STRATAGEM', fromId: source.id, targetId, kind: 'fire', commanderId: cmdId });
    }
    expect(hitFire.state.cities[targetId].troops).toBeLessThan(3000);
    expect(hitFire.state.cities[targetId].troops).toBeGreaterThanOrEqual(50);
    expect(hitFire.state.cities[targetId].siege).toBe(1);

    const raidState = structuredClone(base);
    let hitRaid = executeCommand(raidState, { type: 'STRATAGEM', fromId: source.id, targetId, kind: 'raid', commanderId: cmdId });
    for (let s = 1; s < 50 && hitRaid.state.cities[targetId].morale === 80; s += 1) {
      raidState.rngSeed = s;
      hitRaid = executeCommand(raidState, { type: 'STRATAGEM', fromId: source.id, targetId, kind: 'raid', commanderId: cmdId });
    }
    expect(hitRaid.state.cities[targetId].morale).toBe(68);
    expect(hitRaid.state.factions['shu-han'].food).toBeLessThan(1000);

    const protectedState = structuredClone(base);
    protectedState.factions['cao-wei'].treaties['shu-han'] = ['ceasefire'];
    protectedState.factions['shu-han'].treaties['cao-wei'] = ['ceasefire'];
    expect(executeCommand(protectedState, { type: 'STRATAGEM', fromId: source.id, targetId, kind: 'rumor', commanderId: cmdId }).error).toContain('保护');
  });

  it('rewards officers and persuades prisoners with realistic success estimates', () => {
    const state = start('three-kingdoms-214', 'cao-wei');
    const officerId = state.factions['cao-wei'].roster[0];
    state.generals[officerId].loyalty = 70;
    state.generals[officerId].injury = 20;
    state.factions['cao-wei'].gold = 1000;

    const rewarded = executeCommand(state, { type: 'REWARD_GENERAL', generalId: officerId });
    expect(rewarded.error).toBeUndefined();
    expect(rewarded.state.generals[officerId].loyalty).toBe(82);
    expect(rewarded.state.generals[officerId].injury).toBe(8);
    expect(rewarded.state.factions['cao-wei'].actionPoints).toBe(ACTIONS_PER_TURN);

    const prisonerId = state.factions['shu-han'].roster[0];
    const prisonerState = structuredClone(state);
    prisonerState.generals[prisonerId].capturedBy = 'cao-wei';
    prisonerState.generals[prisonerId].loyalty = 60;
    const chanceBefore = estimatePersuadeSuccess(prisonerState, prisonerId);
    expect(chanceBefore).toBeGreaterThanOrEqual(15);

    let persuaded = executeCommand(prisonerState, { type: 'PERSUADE_PRISONER', generalId: prisonerId });
    for (let s = 1; s < 50 && persuaded.state.generals[prisonerId].capturedBy !== null; s += 1) {
      prisonerState.rngSeed = s;
      persuaded = executeCommand(prisonerState, { type: 'PERSUADE_PRISONER', generalId: prisonerId });
    }
    expect(persuaded.error).toBeUndefined();
    expect(persuaded.state.generals[prisonerId].capturedBy).toBeNull();
    expect(persuaded.state.generals[prisonerId].faction).toBe('cao-wei');
    expect(persuaded.state.factions['cao-wei'].roster).toContain(prisonerId);
  });

  it('supports a once-per-battle commander duel and validates new cheat effects', () => {
    const state = start('three-kingdoms-214', 'sun-wu');
    state.cities.jianye.troops = 5000;
    const targetId = getCityDefinition('jianye')!.neighbors.find((id) => state.cities[id].owner && state.cities[id].owner !== 'sun-wu')!;
    state.cities[targetId].troops = 4000;
    const cmdId = commander(state);
    const battleStarted = executeCommand(state, {
      type: 'START_ATTACK', fromId: 'jianye', toId: targetId, amount: 3000, commanderId: cmdId,
    });
    expect(battleStarted.error).toBeUndefined();
    const afterDuel = executeCommand(battleStarted.state, { type: 'BATTLE_DUEL' });
    expect(afterDuel.error).toBeUndefined();
    expect(afterDuel.state.battle?.duelUsed).toBe(true);
    expect(afterDuel.state.battle?.logs[0]).toContain('阵前单挑');
    expect(executeCommand(afterDuel.state, { type: 'BATTLE_DUEL' }).error).toContain('已经单挑过了');

    // New cheat effects
    const cheatBase = start('three-kingdoms-214', 'cao-wei');
    cheatBase.generals[cheatBase.factions['cao-wei'].roster[0]].loyalty = 55;
    cheatBase.generals[cheatBase.factions['cao-wei'].roster[0]].injury = 30;
    const devAll = executeCommand(cheatBase, { type: 'CHEAT', effect: 'develop-all-cities' });
    expect(devAll.error).toBeUndefined();
    expect(getOwnedCities(devAll.state).every((city) => city.fort === 7 && city.order === 100)).toBe(true);
    const healed = executeCommand(devAll.state, { type: 'CHEAT', effect: 'heal-roster' });
    expect(healed.error).toBeUndefined();
    expect(healed.state.generals[cheatBase.factions['cao-wei'].roster[0]].loyalty).toBe(100);
    expect(healed.state.generals[cheatBase.factions['cao-wei'].roster[0]].injury).toBe(0);
    const maxedRel = executeCommand(healed.state, { type: 'CHEAT', effect: 'max-relations' });
    expect(maxedRel.error).toBeUndefined();
    expect(maxedRel.state.factions['cao-wei'].relations['sun-wu']).toBe(100);
    const captured = executeCommand(maxedRel.state, { type: 'CHEAT', effect: 'capture-city', cityId: 'jianye' });
    expect(captured.error).toBeUndefined();
    expect(captured.state.cities.jianye.owner).toBe('cao-wei');
  });

  it('trains city troops, trades seasonal grain without action points, and supports weaken-city/add-renown cheats', () => {
    const state = start('three-kingdoms-214', 'cao-wei');
    const cityId = state.selectedCityId;
    state.cities[cityId].morale = 55;
    state.factions['cao-wei'].gold = 1000;
    state.factions['cao-wei'].food = 2000;
    const trained = executeCommand(state, { type: 'TRAIN_TROOPS', cityId });
    expect(trained.error).toBeUndefined();
    expect(trained.state.generals).toBe(state.generals);
    expect(trained.state.factions['cao-wei'].gold).toBe(940);
    expect(trained.state.factions['cao-wei'].actionPoints).toBe(ACTIONS_PER_TURN - 1);
    expect(trained.state.cities[cityId].morale).toBeGreaterThan(55);

    trained.state.season = 2; // 秋季粮价最低 (0.85)
    expect(getSeasonalGrainPrice(2)).toBe(0.85);
    const quote = getTradeQuote(2, 'buy-food', 1000);
    const bought = executeCommand(trained.state, { type: 'TRADE_SUPPLIES', action: 'buy-food', amount: 1000 });
    expect(bought.error).toBeUndefined();
    expect(bought.state.factions['cao-wei'].actionPoints).toBe(ACTIONS_PER_TURN - 1);
    expect(bought.state.factions['cao-wei'].gold).toBe(940 - quote.goldCost);
    expect(bought.state.factions['cao-wei'].food).toBe(3000);

    const sellQuote = getTradeQuote(2, 'sell-food', 1000);
    const sold = executeCommand(bought.state, { type: 'TRADE_SUPPLIES', action: 'sell-food', amount: 1000 });
    expect(sold.error).toBeUndefined();
    expect(sold.state.factions['cao-wei'].gold).toBe(940 - quote.goldCost + sellQuote.goldGain);
    expect(sold.state.factions['cao-wei'].food).toBe(2000);

    expect(executeCommand(sold.state, { type: 'TRADE_SUPPLIES', action: 'buy-food', amount: 150 }).error).toContain('整百数');

    const weakened = executeCommand(sold.state, { type: 'CHEAT', effect: 'weaken-city', cityId: 'jianye' });
    expect(weakened.error).toBeUndefined();
    expect(weakened.state.cities.jianye.troops).toBeLessThanOrEqual(100);
    expect(weakened.state.cities.jianye.fort).toBe(0);
    expect(weakened.state.cities.jianye.siege).toBe(3);

    const renowned = executeCommand(weakened.state, { type: 'CHEAT', effect: 'add-renown', amount: 100 });
    expect(renowned.error).toBeUndefined();
    expect(renowned.state.factions['cao-wei'].renown).toBe(weakened.state.factions['cao-wei'].renown + 100);
  });

  it('applies SAN11 5-unit formation counters, outfitting costs, siege pressure bonus, duel stances and battlefield tactics', () => {
    expect(getFormationModifiers('spear', 'cavalry', 'plain', false).counterRelation).toBe('advantage');
    expect(getFormationModifiers('cavalry', 'halberd', 'plain', false).counterRelation).toBe('advantage');
    expect(getFormationModifiers('halberd', 'spear', 'mountain', true)).toMatchObject({
      counterRelation: 'advantage',
      damageTaken: 0.9,
    });
    expect(getFormationModifiers('spear', 'halberd', 'plain', false).counterRelation).toBe('disadvantage');

    const state = start('three-kingdoms-214', 'sun-wu');
    state.selectedCityId = 'lujiang';
    state.cities.lujiang.troops = 5000;
    state.cities.lujiang.buildings.barracks = 2;
    state.cities.shouchun.troops = 2000;
    state.cities.shouchun.fort = 3;
    state.factions['sun-wu'].gold = 500;
    expect(getDefenderFormation(state, 'shouchun', '')).toBe('crossbow');

    const cost = getFormationOutfittingCost(state, 'lujiang', 'siege');
    expect(cost).toBe(Math.round(110 * 0.8));

    const poor = structuredClone(state);
    poor.factions['sun-wu'].gold = cost - 1;
    expect(executeCommand(poor, {
      type: 'START_ATTACK', fromId: 'lujiang', toId: 'shouchun', amount: 3000,
      commanderId: commander(poor), formation: 'siege',
    }).error).toContain('金钱不足');

    const started = executeCommand(state, {
      type: 'START_ATTACK', fromId: 'lujiang', toId: 'shouchun', amount: 3000,
      commanderId: commander(state), formation: 'siege',
    });
    expect(started.error).toBeUndefined();
    expect(started.state.factions['sun-wu'].gold).toBe(500 - cost);
    expect(started.state.battle?.attacker.formation).toBe('siege');
    expect(started.state.battle?.defender.formation).toBe('crossbow');

    const tacticResult = executeCommand(started.state, { type: 'BATTLE_TACTIC' });
    expect(tacticResult.error).toBeUndefined();
    expect(tacticResult.state.battle?.tacticUsed).toBe(true);
    expect(tacticResult.state.battle?.defender.troops).toBeLessThan(2000);
    expect(tacticResult.state.battle?.logs[0]).toContain('水计决堤');
    expect(executeCommand(tacticResult.state, { type: 'BATTLE_TACTIC' }).error).toContain('已经施展');

    const duelResult = executeCommand(tacticResult.state, { type: 'BATTLE_DUEL', stance: 'power' });
    expect(duelResult.error).toBeUndefined();
    expect(duelResult.state.battle?.duelUsed).toBe(true);
    expect(duelResult.state.battle?.logs[0]).toContain('全力一击');

    const defeatedSiege = executeCommand(started.state, { type: 'BATTLE_AUTO_RESOLVE' });
    // Even if shouchun holds out under heavy garrison, siege weapon adds +2 siege pressure.
    const hardSiege = structuredClone(state);
    hardSiege.cities.shouchun.troops = 18000;
    hardSiege.cities.shouchun.fort = 4;
    const hardStarted = executeCommand(hardSiege, {
      type: 'START_ATTACK', fromId: 'lujiang', toId: 'shouchun', amount: 1500,
      commanderId: commander(hardSiege), formation: 'siege', mode: 'auto',
    });
    expect(hardStarted.error).toBeUndefined();
    expect(hardStarted.state.cities.shouchun.siege).toBe(2);
    expect(defeatedSiege.error).toBeUndefined();
  });

  it('supports SAN11 PUK facility absorption districts, secret trait research, trait granting and officer training', () => {
    const state = start('three-kingdoms-214', 'cao-wei');
    const cityId = 'xuchang';
    state.selectedCityId = cityId;
    state.factions['cao-wei'].gold = 10_000;
    state.factions['cao-wei'].food = 10_000;
    state.factions['cao-wei'].renown = 40;

    // Missing Lv.3 prerequisite fails cleanly
    expect(executeCommand(state, { type: 'ABSORB_CITY_FACILITY', cityId, specialty: 'mint' }).error).toContain('3 级');

    const baseIncome = getCityIncome(state, cityId);
    state.cities[cityId].buildings.market = 3;
    const marketLv3Income = getCityIncome(state, cityId);
    const mintResult = executeCommand(state, { type: 'ABSORB_CITY_FACILITY', cityId, specialty: 'mint' });
    expect(mintResult.error).toBeUndefined();
    expect(mintResult.state.cities[cityId].specialty).toBe('mint');
    expect(getCityIncome(mintResult.state, cityId).gold).toBeGreaterThan(marketLv3Income.gold * 1.3);
    expect(mintResult.state.generals).toBe(state.generals);

    // Armory makes recruitment 20% cheaper and formation outfitting free
    const armoryState = structuredClone(state);
    armoryState.cities[cityId].buildings.barracks = 3;
    const normalCost = getRecruitTroopCost(armoryState, cityId, 500);
    const armoryBuilt = executeCommand(armoryState, { type: 'ABSORB_CITY_FACILITY', cityId, specialty: 'armory' });
    expect(armoryBuilt.error).toBeUndefined();
    expect(getRecruitTroopCost(armoryBuilt.state, cityId, 500).gold).toBeLessThan(normalCost.gold);
    expect(getFormationOutfittingCost(armoryBuilt.state, cityId, 'cavalry')).toBe(0);

    // Granary protects against raid food loss, Citadel lowers stratagem chance, Academy Hall grants winter renown
    const granaryState = structuredClone(state);
    granaryState.cities.xuchang.specialty = 'granary';
    granaryState.cities.wan.owner = 'shu-han';
    granaryState.factions['cao-wei'].treaties['shu-han'] = [];
    granaryState.factions['shu-han'].treaties['cao-wei'] = [];
    granaryState.playerFaction = 'shu-han';
    const raidCmd = getAvailableCommanders(granaryState)[0].id;
    const citadelState = structuredClone(granaryState);
    citadelState.cities.xuchang.specialty = 'citadel';
    expect(estimateStratagemSuccess(citadelState, 'wan', 'xuchang', 'raid', raidCmd))
      .toBeLessThanOrEqual(estimateStratagemSuccess(granaryState, 'wan', 'xuchang', 'raid', raidCmd));

    // Academy hall winter -> spring renown gain
    const academyState = structuredClone(state);
    academyState.cities[cityId].specialty = 'academy_hall';
    academyState.season = 3;
    const beforeRenown = academyState.factions['cao-wei'].renown;
    const nextSpring = executeCommand(academyState, { type: 'END_TURN' });
    expect(nextSpring.error).toBeUndefined();
    expect(nextSpring.state.factions['cao-wei'].renown).toBeGreaterThanOrEqual(beforeRenown + 15);

    // Secret trait research, granting (0 AP), and officer stat training
    const traitRes = executeCommand(state, { type: 'RESEARCH_PUK_TRAIT', trait: '飞将' });
    expect(traitRes.error).toBeUndefined();
    expect(traitRes.state.factions['cao-wei'].unlockedTraits).toEqual(['飞将']);

    const officerId = traitRes.state.factions['cao-wei'].roster[0];
    const officerDef = getGeneral(officerId)!;
    const apBeforeGrant = traitRes.state.factions['cao-wei'].actionPoints;
    const granted = executeCommand(traitRes.state, { type: 'GRANT_GENERAL_TRAIT', generalId: officerId, trait: '飞将' });
    expect(granted.error).toBeUndefined();
    expect(granted.state.factions['cao-wei'].actionPoints).toBe(apBeforeGrant);
    expect(getEffectiveGeneralTraits(granted.state, officerDef)).toContain('飞将');

    const beforeStats = getEffectiveGeneralStats(granted.state, officerDef);
    const trained = executeCommand(granted.state, { type: 'TRAIN_GENERAL', generalId: officerId, stat: 'warfare' });
    expect(trained.error).toBeUndefined();
    expect(getEffectiveGeneralStats(trained.state, officerDef).warfare).toBe(Math.min(100, beforeStats.warfare + 3));
    expect(baseIncome.gold).toBeGreaterThan(0);
  });

  it('supports diplomatic resource exchange, prisoner swaps/ransom, and 3-round envoy debates', () => {
    const state = start('three-kingdoms-214', 'sun-wu');
    state.factions['sun-wu'].gold = 2000;
    state.factions['sun-wu'].food = 3000;
    state.factions['cao-wei'].food = 4000;
    state.factions['cao-wei'].relations['sun-wu'] = 10;
    state.factions['sun-wu'].relations['cao-wei'] = 10;

    // Gift gold & food without AP
    const apStart = state.factions['sun-wu'].actionPoints;
    const gifted = executeCommand(state, { type: 'DIPLOMACY_EXCHANGE', target: 'cao-wei', action: 'gift-gold' });
    expect(gifted.error).toBeUndefined();
    expect(gifted.state.factions['sun-wu'].actionPoints).toBe(apStart);
    expect(gifted.state.factions['sun-wu'].gold).toBe(1700);
    expect(gifted.state.factions['cao-wei'].relations['sun-wu']).toBe(22);

    const foodGifted = executeCommand(gifted.state, { type: 'DIPLOMACY_EXCHANGE', target: 'cao-wei', action: 'gift-food' });
    expect(foodGifted.error).toBeUndefined();
    expect(foodGifted.state.factions['sun-wu'].food).toBe(2400);

    // Request food from allied/friendly major faction
    const friendState = structuredClone(foodGifted.state);
    friendState.factions['cao-wei'].relations['sun-wu'] = 50;
    const requested = executeCommand(friendState, { type: 'DIPLOMACY_EXCHANGE', target: 'cao-wei', action: 'request-food' });
    expect(requested.error).toBeUndefined();
    expect(requested.state.factions['sun-wu'].food).toBe(friendState.factions['sun-wu'].food + 900);

    // Prisoner swap (0 gold) and gold ransom
    const prisonerState = structuredClone(state);
    const ourOfficer = prisonerState.factions['sun-wu'].roster[1];
    const theirOfficer = prisonerState.factions['cao-wei'].roster[1];
    prisonerState.generals[ourOfficer].capturedBy = 'cao-wei';
    prisonerState.generals[theirOfficer].capturedBy = 'sun-wu';
    const swapped = executeCommand(prisonerState, {
      type: 'DIPLOMACY_EXCHANGE', target: 'cao-wei', action: 'ransom-prisoner',
      prisonerId: ourOfficer, swapPrisonerId: theirOfficer,
    });
    expect(swapped.error).toBeUndefined();
    expect(swapped.state.factions['sun-wu'].gold).toBe(2000);
    expect(swapped.state.generals[ourOfficer].capturedBy).toBeNull();
    expect(swapped.state.generals[theirOfficer].capturedBy).toBeNull();

    const ransomOnly = structuredClone(prisonerState);
    ransomOnly.generals[theirOfficer].capturedBy = null;
    const ransomed = executeCommand(ransomOnly, {
      type: 'DIPLOMACY_EXCHANGE', target: 'cao-wei', action: 'ransom-prisoner', prisonerId: ourOfficer,
    });
    expect(ransomed.error).toBeUndefined();
    expect(ransomed.state.factions['sun-wu'].gold).toBe(2000 - 320);
    expect(ransomed.state.generals[ourOfficer].capturedBy).toBeNull();

    // 3-round envoy debate with superior envoy
    const debateState = structuredClone(state);
    const envoyId = debateState.factions['sun-wu'].roster[0];
    debateState.generals[envoyId].statBonuses = { strategy: 25, charisma: 25 };
    debateState.factions['cao-wei'].relations['sun-wu'] = -50;
    const debated = executeCommand(debateState, {
      type: 'DIPLOMACY_DEBATE', target: 'cao-wei', envoyId, goal: 'ceasefire',
      cards: ['logic', 'passion', 'interest'],
    });
    expect(debated.error).toBeUndefined();
    expect(debated.state.factions['sun-wu'].gold).toBe(1900);
    expect(debated.state.factions['sun-wu'].treaties['cao-wei']).toContain('ceasefire');
  });

  it('applies v1.0.0 PUK general forge, unlock-all-puk, pacify-all, instant-victory and battle cheats while preserving valid saves', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 1001);
    const minStat = (g: (typeof GENERALS)[number]) => Math.min(g.stats.warfare, g.stats.strategy, g.stats.governance, g.stats.charisma);
    const lowStatDef = GENERALS.reduce((lowest, item) => (minStat(item) < minStat(lowest) ? item : lowest));
    state.generals[lowStatDef.id].faction = 'cao-wei';
    state.generals[lowStatDef.id].capturedBy = null;
    state.generals[lowStatDef.id].alive = true;
    if (!state.factions['cao-wei'].roster.includes(lowStatDef.id)) state.factions['cao-wei'].roster.push(lowStatDef.id);
    state.generals[lowStatDef.id].loyalty = 40;
    state.generals[lowStatDef.id].injury = 25;

    const buffed = executeCommand(state, { type: 'CHEAT', effect: 'buff-general', generalId: lowStatDef.id });
    expect(buffed.error).toBeUndefined();
    const buffedGeneral = buffed.state.generals[lowStatDef.id];
    expect(buffedGeneral.loyalty).toBe(100);
    expect(buffedGeneral.injury).toBe(0);
    expect(buffedGeneral.customTrait).toBeTruthy();
    expect(Object.values(buffedGeneral.statBonuses ?? {}).every((bonus) => bonus! >= 1 && bonus! <= 75)).toBe(true);
    expect(() => parseImportedSave(exportSave(buffed.state))).not.toThrow();

    const puked = executeCommand(buffed.state, { type: 'CHEAT', effect: 'unlock-all-puk' });
    expect(puked.error).toBeUndefined();
    expect(puked.state.factions['cao-wei'].unlockedTraits).toHaveLength(6);
    expect(getOwnedCities(puked.state, 'cao-wei').every((city) => Boolean(city.specialty))).toBe(true);
    expect(() => parseImportedSave(exportSave(puked.state))).not.toThrow();

    const pacified = executeCommand(puked.state, { type: 'CHEAT', effect: 'pacify-all' });
    expect(pacified.error).toBeUndefined();
    for (const [otherId, other] of Object.entries(pacified.state.factions)) {
      const otherFactionId = otherId as FactionId;
      if (otherFactionId === 'cao-wei' || !other.active) continue;
      expect(pacified.state.factions['cao-wei'].relations[otherFactionId]).toBe(100);
      expect(pacified.state.factions['cao-wei'].treaties[otherFactionId]).toContain('alliance');
      expect(other.treaties['cao-wei']).toContain('ceasefire');
    }
    expect(() => parseImportedSave(exportSave(pacified.state))).not.toThrow();

    // Battle cheats: morale-max, reinforce, instant-win
    const combatBase = createGameState('three-kingdoms-214', 'cao-wei', 1002);
    combatBase.cities.xuchang.owner = 'cao-wei';
    combatBase.cities.xuchang.troops = 5000;
    combatBase.cities.wan.owner = 'shu-han';
    combatBase.cities.wan.troops = 1800;
    const combatStart = executeCommand(combatBase, {
      type: 'START_ATTACK', fromId: 'xuchang', toId: 'wan', amount: 1800, commanderId: combatBase.factions['cao-wei'].roster[0],
    });
    expect(combatStart.error).toBeUndefined();
    const moraleMax = executeCommand(combatStart.state, { type: 'BATTLE_CHEAT', effect: 'morale-max' });
    expect(moraleMax.error).toBeUndefined();
    expect(moraleMax.state.battle!.attacker.morale).toBe(100);
    expect(moraleMax.state.battle!.attacker.skillCooldown).toBe(0);

    const reinforced = executeCommand(moraleMax.state, { type: 'BATTLE_CHEAT', effect: 'reinforce' });
    expect(reinforced.error).toBeUndefined();
    expect(reinforced.state.battle!.attacker.troops).toBe(combatStart.state.battle!.attacker.troops + 5000);

    const won = executeCommand(reinforced.state, { type: 'BATTLE_CHEAT', effect: 'instant-win' });
    expect(won.error).toBeUndefined();
    expect(won.state.phase).toBe('planning');
    expect(won.state.battle).toBeNull();
    expect(won.state.cities.wan.owner).toBe('cao-wei');

    const victorious = executeCommand(won.state, { type: 'CHEAT', effect: 'instant-victory' });
    expect(victorious.error).toBeUndefined();
    expect(victorious.state.cheatUsed).toBe(true);
    expect(victorious.state.phase).toBe('ended');
    expect(victorious.state.outcome).toBe('victory');
    expect(() => parseImportedSave(exportSave(victorious.state))).not.toThrow();
  });

  it('supports v1.1.0 legendary treasures, sworn brotherhood synergy, and imperial rank promotions', () => {
    const state = createGameState('three-kingdoms-214', 'shu-han', 1101);
    const firstId = state.factions['shu-han'].roster[0];
    const secondId = state.factions['shu-han'].roster[1];
    state.factions['shu-han'].gold = 4000;
    state.factions['shu-han'].renown = 700;
    // Grant wei / wu cities so shu-han holds >= 10 cities for 'duke' (maxActions = 3)
    const ownedTargets = ['luoyang', 'xuchang'];
    for (const cid of ownedTargets) state.cities[cid].owner = 'shu-han';

    const promoted = executeCommand(state, { type: 'PROMOTE_RANK' });
    expect(promoted.error).toBeUndefined();
    expect(promoted.state.factions['shu-han'].imperialRank).toBe('duke');
    expect(promoted.state.factions['shu-han'].actionPoints).toBe(3);

    const sworn = executeCommand(promoted.state, {
      type: 'SWORN_BROTHERHOOD', generalId: firstId, partnerId: secondId,
    });
    expect(sworn.error).toBeUndefined();
    expect(sworn.state.generals[firstId].swornId).toBe(secondId);
    expect(sworn.state.generals[secondId].swornId).toBe(firstId);
    expect(sworn.state.generals[firstId].loyalty).toBe(100);

    // Search treasure until found (deterministic seed) or use grant-all-treasures + bestow
    const withTreasures = executeCommand(sworn.state, { type: 'CHEAT', effect: 'grant-all-treasures' });
    expect(withTreasures.error).toBeUndefined();
    expect(withTreasures.state.cheatUsed).toBe(true);
    expect(withTreasures.state.factions['shu-han'].treasury).toHaveLength(12);
    expect(withTreasures.state.factions['shu-han'].imperialRank).toBe('emperor');

    const bestowed = executeCommand(withTreasures.state, {
      type: 'BESTOW_TREASURE', generalId: firstId, treasureId: 'yuxi',
    });
    expect(bestowed.error).toBeUndefined();
    expect(bestowed.state.generals[firstId].treasureId).toBe('yuxi');
    expect(bestowed.state.factions['shu-han'].treasury).not.toContain('yuxi');

    const unequipped = executeCommand(bestowed.state, {
      type: 'BESTOW_TREASURE', generalId: firstId, treasureId: null,
    });
    expect(unequipped.error).toBeUndefined();
    expect(unequipped.state.generals[firstId].treasureId).toBeUndefined();
    expect(unequipped.state.factions['shu-han'].treasury).toContain('yuxi');
    expect(() => parseImportedSave(exportSave(unequipped.state))).not.toThrow();

    // Test clean SEARCH_TREASURE without cheatUsed
    const cleanSearchState = createGameState('three-kingdoms-214', 'shu-han', 1102);
    cleanSearchState.factions['shu-han'].gold = 1500;
    const searched = executeCommand(cleanSearchState, {
      type: 'SEARCH_TREASURE', cityId: cleanSearchState.selectedCityId, searcherId: cleanSearchState.factions['shu-han'].roster[0],
    });
    expect(searched.error).toBeUndefined();
    expect(searched.state.cheatUsed).toBeUndefined();
  });

  it('supports v1.3.0 eternal cross-era hero gathering, toggle-eternal cheat, and challengeGoal deadline', () => {
    const standard = createGameState('yellow-turban-184', 'han', 1312);
    const eternal = createGameState('yellow-turban-184', 'han', 1312, 'standard', { eternalRoster: true });
    expect(eternal.eternalRoster).toBe(true);
    expect(getAvailableGeneralCandidates(eternal).length).toBeGreaterThan(getAvailableGeneralCandidates(standard).length);

    eternal.challengeGoal = { title: '一年破局', maxTurns: 1, startTurn: 1 };
    const afterDeadline = executeCommand(eternal, { type: 'END_TURN' });
    expect(afterDeadline.error).toBeUndefined();
    expect(afterDeadline.state.phase).toBe('ended');
    expect(afterDeadline.state.outcome).toBe('defeat');

    const toggledOn = executeCommand(standard, { type: 'CHEAT', effect: 'toggle-eternal' });
    expect(toggledOn.error).toBeUndefined();
    expect(toggledOn.state.eternalRoster).toBe(true);
    expect(() => parseImportedSave(exportSave(toggledOn.state))).not.toThrow();

    const toggledOff = executeCommand(toggledOn.state, { type: 'CHEAT', effect: 'toggle-eternal' });
    expect(toggledOff.error).toBeUndefined();
    expect(toggledOff.state.eternalRoster).toBeUndefined();
  });

  it('supports v2.0.0 vice-commanders, coalition crusades, sworn/demoralize cheats, and save roundtrip', () => {
    // 1. Coalition crusade (DIPLOMACY_COALITION)
    const coalitionBase = createGameState('three-kingdoms-214', 'cao-wei', 2001);
    coalitionBase.factions['cao-wei'].renown = 240;
    coalitionBase.factions['cao-wei'].gold = 600;
    coalitionBase.cities.hanzhong.owner = 'shu-han';
    coalitionBase.factions['cao-wei'].treaties['shu-han'] = [];
    coalitionBase.factions['shu-han'].treaties['cao-wei'] = [];
    coalitionBase.factions['sun-wu'].treaties['shu-han'] = ['ceasefire'];
    coalitionBase.factions['shu-han'].treaties['sun-wu'] = ['ceasefire'];
    const sunRelationBefore = coalitionBase.factions['sun-wu'].relations['shu-han'] ?? 0;
    const hanzhongMoraleBefore = coalitionBase.cities.hanzhong.morale;

    const afterCoalition = executeCommand(coalitionBase, { type: 'DIPLOMACY_COALITION', target: 'shu-han' });
    expect(afterCoalition.error).toBeUndefined();
    expect(afterCoalition.state.factions['cao-wei'].gold).toBe(240);
    expect(afterCoalition.state.factions['cao-wei'].actionPoints).toBe(coalitionBase.factions['cao-wei'].actionPoints - 1);
    expect(afterCoalition.state.factions['sun-wu'].relations['shu-han']).toBe(Math.max(-100, sunRelationBefore - 28));
    expect(afterCoalition.state.factions['sun-wu'].treaties['shu-han']).not.toContain('ceasefire');
    expect(afterCoalition.state.cities.hanzhong.morale).toBe(Math.max(15, hanzhongMoraleBefore - 10));
    expect(afterCoalition.state.cities.hanzhong.siege).toBeGreaterThanOrEqual(1);

    // 2. swear-top-generals cheat + sworn vice-commander battle + demoralize-enemy battle cheat
    const base = createGameState('three-kingdoms-214', 'sun-wu', 2002);
    base.cities.lujiang.troops = 5000;
    for (const id of base.factions['sun-wu'].roster) delete base.generals[id].swornId;
    const swornCheat = executeCommand(base, { type: 'CHEAT', effect: 'swear-top-generals' });
    expect(swornCheat.error).toBeUndefined();
    expect(swornCheat.state.cheatUsed).toBe(true);
    const [commanderId, lieutenantId] = swornCheat.state.factions['sun-wu'].roster;
    expect(swornCheat.state.generals[commanderId].swornId).toBe(lieutenantId);
    expect(swornCheat.state.generals[lieutenantId].swornId).toBe(commanderId);
    expect(swornCheat.state.generals[lieutenantId].loyalty).toBe(100);

    const attack = executeCommand(swornCheat.state, {
      type: 'START_ATTACK',
      fromId: 'lujiang',
      toId: 'shouchun',
      amount: 2000,
      commanderId,
      lieutenantId,
      mode: 'manual',
    });
    expect(attack.error).toBeUndefined();
    expect(attack.state.battle?.attacker.commanderId).toBe(commanderId);
    expect(attack.state.battle?.attacker.lieutenantId).toBe(lieutenantId);
    expect(attack.state.generals[commanderId].usedThisBattle).toBe(true);
    expect(attack.state.generals[lieutenantId].usedThisBattle).toBe(true);
    expect(parseImportedSave(exportSave(attack.state))).toEqual(attack.state);

    const demoralized = executeCommand(attack.state, { type: 'BATTLE_CHEAT', effect: 'demoralize-enemy' });
    expect(demoralized.error).toBeUndefined();
    expect(demoralized.state.battle?.defender.morale).toBe(15);
    expect(demoralized.state.battle?.defender.skillCooldown).toBe(38);
  });

  it('supports v2.3.0 sovereign decrees, cooldown enforcement, free-decree cheat, and save roundtrip', () => {
    const base = createGameState('three-kingdoms-214', 'shu-han', 2302);
    base.factions['shu-han'].gold = 1000;
    const prosBefore = base.cities.chengdu.prosperity;

    const issued = executeCommand(base, { type: 'ISSUE_DECREE', decree: 'tuntian' });
    expect(issued.error).toBeUndefined();
    expect(issued.state.factions['shu-han'].gold).toBe(740);
    expect(issued.state.factions['shu-han'].actionPoints).toBe(base.factions['shu-han'].actionPoints);
    expect(issued.state.lastDecreeTurn).toBe(1);
    expect(issued.state.cities.chengdu.prosperity).toBe(Math.min(100, prosBefore + 3));
    expect(issued.state.campaignEffects?.some((e) => e.sourceEventId === 'decree-tuntian')).toBe(true);
    expect(parseImportedSave(exportSave(issued.state))).toEqual(issued.state);

    const blockedCooldown = executeCommand(issued.state, { type: 'ISSUE_DECREE', decree: 'jianbi' });
    expect(blockedCooldown.error).toContain('方可再颁新诏');

    const cheated = executeCommand(issued.state, { type: 'CHEAT', effect: 'free-decree' });
    expect(cheated.error).toBeUndefined();
    expect(cheated.state.cheatUsed).toBe(true);
    expect(cheated.state.campaignEffects?.some((e) => e.sourceEventId === 'decree-jianbi')).toBe(true);
    expect(cheated.state.campaignEffects?.some((e) => e.sourceEventId === 'decree-anmin')).toBe(true);
    expect(parseImportedSave(exportSave(cheated.state))).toEqual(cheated.state);
  });
});
