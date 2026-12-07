import { describe, expect, it, vi } from 'vitest';
import { CITIES, CITY_BY_ID, GENERAL_BY_ID } from '../data/content';
import { buildAutomationPlan, buildAutomationPlanAsync, DEFAULT_AUTOMATION_OPTIONS, executeAutomationCommands } from './automation';
import * as engine from './engine';
import { validateSave } from './storage';
import type { GameCommand, GameState } from './types';

const {
  createGameState, executeCommand, getAvailableCommanders, getDiplomacyAcceptanceChance, getScenarioObjectiveProgress,
  getCityIncome, getOwnedCities, getRecruitTroopCost, simulateCommands,
} = engine;

describe('campaign automation planner', () => {
  function prepareReinforcements() {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 941);
    for (const city of Object.values(state.cities)) {
      city.owner = state.playerFaction;
      city.troops = 100;
      city.morale = 100;
      city.fort = 0;
    }
    state.cities.hanzhong.owner = 'zhang-lu';
    state.cities.changan.troops = 20000;
    state.factions[state.playerFaction].treaties['zhang-lu'] = [];
    state.factions['zhang-lu'].treaties[state.playerFaction] = [];
    return state;
  }
  function prepareDiplomacyState() {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 941);
    for (const faction of Object.values(state.factions)) {
      faction.active = faction.id === 'cao-wei' || faction.id === 'sun-wu';
    }
    state.factions['cao-wei'].actionPoints = 2;
    state.factions['cao-wei'].gold = 2000;
    state.factions['cao-wei'].treaties['sun-wu'] = [];
    state.factions['sun-wu'].treaties['cao-wei'] = [];
    return state;
  }
  const reinforcementOptions = {
    ...DEFAULT_AUTOMATION_OPTIONS,
    preset: 'unification' as const,
    turns: 1 as const,
    governors: false, research: false, recruitGenerals: false, construction: false,
    recruitTroops: false, diplomacy: false, expansion: true, reinforceFronts: true,
  };
  function prepareConstructionBudget() {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 738);
    for (const city of Object.values(state.cities)) city.owner = null;
    const city = state.cities.tianshui;
    city.owner = state.playerFaction;
    city.troops = 60000;
    city.governorId = null;
    city.order = 72;
    city.prosperity = 58;
    city.development = 0;
    city.buildings = { farm: 3, market: 3, barracks: 0, wall: 3, academy: 3 };
    state.selectedCityId = city.id;
    const faction = state.factions[state.playerFaction];
    faction.gold = 5000;
    faction.actionPoints = 1;
    faction.technology.logistics = 0;
    faction.food = 1440 - Math.round(getCityIncome(state, city.id).food) + 10;
    return state;
  }
  const constructionOptions = {
    ...DEFAULT_AUTOMATION_OPTIONS,
    preset: 'stewardship' as const, turns: 1 as const, foodReserve: 900 as const,
    governors: false, research: false, recruitGenerals: false, construction: true,
    recruitTroops: false, reinforceFronts: false, diplomacy: false, expansion: false,
  };
  const diplomacyOptions = {
    ...DEFAULT_AUTOMATION_OPTIONS,
    turns: 1 as const,
    governors: false,
    research: false,
    recruitGenerals: false,
    construction: false,
    recruitTroops: false,
    reinforceFronts: false,
    diplomacy: true,
    expansion: false,
  };

  it('previews only the seasons that fit in the imported campaign calendar', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 941);
    state.turn = Number.MAX_SAFE_INTEGER - 2;
    const original = structuredClone(state);
    expect(validateSave(state)).toBe(true);

    const plan = buildAutomationPlan(state, { ...constructionOptions, turns: 4, construction: false });

    expect(plan.completedTurns).toBe(1);
    expect(plan.commands).toEqual([{ type: 'END_TURN' }]);
    expect(plan.report.notes).toContainEqual(expect.stringContaining('回合数'));
    expect(validateSave(plan.finalState)).toBe(true);
    expect(simulateCommands(state, plan.commands)).toEqual({ state: plan.finalState });
    expect(state).toEqual(original);
  });

  it('plans turns on a private state draft with one initial clone', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 941);
    const originalState = structuredClone(state);
    const plan = (() => {
      const clone = vi.spyOn(globalThis, 'structuredClone');
      try {
        const preview = buildAutomationPlan(state, {
          ...DEFAULT_AUTOMATION_OPTIONS,
          turns: 1,
          governors: false,
          research: false,
          recruitGenerals: false,
          construction: false,
          recruitTroops: false,
          reinforceFronts: false,
          diplomacy: false,
          breakTreatiesForObjectives: false,
          expansion: false,
        });
        expect(clone).toHaveBeenCalledTimes(1);
        return preview;
      } finally {
        clone.mockRestore();
      }
    })();

    expect(state).toEqual(originalState);
    expect(plan.finalState).not.toBe(state);
    const replay = simulateCommands(state, plan.commands);
    expect(replay.error).toBeUndefined();
    expect(replay.state).toEqual(plan.finalState);
  });

  function prepareExpansionBattle(defenderTroops: number, injuredCommanders = false) {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 731);
    for (const faction of Object.values(state.factions)) faction.active = faction.id === state.playerFaction;
    for (const person of Object.values(state.generals)) person.governorCityId = null;
    for (const city of Object.values(state.cities)) {
      city.owner = null;
      city.troops = 100000;
      city.morale = 100;
      city.fort = 0;
      city.governorId = null;
    }
    for (const cityId of ['shouchun', 'xuzhou', 'runan', 'jianye']) {
      state.cities[cityId].owner = state.playerFaction;
      state.cities[cityId].troops = 0;
    }
    state.cities.shouchun.troops = 10000;
    Object.assign(state.cities.lujiang, { owner: 'sun-wu', troops: defenderTroops });
    state.factions[state.playerFaction].treaties['sun-wu'] = [];
    state.factions['sun-wu'].treaties[state.playerFaction] = [];
    state.factions['sun-wu'].technology.warfare = 3;
    state.campaignEffects = [{
      id: 'prepared-defense', sourceEventId: 'test', title: '守城工事', description: '守方战力提高。',
      factionId: 'sun-wu', remainingSeasons: 3, kind: 'defense-power', amount: 0.5, cityIds: ['lujiang'],
    }];
    if (injuredCommanders) for (const generalId of state.factions[state.playerFaction].roster) {
      state.generals[generalId].injury = 100;
      state.generals[generalId].loyalty = 0;
    }
    return state;
  }

  function prepareObjectiveTreatyRoute() {
    const state = createGameState('yiling-221', 'cao-wei', 731);
    for (const faction of Object.values(state.factions)) {
      faction.active = faction.id === 'cao-wei' || faction.id === 'sun-wu';
    }
    for (const person of Object.values(state.generals)) person.governorCityId = null;
    for (const city of Object.values(state.cities)) {
      city.owner = null;
      city.troops = 100000;
      city.morale = 100;
      city.fort = 0;
      city.governorId = null;
    }
    Object.assign(state.cities.jiangxia, { owner: 'cao-wei', troops: 12000 });
    Object.assign(state.cities.jiangling, { owner: 'sun-wu', troops: 4500 });
    state.factions['cao-wei'].actionPoints = 2;
    state.factions['cao-wei'].relations['sun-wu'] = 5;
    state.factions['sun-wu'].relations['cao-wei'] = 10;
    state.factions['cao-wei'].treaties['sun-wu'] = ['alliance', 'ceasefire'];
    state.factions['sun-wu'].treaties['cao-wei'] = ['alliance', 'ceasefire'];
    state.selectedCityId = 'jiangxia';
    return state;
  }

  it('appoints a governor to the highest-income eligible city and keeps city order on ties', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 941);
    const [lowerIncome, firstTied, secondTied, ...otherCities] = getOwnedCities(state);
    for (const city of otherCities) city.order = 92;
    for (const city of [lowerIncome, firstTied, secondTied]) {
      city.order = 80;
      city.prosperity = 50;
      city.development = 0;
      city.buildings.market = city === lowerIncome ? 0 : 1;
    }

    const plan = buildAutomationPlan(state, { ...constructionOptions, governors: true, construction: false });

    expect(plan.commands[0]).toMatchObject({ type: 'APPOINT_GOVERNOR', cityId: firstTied.id });
  });

  it('chooses the strongest effective governor after accounting for loyalty', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 941);
    state.factions['cao-wei'].roster = ['cao-wei-09', 'cao-wei-06'];
    state.generals['cao-wei-09'].faction = 'cao-wei';
    state.generals['cao-wei-09'].alive = true;
    state.generals['cao-wei-09'].loyalty = 0;
    state.generals['cao-wei-06'].faction = 'cao-wei';
    state.generals['cao-wei-06'].alive = true;
    state.generals['cao-wei-06'].loyalty = 100;
    const [eligibleCity, ...otherCities] = getOwnedCities(state);
    eligibleCity.order = 80;
    for (const city of otherCities) city.order = 92;

    const plan = buildAutomationPlan(state, { ...constructionOptions, governors: true, construction: false });

    expect(plan.commands[0]).toEqual({
      type: 'APPOINT_GOVERNOR', cityId: eligibleCity.id, generalId: 'cao-wei-06',
    });
    expect(plan.steps[0].label).toBe(`为${CITIES.find((city) => city.id === eligibleCity.id)!.name}安排荀彧为太守`);
  });

  it('appoints the first equally skilled governor who is available', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 941);
    const [vacant, occupied, ...otherCities] = getOwnedCities(state);
    vacant.order = 80;
    for (const city of otherCities) city.order = 92;
    const player = state.factions[state.playerFaction];
    player.actionPoints = 1;
    player.roster = ['cao-wei-03', 'cao-wei-07', 'cao-wei-04', 'cao-wei-02', 'cao-wei-06', 'cao-wei-01', 'cao-wei-05', 'cao-wei-08'];
    state.generals['cao-wei-07'].alive = false;
    state.generals['cao-wei-06'].governorCityId = occupied.id;
    occupied.governorId = 'cao-wei-06';
    state.generals['cao-wei-01'].capturedBy = 'shu-han';

    const plan = buildAutomationPlan(state, { ...constructionOptions, governors: true, construction: false });

    expect(plan.commands[0]).toEqual({ type: 'APPOINT_GOVERNOR', cityId: vacant.id, generalId: 'cao-wei-04' });
  });

  it('brings rear reserves to a border city and then attacks with the reinforced army', () => {
    const state = prepareReinforcements();
    const original = structuredClone(state);
    const isolatedAttack = buildAutomationPlan(state, { ...reinforcementOptions, reinforceFronts: false });
    expect(isolatedAttack.commands.some((command) => command.type === 'START_ATTACK')).toBe(false);

    const plan = buildAutomationPlan(state, reinforcementOptions);
    const transfer = plan.commands[0];
    expect(transfer).toMatchObject({ type: 'MOVE_TROOPS', fromId: 'changan', toId: 'tianshui' });
    expect(plan.commands[1]).toMatchObject({ type: 'START_ATTACK', fromId: 'tianshui', toId: 'hanzhong', mode: 'auto' });
    expect(plan.finalState.cities.hanzhong.owner).toBe(state.playerFaction);
    expect(plan.steps[0].label).toMatch(/调兵支援：长安 → 天水.*人/);

    const moved = executeCommand(state, transfer);
    expect(moved.error).toBeUndefined();
    expect(Object.values(moved.state.cities).reduce((sum, city) => sum + city.troops, 0))
      .toBe(Object.values(state.cities).reduce((sum, city) => sum + city.troops, 0));
    expect(moved.state.cities.changan.troops).toBeGreaterThanOrEqual(5000);
    expect(moved.state.factions[state.playerFaction].actionPoints).toBe(state.factions[state.playerFaction].actionPoints - 1);
    expect(moved.state.factions[state.playerFaction].gold).toBe(state.factions[state.playerFaction].gold);
    expect(moved.state.factions[state.playerFaction].food).toBe(state.factions[state.playerFaction].food);
    expect(validateSave(plan.finalState)).toBe(true);
    expect(state).toEqual(original);
  });

  it('routes reinforcements over multiple friendly hops without draining border garrisons', () => {
    const state = prepareReinforcements();
    state.cities.changan.troops = 100;
    state.cities.luoyang.troops = 20000;
    const plan = buildAutomationPlan(state, { ...reinforcementOptions, expansion: false });
    const transfers = plan.commands.filter((command) => command.type === 'MOVE_TROOPS');
    expect(transfers).toHaveLength(2);
    expect(transfers[0]).toMatchObject({ fromId: 'luoyang', toId: 'changan' });
    expect(transfers[1]).toMatchObject({ fromId: 'changan', toId: 'tianshui' });
    let replay = state;
    for (const command of transfers) {
      expect(CITY_BY_ID[command.fromId].neighbors).toContain(command.toId);
      expect(replay.cities[command.fromId].owner).toBe(state.playerFaction);
      expect(replay.cities[command.toId].owner).toBe(state.playerFaction);
      expect(CITY_BY_ID[command.fromId].neighbors.every((id) => replay.cities[id].owner === state.playerFaction)).toBe(true);
      replay = executeCommand(replay, command).state;
      expect(replay.cities[command.fromId].troops).toBeGreaterThanOrEqual(300);
    }
    expect(replay.cities.tianshui.troops).toBeGreaterThan(state.cities.tianshui.troops);
  });

  it('skips reinforcement routes to treaty borders and peaceful neutral frontiers', () => {
    const state = prepareReinforcements();
    state.factions[state.playerFaction].treaties['zhang-lu'] = ['alliance'];
    state.factions['zhang-lu'].treaties[state.playerFaction] = ['alliance'];
    expect(buildAutomationPlan(state, reinforcementOptions).commands.some((command) => command.type === 'MOVE_TROOPS')).toBe(false);

    state.cities.hanzhong.owner = null;
    const peaceful = buildAutomationPlan(state, { ...reinforcementOptions, preset: 'stewardship' });
    expect(peaceful.commands.some((command) => command.type === 'MOVE_TROOPS' || command.type === 'START_ATTACK')).toBe(false);
    const defensive = buildAutomationPlan(state, { ...reinforcementOptions, expansion: false });
    expect(defensive.commands.some((command) => command.type === 'MOVE_TROOPS')).toBe(false);
  });

  it.each(['alliance', 'ceasefire'] as const)('prioritizes hostile frontiers over %s borders when building defenses', (treaty) => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 946);
    for (const city of Object.values(state.cities)) city.owner = 'sun-wu';
    for (const cityId of ['tianshui', 'beiping']) {
      const city = state.cities[cityId];
      city.owner = state.playerFaction;
      city.troops = 100;
      city.fort = 1;
      city.buildings = { farm: 3, market: 3, barracks: 3, wall: 0, academy: 3 };
    }
    const hostileNeighbor = CITY_BY_ID.beiping.neighbors.find((id) => !CITY_BY_ID.tianshui.neighbors.includes(id))!;
    state.cities[hostileNeighbor].owner = 'shu-han';
    state.factions[state.playerFaction].treaties['sun-wu'] = [treaty];
    state.factions['sun-wu'].treaties[state.playerFaction] = [treaty];
    state.factions[state.playerFaction].treaties['shu-han'] = [];
    state.factions['shu-han'].treaties[state.playerFaction] = [];
    state.factions[state.playerFaction].gold = 10000;
    state.factions[state.playerFaction].food = 10000;
    state.factions[state.playerFaction].actionPoints = 1;
    const original = structuredClone(state);
    const plan = buildAutomationPlan(state, {
      ...DEFAULT_AUTOMATION_OPTIONS,
      preset: 'defense', turns: 1,
      governors: false, research: false, recruitGenerals: false, construction: true,
      recruitTroops: false, reinforceFronts: false, diplomacy: false, expansion: false,
    });

    expect(plan.commands[0]).toEqual({ type: 'DEVELOP_CITY', cityId: 'beiping', building: 'wall' });
    expect(state).toEqual(original);
  });

  it('keeps the first city when equally suitable construction sites tie', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 947);
    for (const city of Object.values(state.cities)) {
      city.owner = 'sun-wu';
      city.troops = 100;
      city.fort = 1;
      city.buildings = { farm: 3, market: 3, barracks: 3, wall: 0, academy: 3 };
    }
    state.cities.beiping.owner = state.playerFaction;
    state.cities.tianshui.owner = state.playerFaction;
    state.factions[state.playerFaction].treaties['sun-wu'] = ['alliance'];
    state.factions['sun-wu'].treaties[state.playerFaction] = ['alliance'];
    state.factions[state.playerFaction].gold = 50000;
    state.factions[state.playerFaction].food = 50000;
    state.factions[state.playerFaction].actionPoints = 1;
    const firstEligibleCity = getOwnedCities(state)[0];

    const plan = buildAutomationPlan(state, {
      ...DEFAULT_AUTOMATION_OPTIONS,
      preset: 'defense', turns: 1,
      governors: false, research: false, recruitGenerals: false, construction: true,
      recruitTroops: false, reinforceFronts: false, diplomacy: false, expansion: false,
    });

    expect(plan.commands[0]).toEqual({ type: 'DEVELOP_CITY', cityId: firstEligibleCity.id, building: 'wall' });
  });

  it('does not spend seasonal army supplies on construction when that would cause starvation', () => {
    const state = prepareConstructionBudget();
    const original = structuredClone(state);
    const directEnd = executeCommand(state, { type: 'END_TURN' });
    expect(directEnd.state.factions[state.playerFaction].food).toBe(10);
    const plan = buildAutomationPlan(state, constructionOptions);

    expect(plan.commands).toEqual([{ type: 'END_TURN' }]);
    expect(plan.finalState.factions[state.playerFaction].food).toBe(10);
    expect(plan.finalState.log.some((entry) => entry.text.includes('军粮不足'))).toBe(false);
    expect(state).toEqual(original);
  });

  it('permits food-cost construction only after protecting the reserve and current army upkeep', () => {
    const state = prepareConstructionBudget();
    const faction = state.factions[state.playerFaction];
    faction.food = 80 + constructionOptions.foodReserve + 1440;
    const scarce = structuredClone(state);
    scarce.factions[state.playerFaction].food -= 1;
    expect(buildAutomationPlan(scarce, constructionOptions).commands.some((command) => command.type === 'DEVELOP_CITY')).toBe(false);

    const plan = buildAutomationPlan(state, constructionOptions);
    expect(plan.commands[0]).toEqual({ type: 'DEVELOP_CITY', cityId: 'tianshui', building: 'barracks' });
    const built = executeCommand(state, plan.commands[0]);
    expect(built.error).toBeUndefined();
    expect(built.state.factions[state.playerFaction].food).toBe(constructionOptions.foodReserve + 1440);
    expect(plan.finalState.log.some((entry) => entry.text.includes('军粮不足'))).toBe(false);
  });

  it('still builds farms without stored food to repair a seasonal supply deficit', () => {
    const state = prepareConstructionBudget();
    state.cities.tianshui.troops = 6000;
    state.cities.tianshui.buildings.farm = 0;
    state.factions[state.playerFaction].food = 0;
    const directEnd = executeCommand(state, { type: 'END_TURN' });
    expect(directEnd.state.log.some((entry) => entry.text.includes('军粮不足'))).toBe(true);

    const plan = buildAutomationPlan(state, constructionOptions);
    expect(plan.commands[0]).toEqual({ type: 'DEVELOP_CITY', cityId: 'tianshui', building: 'farm' });
    expect(plan.finalState.factions[state.playerFaction].food).toBeGreaterThan(0);
    expect(plan.finalState.log.some((entry) => entry.text.includes('军粮不足'))).toBe(false);
  });

  it('replays a 96-season campaign across officer aging and annual events without changing the original save', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 941);
    const original = structuredClone(state);
    const progress: number[] = [];
    const plan = await buildAutomationPlanAsync(state, {
      ...DEFAULT_AUTOMATION_OPTIONS,
      turns: 96,
    }, new AbortController().signal, ({ completedTurns }) => progress.push(completedTurns), async () => undefined);
    if (!plan) throw new Error('Expected the 96-season plan to complete');
    expect(plan.completedTurns).toBe(96);
    expect(progress).toEqual(Array.from({ length: 96 }, (_, index) => index + 1));
    expect(plan.finalState.year).toBe(238);
    expect(plan.finalState.eventIndex).toBe(3);

    const checkpoints: Array<{ state: GameState; applied: number; serialized: string }> = [];
    const clone = vi.spyOn(globalThis, 'structuredClone');
    try {
      const executed = await executeAutomationCommands(state, plan.commands, new AbortController().signal,
        (checkpoint, applied) => {
          expect(validateSave(checkpoint)).toBe(true);
          checkpoints.push({ state: checkpoint, applied, serialized: JSON.stringify(checkpoint) });
        }, async () => undefined);
      expect(executed.error).toBeUndefined();
      expect(executed.applied).toBe(plan.commands.length);
      expect(executed.state).toEqual(plan.finalState);
      expect(clone).toHaveBeenCalledTimes(1 + checkpoints.length);
      expect(clone.mock.calls.length).toBeLessThan(plan.commands.length);
    } finally {
      clone.mockRestore();
    }

    const expectedCheckpoints = plan.commands.flatMap((command, index) =>
      command.type === 'END_TURN' || command.type === 'HISTORICAL_EVENT_CHOICE' ? [index + 1] : []);
    expect(checkpoints.map(({ applied }) => applied)).toEqual(expectedCheckpoints);
    expect(checkpoints.at(-1)?.state.turn).toBe(state.turn + 96);
    for (const checkpoint of checkpoints) {
      expect(JSON.stringify(checkpoint.state), `Checkpoint after command ${checkpoint.applied} changed`).toBe(checkpoint.serialized);
    }
    expect(state).toEqual(original);
  });

  it('stops a 96-season request immediately on objective victory', async () => {
    const state = createGameState('dong-zhuo-190', 'cao-wei', 1043101);
    Object.assign(state.cities.luoyang, { owner: state.playerFaction, troops: 12000, morale: 100 });
    Object.assign(state.cities.ye, { troops: 100, morale: 50, fort: 0, siege: 0 });
    state.factions[state.playerFaction].actionPoints = 1;
    const original = structuredClone(state);
    expect(['luoyang', 'xuchang'].every((id) => state.cities[id].owner === state.playerFaction)).toBe(true);
    expect(state.cities.ye.owner).not.toBe(state.playerFaction);
    const plan = buildAutomationPlan(state, {
      ...DEFAULT_AUTOMATION_OPTIONS, turns: 96,
      governors: false, research: false, recruitGenerals: false, construction: false,
      recruitTroops: false, reinforceFronts: false, diplomacy: false, expansion: true,
    });
    expect(plan.commands).toHaveLength(1);
    expect(plan.commands[0]).toMatchObject({ type: 'START_ATTACK', fromId: 'luoyang', toId: 'ye', mode: 'auto' });
    expect(plan.finalState.cities.ye.owner).toBe(state.playerFaction);
    expect(plan.finalState.outcome).toBe('victory');
    expect(plan.completedTurns).toBe(0);
    expect(plan.finalState.turn).toBe(state.turn);
    expect(plan.commands.some((command) => command.type === 'END_TURN')).toBe(false);
    const executed = await executeAutomationCommands(state, plan.commands, new AbortController().signal,
      () => undefined, async () => undefined);
    expect(executed.error).toBeUndefined();
    expect(executed.state).toEqual(plan.finalState);
    expect(executed.applied).toBe(plan.commands.length);
    expect(validateSave(executed.state)).toBe(true);
    expect(state).toEqual(original);
  });

  it('advances reinforcements along the shortest road toward a selected city', () => {
    const state = prepareExpansionBattle(300);
    state.cities.shouchun.troops = 100000;
    state.cities.xuzhou.troops = 100;
    const plan = buildAutomationPlan(state, {
      ...reinforcementOptions, turns: 1, expansionTargetCityId: 'beihai',
    });
    expect(plan.commands[0]).toMatchObject({ type: 'MOVE_TROOPS', fromId: 'shouchun', toId: 'xuzhou' });
    expect(plan.commands.some((command) => command.type === 'START_ATTACK' && command.toId === 'lujiang')).toBe(false);
    expect(plan.finalState.cities.shouchun.troops + plan.finalState.cities.xuzhou.troops)
      .toBe(state.cities.shouchun.troops + state.cities.xuzhou.troops);
  });

  function prepareTreatyDetour() {
    const state = createGameState('dong-zhuo-190', 'cao-wei', 941);
    for (const faction of Object.values(state.factions)) {
      faction.active = faction.id === state.playerFaction || faction.id === 'sun-wu';
    }
    for (const person of Object.values(state.generals)) person.governorCityId = null;
    for (const city of Object.values(state.cities)) {
      Object.assign(city, { owner: null, troops: 100, morale: 100, fort: 0, governorId: null });
    }
    Object.assign(state.cities.xuchang, { owner: state.playerFaction, troops: 30000 });
    for (const cityId of ['chenliu', 'runan', 'wan', 'xiangyang', 'shangyong']) {
      state.cities[cityId].owner = 'sun-wu';
    }
    state.factions[state.playerFaction].treaties['sun-wu'] = ['alliance'];
    state.factions['sun-wu'].treaties[state.playerFaction] = ['alliance'];
    state.selectedCityId = 'xuchang';
    state.factions[state.playerFaction].actionPoints = 1;
    return state;
  }

  it('takes a longer, treaty-free road toward a designated city', () => {
    const state = prepareTreatyDetour();
    const plan = buildAutomationPlan(state, {
      ...reinforcementOptions, reinforceFronts: false, expansionTargetCityId: 'luoyang',
    });

    expect(plan.commands[0]).toMatchObject({ type: 'START_ATTACK', fromId: 'xuchang', toId: 'puyang' });
    expect(plan.commands.some((command) => command.type === 'DIPLOMACY')).toBe(false);
    expect(plan.finalState.cities.chenliu.owner).toBe('sun-wu');
    expect(simulateCommands(state, plan.commands).state).toEqual(plan.finalState);
  });

  it('reinforces the frontier on a treaty-free detour before attacking', () => {
    const state = prepareTreatyDetour();
    state.cities.xuchang.troops = 100;
    Object.assign(state.cities.wan, { owner: state.playerFaction, troops: 12000 });
    const plan = buildAutomationPlan(state, { ...reinforcementOptions, expansionTargetCityId: 'luoyang' });

    expect(plan.commands[0]).toMatchObject({ type: 'MOVE_TROOPS', fromId: 'wan', toId: 'xuchang' });
  });

  it('reports that a protected non-objective target is blocked while allowing domestic orders', () => {
    const state = prepareTreatyDetour();
    const plan = buildAutomationPlan(state, {
      ...reinforcementOptions, reinforceFronts: false, expansionTargetCityId: 'chenliu',
      research: true, breakTreatiesForObjectives: true,
    });

    expect(plan.commands.map((command) => command.type)).toEqual(['RESEARCH_TECH', 'END_TURN']);
    expect(plan.report.notes).toContain('目标城池陈留受盟约或停战保护，当前无法出征。');
  });

  it('ends the seasonal preview after capturing its selected city', () => {
    const state = prepareExpansionBattle(300);
    state.cities.shouchun.troops = 100000;
    const original = structuredClone(state);
    const plan = buildAutomationPlan(state, {
      ...reinforcementOptions, turns: 96, reinforceFronts: false, expansionTargetCityId: 'lujiang',
    });
    expect(plan.commands.find((command) => command.type === 'START_ATTACK')).toMatchObject({
      type: 'START_ATTACK', fromId: 'shouchun', toId: 'lujiang',
    });
    expect(plan.finalState.cities.lujiang.owner).toBe(state.playerFaction);
    expect(plan.completedTurns).toBeLessThan(96);
    expect(plan.report.notes).toContain('已攻取目标城池庐江，方案提前结束。');
    expect(plan.commands.some((command) => command.type === 'END_TURN')).toBe(false);
    expect(state).toEqual(original);
  });

  it('stops all domestic and diplomatic commands after capturing the selected city', () => {
    const state = prepareExpansionBattle(300);
    state.cities.shouchun.troops = 100000;
    state.factions['sun-wu'].active = true;
    state.factions[state.playerFaction].gold = 5000;
    state.factions[state.playerFaction].relations['sun-wu'] = -10;
    state.factions['sun-wu'].relations[state.playerFaction] = -10;
    const plan = buildAutomationPlan(state, {
      ...reinforcementOptions, turns: 12, reinforceFronts: false, expansionTargetCityId: 'lujiang', diplomacy: true,
    });
    const captured = plan.commands.findIndex((command) => command.type === 'START_ATTACK' && command.toId === 'lujiang');
    expect(captured).toBeGreaterThanOrEqual(0);
    expect(plan.finalState.cities.lujiang.owner).toBe(state.playerFaction);
    expect(plan.commands.slice(captured + 1)).toEqual([]);
    expect(plan.report.notes).toContain('已攻取目标城池庐江，方案提前结束。');
  });

  it('does not advance seasons when the selected destination is already under the player banner', () => {
    const state = prepareExpansionBattle(300);
    const plan = buildAutomationPlan(state, {
      ...reinforcementOptions, turns: 96, reinforceFronts: false, expansionTargetCityId: 'shouchun',
    });
    expect(plan.commands).toEqual([]);
    expect(plan.completedTurns).toBe(0);
    expect(plan.report.notes).toContain('当前已掌控目标城池寿春，方案未继续推进回合。');
  });

  it('ignores the selected destination when automatic expansion is disabled', () => {
    const state = prepareExpansionBattle(300);
    const plan = buildAutomationPlan(state, {
      ...reinforcementOptions, turns: 1, expansion: false, reinforceFronts: false, expansionTargetCityId: 'shouchun',
    });
    expect(plan.commands).toEqual([{ type: 'END_TURN' }]);
    expect(plan.completedTurns).toBe(1);
    expect(plan.report.notes.some((note) => note.includes('目标城池'))).toBe(false);
  });

  it.each(['luoyang', 'jiangling'])('runs the stewardship plan with a saved expansion target at %s', (cityId) => {
    const state = prepareConstructionBudget();
    state.factions[state.playerFaction].food = 10_000;
    for (const faction of Object.values(state.factions)) faction.active = faction.id === state.playerFaction;
    const options = { ...constructionOptions, expansion: true, reinforceFronts: true, recruitTroops: true };
    const plan = buildAutomationPlan(state, { ...options, expansionTargetCityId: cityId });

    expect(plan.commands[0]).toMatchObject({ type: 'DEVELOP_CITY', cityId: 'tianshui' });
    expect(plan.commands.at(-1)).toEqual({ type: 'END_TURN' });
    expect(plan.completedTurns).toBe(1);
    expect(plan.report.notes).not.toEqual(expect.arrayContaining([expect.stringContaining('目标城池')]));
  });

  it('does not inspect campaign data for a preview that was cancelled before it started', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 941);
    const inaccessibleState = new Proxy(state, { get: () => { throw new Error('Cancelled campaign must not be read.'); } });
    const controller = new AbortController();
    controller.abort();
    const plan = await buildAutomationPlanAsync(inaccessibleState, { ...DEFAULT_AUTOMATION_OPTIONS, turns: 96 },
      controller.signal, () => { throw new Error('Unexpected progress.'); }, async () => undefined);
    expect(plan).toBeUndefined();
  });

  it('uses the target faction attitude when choosing automated alliance offers', () => {
    const lowReception = prepareDiplomacyState();
    lowReception.factions['cao-wei'].relations['sun-wu'] = 20;
    lowReception.factions['sun-wu'].relations['cao-wei'] = 4;
    const improvement = buildAutomationPlan(lowReception, diplomacyOptions).commands.find((command) => command.type === 'DIPLOMACY');

    expect(improvement).toEqual({ type: 'DIPLOMACY', target: 'sun-wu', offer: 'improve' });

    const receptiveTarget = prepareDiplomacyState();
    receptiveTarget.factions['cao-wei'].relations['sun-wu'] = 45;
    receptiveTarget.factions['sun-wu'].relations['cao-wei'] = 45;
    expect(getDiplomacyAcceptanceChance(receptiveTarget, 'cao-wei', 'sun-wu', 'alliance', 45)).toBeGreaterThanOrEqual(60);
    const plan = buildAutomationPlan(receptiveTarget, diplomacyOptions);
    const alliance = plan.commands.find((command) => command.type === 'DIPLOMACY');

    expect(alliance).toEqual({ type: 'DIPLOMACY', target: 'sun-wu', offer: 'alliance' });
    expect(plan.steps.find((step) => step.command.type === 'DIPLOMACY')?.label).toContain('预计接受率');
  });

  it('improves relations before proposing an alliance with a low acceptance chance', () => {
    const state = prepareDiplomacyState();
    state.factions['cao-wei'].relations['sun-wu'] = 0;
    state.factions['sun-wu'].relations['cao-wei'] = 8;
    expect(getDiplomacyAcceptanceChance(state, 'cao-wei', 'sun-wu', 'alliance', 8)).toBeLessThan(60);

    const plan = buildAutomationPlan(state, diplomacyOptions);
    const diplomacyStep = plan.steps.find((step) => step.command.type === 'DIPLOMACY');

    expect(diplomacyStep?.command).toEqual({ type: 'DIPLOMACY', target: 'sun-wu', offer: 'improve' });
    expect(diplomacyStep?.label).toMatch(/预计结盟成功率 \d+% → \d+%/);
  });

  it('does not spend diplomatic orders on an active faction that has lost every city', () => {
    const state = prepareDiplomacyState();
    state.factions['shu-han'].active = true;
    state.factions['cao-wei'].relations['shu-han'] = 80;
    state.factions['shu-han'].relations['cao-wei'] = 80;
    for (const city of Object.values(state.cities)) {
      if (city.owner === 'shu-han') city.owner = null;
    }
    state.factions['cao-wei'].relations['sun-wu'] = 0;
    state.factions['sun-wu'].relations['cao-wei'] = 8;

    const plan = buildAutomationPlan(state, diplomacyOptions);
    const diplomacyStep = plan.steps.find((step) => step.command.type === 'DIPLOMACY');

    expect(diplomacyStep?.command).toEqual({ type: 'DIPLOMACY', target: 'sun-wu', offer: 'improve' });
  });

  it('checks diplomatic targets without rescanning every city for each active faction', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 941);
    for (const faction of Object.values(state.factions)) faction.active = true;
    state.factions[state.playerFaction].actionPoints = 1;
    state.factions[state.playerFaction].gold = 5000;
    const ownedCities = vi.spyOn(engine, 'getOwnedCities');
    const acceptanceChance = vi.spyOn(engine, 'getDiplomacyAcceptanceChance');
    let factionOwnershipQueries = 0;
    let acceptanceChanceEvaluations = 0;
    let diplomacyCommands: GameCommand[] = [];

    try {
      const plan = buildAutomationPlan(state, {
        ...DEFAULT_AUTOMATION_OPTIONS,
        turns: 1,
        governors: false,
        research: false,
        recruitGenerals: false,
        construction: false,
        recruitTroops: false,
        reinforceFronts: false,
        diplomacy: true,
        expansion: false,
      });
      factionOwnershipQueries = ownedCities.mock.calls.filter(([, factionId]) => factionId !== undefined).length;
      acceptanceChanceEvaluations = acceptanceChance.mock.calls.length;
      diplomacyCommands = plan.commands.filter((command) => command.type === 'DIPLOMACY');
    } finally {
      ownedCities.mockRestore();
      acceptanceChance.mockRestore();
    }

    expect(diplomacyCommands).toHaveLength(1);
    expect(factionOwnershipQueries).toBe(0);
    expect(acceptanceChanceEvaluations).toBe(2);
  });

  it('breaks an objective-city treaty only after previewing a safe attack', () => {
    const state = prepareObjectiveTreatyRoute();
    const original = structuredClone(state);
    const hypotheticalBreak = executeCommand(state, { type: 'DIPLOMACY', target: 'sun-wu', offer: 'break' });
    expect(hypotheticalBreak.state.factions['cao-wei'].relations['sun-wu']).toBe(-30);
    expect(hypotheticalBreak.state.factions['sun-wu'].relations['cao-wei']).toBe(-25);
    const options = {
      ...DEFAULT_AUTOMATION_OPTIONS,
      preset: 'unification' as const,
      turns: 1 as const,
      governors: false,
      research: false,
      recruitGenerals: false,
      construction: false,
      recruitTroops: false,
      reinforceFronts: false,
      diplomacy: false,
      expansion: true,
      breakTreatiesForObjectives: true,
    };

    const plan = buildAutomationPlan(state, options);
    expect(plan.commands.slice(0, 2)).toEqual([
      { type: 'DIPLOMACY', target: 'sun-wu', offer: 'break' },
      expect.objectContaining({ type: 'START_ATTACK', fromId: 'jiangxia', toId: 'jiangling', mode: 'auto' }),
    ]);
    expect(plan.steps[0].label).toContain('双方关系各降 35');
    expect(plan.finalState.cities.jiangling.owner).toBe('cao-wei');
    expect(plan.finalState.factions['cao-wei'].relations['sun-wu']).toBeLessThanOrEqual(-30);
    expect(plan.finalState.factions['sun-wu'].relations['cao-wei']).toBeLessThanOrEqual(-25);
    expect(plan.finalState.factions['cao-wei'].treaties['sun-wu']).toEqual([]);
    expect(plan.report.notes).toContain('为争夺关键城池，与东吴解约，双方关系各下降 35 点。');
    expect(plan.completedTurns).toBe(1);
    expect(state).toEqual(original);

    const replay = plan.commands.reduce((current, command) => {
      const result = executeCommand(current, command);
      expect(result.error).toBeUndefined();
      return result.state;
    }, state);
    expect(replay).toEqual(plan.finalState);
  });

  it('preserves key-city treaties when the attack is unsafe or both orders are unavailable', () => {
    const options = {
      ...DEFAULT_AUTOMATION_OPTIONS,
      preset: 'unification' as const,
      turns: 1 as const,
      governors: false,
      research: false,
      recruitGenerals: false,
      construction: false,
      recruitTroops: false,
      reinforceFronts: false,
      diplomacy: false,
      expansion: true,
      breakTreatiesForObjectives: true,
    };
    const overmatched = prepareObjectiveTreatyRoute();
    overmatched.cities.jiangling.troops = 12000;
    overmatched.cities.jiangling.fort = 4;
    overmatched.factions['sun-wu'].technology.warfare = 3;
    overmatched.campaignEffects = [{
      id: 'fortified-objective', sourceEventId: 'test', title: '加固防线', description: '提高城防。',
      factionId: 'sun-wu', remainingSeasons: 3, kind: 'defense-power', amount: 0.5, cityIds: ['jiangling'],
    }];
    const overmatchedBreak = executeCommand(overmatched, { type: 'DIPLOMACY', target: 'sun-wu', offer: 'break' });
    const overmatchedBattle = executeCommand(overmatchedBreak.state, {
      type: 'START_ATTACK', fromId: 'jiangxia', toId: 'jiangling', amount: 7000,
      commanderId: getAvailableCommanders(overmatched)[0].id, mode: 'auto',
    });
    expect(overmatchedBattle.state.cities.jiangling.owner).toBe('sun-wu');
    const unsafePlan = buildAutomationPlan(overmatched, options);
    expect(unsafePlan.commands.some((command) => command.type === 'DIPLOMACY' && command.offer === 'break')).toBe(false);
    expect(overmatched.factions['cao-wei'].treaties['sun-wu']).toEqual(['alliance', 'ceasefire']);
    expect(unsafePlan.report.assessments.find((assessment) => assessment.targetCityId === 'jiangling')?.reason).toBe('troop-cap');

    const oneOrder = prepareObjectiveTreatyRoute();
    oneOrder.factions['cao-wei'].actionPoints = 1;
    const oneOrderPlan = buildAutomationPlan(oneOrder, options);
    expect(oneOrderPlan.commands.some((command) => command.type === 'DIPLOMACY' && command.offer === 'break')).toBe(false);
    expect(oneOrderPlan.report.assessments.find((assessment) => assessment.targetCityId === 'jiangling')?.reason).toBe('treaty');
  });

  it('never breaks a treaty over a city outside the scenario objectives', () => {
    const state = prepareExpansionBattle(4500);
    state.factions['cao-wei'].actionPoints = 2;
    state.factions['cao-wei'].treaties['sun-wu'] = ['alliance'];
    state.factions['sun-wu'].treaties['cao-wei'] = ['alliance'];
    const plan = buildAutomationPlan(state, {
      ...DEFAULT_AUTOMATION_OPTIONS,
      preset: 'balanced',
      turns: 1,
      governors: false,
      research: false,
      recruitGenerals: false,
      construction: false,
      recruitTroops: false,
      reinforceFronts: false,
      diplomacy: false,
      expansion: true,
      breakTreatiesForObjectives: true,
    });

    expect(plan.commands.some((command) => command.type === 'DIPLOMACY' && command.offer === 'break')).toBe(false);
    expect(plan.commands.some((command) => command.type === 'START_ATTACK')).toBe(false);
    expect(plan.report.assessments.find((assessment) => assessment.targetCityId === 'lujiang')?.reason).toBe('treaty');
  });

  it('reserves both seasonal orders for a safe objective treaty attack before domestic policy', () => {
    const state = prepareObjectiveTreatyRoute();
    const plan = buildAutomationPlan(state, {
      ...DEFAULT_AUTOMATION_OPTIONS,
      preset: 'balanced',
      turns: 1,
      governors: true,
      research: false,
      recruitGenerals: false,
      construction: false,
      recruitTroops: false,
      reinforceFronts: false,
      diplomacy: true,
      expansion: true,
      breakTreatiesForObjectives: true,
    });

    expect(plan.commands[0]).toMatchObject({ type: 'DIPLOMACY', target: 'sun-wu', offer: 'break' });
    expect(plan.commands[1]).toMatchObject({ type: 'START_ATTACK', toId: 'jiangling' });
    expect(plan.commands.some((command) => command.type === 'DIPLOMACY' && command.offer !== 'break')).toBe(false);
  });

  it('prepares a treaty-protected objective front only when the explicit strategy is enabled', () => {
    const state = prepareObjectiveTreatyRoute();
    for (const city of Object.values(state.cities)) city.owner = 'sun-wu';
    Object.assign(state.cities.chaishang, { owner: 'cao-wei', troops: 20000 });
    Object.assign(state.cities.jiangxia, { owner: 'cao-wei', troops: 1000 });
    Object.assign(state.cities.jiangling, { owner: 'sun-wu', troops: 4500 });

    const options = {
      ...DEFAULT_AUTOMATION_OPTIONS,
      preset: 'unification' as const,
      turns: 1 as const,
      governors: false,
      research: false,
      recruitGenerals: false,
      construction: false,
      recruitTroops: false,
      reinforceFronts: true,
      diplomacy: false,
      expansion: true,
    };
    const respectfulPlan = buildAutomationPlan(state, options);
    const objectivePlan = buildAutomationPlan(state, { ...options, breakTreatiesForObjectives: true });

    expect(respectfulPlan.commands.some((command) => command.type === 'MOVE_TROOPS')).toBe(false);
    expect(objectivePlan.commands[0]).toMatchObject({ type: 'MOVE_TROOPS', fromId: 'chaishang', toId: 'jiangxia' });
    expect(objectivePlan.commands.some((command) => command.type === 'DIPLOMACY' && command.offer === 'break')).toBe(false);
  });

  it('keeps optional diplomacy from stalling a second treaty-protected objective', () => {
    const state = prepareObjectiveTreatyRoute();
    for (const faction of Object.values(state.factions)) {
      faction.active = faction.id === 'cao-wei' || faction.id === 'sun-wu' || faction.id === 'shu-han';
    }
    Object.assign(state.cities.xiangyang, { owner: 'cao-wei', troops: 10000 });
    Object.assign(state.cities.yongan, { owner: 'shu-han', troops: 1000 });
    state.factions['cao-wei'].treaties['shu-han'] = ['alliance', 'ceasefire'];
    state.factions['shu-han'].treaties['cao-wei'] = ['alliance', 'ceasefire'];
    const plan = buildAutomationPlan(state, {
      ...DEFAULT_AUTOMATION_OPTIONS,
      preset: 'balanced',
      turns: 4,
      governors: false,
      research: false,
      recruitGenerals: false,
      construction: false,
      recruitTroops: false,
      reinforceFronts: false,
      diplomacy: true,
      expansion: true,
      breakTreatiesForObjectives: true,
    });
    const offers = plan.commands.filter((command) => command.type === 'DIPLOMACY');

    expect(offers).toEqual([
      { type: 'DIPLOMACY', target: 'sun-wu', offer: 'break' },
      { type: 'DIPLOMACY', target: 'shu-han', offer: 'break' },
    ]);
    expect(plan.finalState.cities.jiangling.owner).toBe('cao-wei');
    expect(plan.finalState.cities.yongan.owner).toBe('cao-wei');
    expect(plan.finalState.outcome).toBe('victory');
  });

  it('benchmarks the 24-season expansion planner', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 941);
    const strategicObjectives = new Set(['jiangling', 'jiangxia', 'jianye']);
    for (const city of Object.values(state.cities)) {
      if (city.owner === state.playerFaction) {
        city.troops = 10000;
        city.morale = 100;
      } else if (city.owner) {
        city.troops = strategicObjectives.has(city.id) ? 100000 : 100;
        city.morale = 100;
        city.fort = 0;
        state.factions[state.playerFaction].treaties[city.owner] = [];
        state.factions[city.owner].treaties[state.playerFaction] = [];
      }
    }
    const plan = buildAutomationPlan(state, {
      ...DEFAULT_AUTOMATION_OPTIONS,
      turns: 24,
      governors: false,
      research: false,
      recruitGenerals: false,
      construction: false,
      recruitTroops: false, reinforceFronts: false,
      diplomacy: false,
      expansion: true,
    });
    expect(plan.completedTurns).toBe(24);
    expect(plan.commands.filter((command) => command.type === 'START_ATTACK').length).toBeGreaterThan(0);
  });

  it('previews a deterministic multi-season command sequence', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 612);
    const options = { ...DEFAULT_AUTOMATION_OPTIONS, turns: 4 as const, expansion: false, diplomacy: false };
    const first = buildAutomationPlan(state, options);
    const second = buildAutomationPlan(state, options);

    expect(first.commands).toEqual(second.commands);
    expect(first.commands.filter((command) => command.type === 'END_TURN')).toHaveLength(4);
    expect(first.completedTurns).toBe(4);
    expect(first.finalState.turn).toBe(state.turn + 4);
    expect(first.finalState.phase).toBe('planning');
    expect(first.steps.every((step) => step.label.length > 0)).toBe(true);
  });

  it('can run a campaign horizon with all domestic actions disabled', () => {
    const state = createGameState('yellow-turban-184', 'han', 91);
    const options = {
      ...DEFAULT_AUTOMATION_OPTIONS,
      turns: 12 as const,
      governors: false,
      research: false,
      recruitGenerals: false,
      construction: false,
      recruitTroops: false, reinforceFronts: false,
      diplomacy: false,
      expansion: false,
    };
    const plan = buildAutomationPlan(state, options);

    expect(plan.commands.filter((command) => command.type === 'END_TURN')).toHaveLength(12);
    expect(plan.commands.filter((command) => command.type === 'HISTORICAL_EVENT_CHOICE')).toHaveLength(2);
    expect(plan.commands).toHaveLength(14);
    expect(plan.completedTurns).toBe(12);
    expect(plan.finalState.turn).toBe(state.turn + 12);
  });

  it('replays a long preview exactly, including automatic AI turns', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 810);
    const options = { ...DEFAULT_AUTOMATION_OPTIONS, turns: 12 as const };
    const plan = buildAutomationPlan(state, options);
    let replay = state;

    for (const command of plan.commands) {
      const result = executeCommand(replay, command);
      expect(result.error).toBeUndefined();
      replay = result.state;
      if (replay.phase === 'ended') break;
    }

    expect(replay).toEqual(plan.finalState);
  });

  it('plans a configured event choice after the annual event and preserves its free action points', async () => {
    const state = createGameState('guandu-200', 'cao-wei', 813);
    state.season = 3;
    state.eventIndex = 1;
    state.factions[state.playerFaction].actionPoints = 0;
    const options = {
      ...DEFAULT_AUTOMATION_OPTIONS,
      turns: 1 as const,
      historicalEventPolicy: 'mobilize' as const,
      governors: false,
      research: false,
      recruitGenerals: false,
      construction: false,
      recruitTroops: false, reinforceFronts: false,
      diplomacy: false,
      expansion: false,
    };
    const plan = buildAutomationPlan(state, options);
    const eventCommand = plan.commands.find((command) => command.type === 'HISTORICAL_EVENT_CHOICE');
    let replay = state;

    expect(plan.commands[0]).toEqual({ type: 'END_TURN' });
    expect(eventCommand).toMatchObject({ type: 'HISTORICAL_EVENT_CHOICE', choice: 'mobilize', cityId: expect.any(String) });
    expect(plan.steps.find((step) => step.command.type === 'HISTORICAL_EVENT_CHOICE')?.label).toContain('粮仓护卫部署（3 季）');
    expect(plan.steps.map((step) => step.command)).toEqual(plan.commands);
    expect(plan.finalState.pendingEvent).toBeNull();
    expect(plan.finalState.factions[state.playerFaction].actionPoints).toBe(2);
    expect(plan.finalState.campaignEffects?.[0]).toMatchObject({
      title: '粮仓护卫部署', kind: 'defense-power', amount: 0.14, remainingSeasons: 3,
      cityIds: [eventCommand?.type === 'HISTORICAL_EVENT_CHOICE' ? eventCommand.cityId : undefined],
    });
    for (const command of plan.commands) replay = executeCommand(replay, command).state;
    expect(replay).toEqual(plan.finalState);

    const checkpoints: Array<{ applied: number; pendingEvent: string | null }> = [];
    const executed = await executeAutomationCommands(state, plan.commands, new AbortController().signal,
      (checkpoint, applied) => checkpoints.push({ applied, pendingEvent: checkpoint.pendingEvent?.title ?? null }),
      async () => undefined);
    expect(checkpoints).toEqual([
      { applied: 1, pendingEvent: '乌巢粮仓' },
      { applied: 2, pendingEvent: null },
    ]);
    expect(executed.state).toEqual(plan.finalState);
  });

  it('stops at a new historical event when the configured policy is pause', () => {
    const state = createGameState('guandu-200', 'cao-wei', 814);
    state.season = 3;
    state.eventIndex = 1;
    state.factions[state.playerFaction].actionPoints = 0;
    const plan = buildAutomationPlan(state, {
      ...DEFAULT_AUTOMATION_OPTIONS,
      turns: 4,
      historicalEventPolicy: 'pause',
      governors: false,
      research: false,
      recruitGenerals: false,
      construction: false,
      recruitTroops: false, reinforceFronts: false,
      diplomacy: false,
      expansion: false,
    });

    expect(plan.completedTurns).toBe(1);
    expect(plan.commands).toEqual([{ type: 'END_TURN' }]);
    expect(plan.finalState.pendingEvent?.title).toBe('乌巢粮仓');
  });

  it('yields after each simulated season while keeping the preview deterministic', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 811);
    const options = { ...DEFAULT_AUTOMATION_OPTIONS, turns: 12 as const };
    const syncPlan = buildAutomationPlan(state, options);
    const progress: number[] = [];
    let yields = 0;
    const asyncPlan = await buildAutomationPlanAsync(
      state,
      options,
      new AbortController().signal,
      (checkpoint) => progress.push(checkpoint.completedTurns),
      async () => { yields += 1; },
    );

    expect(asyncPlan).toEqual(syncPlan);
    expect(progress).toEqual(Array.from({ length: 12 }, (_, index) => index + 1));
    expect(yields).toBe(12);
  });

  it('cancels a long preview at a seasonal checkpoint', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 812);
    const controller = new AbortController();
    const progress: number[] = [];
    const result = await buildAutomationPlanAsync(
      state,
      { ...DEFAULT_AUTOMATION_OPTIONS, turns: 24 },
      controller.signal,
      (checkpoint) => {
        progress.push(checkpoint.completedTurns);
        if (checkpoint.completedTurns === 2) controller.abort();
      },
      async () => undefined,
    );

    expect(result).toBeUndefined();
    expect(progress).toEqual([1, 2]);
  });

  it('yields at seasonal checkpoints and stops without dropping completed progress', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 443);
    const plan = buildAutomationPlan(state, {
      ...DEFAULT_AUTOMATION_OPTIONS,
      turns: 4,
      governors: false,
      research: false,
      recruitGenerals: false,
      construction: false,
      recruitTroops: false, reinforceFronts: false,
      diplomacy: false,
      expansion: false,
    });
    const controller = new AbortController();
    const checkpoints: Array<{ turn: number; applied: number }> = [];
    const result = await executeAutomationCommands(state, plan.commands, controller.signal, (checkpoint, applied) => {
      checkpoints.push({ turn: checkpoint.turn, applied });
      if (checkpoints.length === 2) controller.abort();
    }, async () => undefined);

    expect(result.applied).toBe(2);
    expect(result.error).toContain('已完成进度已保留');
    expect(result.state.turn).toBe(state.turn + 2);
    expect(checkpoints.map((checkpoint) => checkpoint.applied)).toEqual([1, 2]);
  });

  it('discards partial writes from a failed command while keeping the accepted prefix', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 941);
    state.cities.xuchang.buildings.farm = 2;
    state.factions[state.playerFaction].gold = 5_000;
    const original = structuredClone(state);
    const accepted: GameCommand[] = [{ type: 'END_TURN' }, { type: 'DEVELOP_CITY', cityId: 'xuchang', building: 'farm' }];
    const rejected: GameCommand = { type: 'DEVELOP_CITY', cityId: 'xuchang', building: 'farm' };
    const commands: GameCommand[] = [...accepted, rejected, { type: 'END_TURN' }];
    const expected = simulateCommands(state, accepted);
    expect(expected.error).toBeUndefined();
    expect(expected.state.cities.xuchang.buildings.farm).toBe(3);

    const applyCommand = engine.applyCommandToDraft;
    const apply = vi.spyOn(engine, 'applyCommandToDraft').mockImplementation((draft, command) => {
      const error = applyCommand(draft, command);
      if (command === rejected) {
        draft.cities.xuchang.buildings.farm = 0;
        draft.log.length = 0;
      }
      return error;
    });
    const onCheckpoint = vi.fn();
    try {
      const result = await executeAutomationCommands(state, commands, new AbortController().signal,
        onCheckpoint, async () => undefined);
      expect(result).toEqual({ state: expected.state, applied: 2, error: '该设施已达到最高等级。' });
      expect(onCheckpoint).toHaveBeenCalledTimes(1);
      expect(state).toEqual(original);
    } finally {
      apply.mockRestore();
    }
  });

  it('does not plan actions after a campaign has ended', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 19);
    state.phase = 'ended';
    state.outcome = 'victory';
    const plan = buildAutomationPlan(state, DEFAULT_AUTOMATION_OPTIONS);

    expect(plan.commands).toEqual([]);
    expect(plan.completedTurns).toBe(0);
    expect(plan.finalState).toBe(state);
  });

  it('uses automatic battle resolution for a clearly favorable expansion', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 47);
    const source = Object.values(state.cities).find((city) => city.owner === state.playerFaction
      && CITIES.find((definition) => definition.id === city.id)?.neighbors.some((neighborId) => state.cities[neighborId].owner !== state.playerFaction));
    expect(source).toBeTruthy();
    source!.troops = 20000;
    const targetId = CITIES.find((definition) => definition.id === source!.id)!.neighbors.find((neighborId) => state.cities[neighborId].owner !== state.playerFaction)!;
    state.cities[targetId].troops = 100;
    const options = {
      ...DEFAULT_AUTOMATION_OPTIONS,
      preset: 'unification' as const,
      turns: 1 as const,
      governors: false,
      research: false,
      recruitGenerals: false,
      construction: false,
      recruitTroops: false, reinforceFronts: false,
      diplomacy: false,
      expansion: true,
    };
    const plan = buildAutomationPlan(state, options);
    const attack = plan.commands.find((command) => command.type === 'START_ATTACK');

    expect(attack).toMatchObject({ type: 'START_ATTACK', fromId: source!.id, toId: targetId, mode: 'auto' });
    expect(plan.finalState.battle).toBeNull();
    expect(plan.finalState.phase).toBe('planning');
    expect(plan.finalState.cities[targetId].owner).toBe(state.playerFaction);
    expect(plan.steps.some((step) => step.label.includes('自动出征'))).toBe(true);
  });

  it('rejects the costly failed Shouchun to Lujiang attack without mutating the planner state', () => {
    const state = prepareExpansionBattle(4000, true);
    const defender = state.cities.lujiang.owner!;
    state.factions[state.playerFaction].treaties[defender] = [];
    state.factions[defender].treaties[state.playerFaction] = [];
    const initialState = structuredClone(state);
    const commander = getAvailableCommanders(state).sort((a, b) =>
      (b.stats.warfare * 0.65 + b.stats.strategy * 0.35) - (a.stats.warfare * 0.65 + a.stats.strategy * 0.35))[0];
    expect(commander).toBeTruthy();
    const failedAttack = executeCommand(state, {
      type: 'START_ATTACK', fromId: 'shouchun', toId: 'lujiang', amount: 7000,
      commanderId: commander!.id, mode: 'auto',
    });
    const returnedTroops = failedAttack.state.cities.shouchun.troops - 3000;
    expect(failedAttack.error).toBeUndefined();
    expect(failedAttack.state.cities.lujiang.owner).toBe(defender);
    expect((7000 - returnedTroops) / 7000).toBeGreaterThan(0.6);
    expect(state).toEqual(initialState);

    const plan = buildAutomationPlan(state, {
      ...DEFAULT_AUTOMATION_OPTIONS,
      preset: 'balanced',
      turns: 1,
      governors: false,
      research: false,
      recruitGenerals: false,
      construction: false,
      recruitTroops: false, reinforceFronts: false,
      diplomacy: false,
      expansion: true,
    });

    expect(plan.commands.some((command) => command.type === 'START_ATTACK')).toBe(false);
    expect(plan.report.assessments).toContainEqual({
      turn: state.turn, sourceCityId: 'shouchun', targetCityId: 'lujiang', committedTroops: 7000, reason: 'defeat',
    });
    expect(plan.completedTurns).toBe(1);
    expect(state).toEqual(initialState);
  });

  it('does not send a low-morale army into an otherwise numerically favorable attack', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 471);
    for (const city of Object.values(state.cities).filter((candidate) => candidate.owner === state.playerFaction)) city.troops = 0;
    const source = Object.values(state.cities).find((city) => city.owner === state.playerFaction
      && CITIES.find((definition) => definition.id === city.id)?.neighbors.some((neighborId) => state.cities[neighborId].owner !== state.playerFaction));
    expect(source).toBeTruthy();
    source!.troops = 20000;
    source!.morale = 20;
    const neighbors = CITIES.find((definition) => definition.id === source!.id)!.neighbors;
    const targetId = neighbors.find((neighborId) => state.cities[neighborId].owner !== state.playerFaction)!;
    for (const neighborId of neighbors) {
      if (neighborId !== targetId) state.cities[neighborId].troops = 100000;
    }
    state.cities[targetId].troops = 4000;
    state.cities[targetId].morale = 100;
    state.cities[targetId].fort = 0;
    const options = {
      ...DEFAULT_AUTOMATION_OPTIONS,
      preset: 'unification' as const,
      turns: 1 as const,
      governors: false,
      research: false,
      recruitGenerals: false,
      construction: false,
      recruitTroops: false, reinforceFronts: false,
      diplomacy: false,
      expansion: true,
      expansionRisk: 'balanced' as const,
    };

    const plan = buildAutomationPlan(state, options);

    expect(plan.commands.some((command) => command.type === 'START_ATTACK')).toBe(false);
  });

  it('honors the expansion toggle in defensive policy while stewardship stays peaceful', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 48);
    for (const city of Object.values(state.cities).filter((candidate) => candidate.owner === state.playerFaction)) city.troops = 0;
    const source = Object.values(state.cities).find((city) => city.owner === state.playerFaction
      && CITIES.find((definition) => definition.id === city.id)?.neighbors.some((neighborId) => state.cities[neighborId].owner !== state.playerFaction));
    expect(source).toBeTruthy();
    const sourceDefinition = CITIES.find((definition) => definition.id === source!.id)!;
    const targetId = sourceDefinition.neighbors.find((neighborId) => state.cities[neighborId].owner !== state.playerFaction)!;
    for (const neighborId of sourceDefinition.neighbors) {
      if (neighborId !== targetId) state.cities[neighborId].troops = 100000;
    }
    source!.troops = 20000;
    state.cities[targetId].troops = 100;
    state.cities[targetId].fort = 0;
    const options = {
      ...DEFAULT_AUTOMATION_OPTIONS,
      turns: 1 as const,
      governors: false,
      research: false,
      recruitGenerals: false,
      construction: false,
      recruitTroops: false, reinforceFronts: false,
      diplomacy: false,
      expansion: true,
    };

    const defense = buildAutomationPlan(state, { ...options, preset: 'defense' });
    const stewardship = buildAutomationPlan(state, { ...options, preset: 'stewardship' });
    const protectedObjective = buildAutomationPlan(prepareObjectiveTreatyRoute(), {
      ...options,
      preset: 'stewardship',
      breakTreatiesForObjectives: true,
    });

    expect(defense.commands.find((command) => command.type === 'START_ATTACK')).toMatchObject({
      type: 'START_ATTACK', fromId: source!.id, toId: targetId, mode: 'auto',
    });
    expect(stewardship.commands.some((command) => command.type === 'START_ATTACK')).toBe(false);
    expect(protectedObjective.commands.some((command) => command.type === 'DIPLOMACY' && command.offer === 'break')).toBe(false);
    expect(protectedObjective.commands.some((command) => command.type === 'START_ATTACK')).toBe(false);
  });

  it('wins the Yiling campaign by securing both seasonal orders for objective treaties', () => {
    const state = createGameState('yiling-221', 'cao-wei', 941);
    const plan = buildAutomationPlan(state, {
      ...DEFAULT_AUTOMATION_OPTIONS,
      turns: 96,
      diplomacy: true,
      breakTreatiesForObjectives: true,
    });
    const treatyBreakIndex = plan.commands.findIndex((command) =>
      command.type === 'DIPLOMACY' && command.offer === 'break');

    expect(plan.finalState.outcome).toBe('victory');
    expect(getScenarioObjectiveProgress(plan.finalState).complete).toBe(true);
    expect(treatyBreakIndex).toBeGreaterThanOrEqual(0);
    expect(plan.commands[treatyBreakIndex + 1]).toMatchObject({ type: 'START_ATTACK', mode: 'auto' });
    expect(validateSave(plan.finalState)).toBe(true);
  });

  it('plans captured officers as a single recruitable candidate', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 726);
    const prisonerId = state.factions['shu-han'].roster[0];
    state.generals[prisonerId].capturedBy = state.playerFaction;
    for (const person of Object.values(state.generals)) {
      if (person.id !== prisonerId && person.alive && !person.faction && !person.capturedBy) person.faction = 'sun-wu';
    }
    state.factions[state.playerFaction].gold = 500;
    const plan = buildAutomationPlan(state, {
      ...DEFAULT_AUTOMATION_OPTIONS,
      turns: 1,
      governors: false,
      research: false,
      recruitGenerals: true,
      construction: false,
      recruitTroops: false, reinforceFronts: false,
      diplomacy: false,
      expansion: false,
    });

    const recruitCommands = plan.commands.filter((command) => command.type === 'RECRUIT_GENERAL');
    expect(recruitCommands).toHaveLength(1);
    expect(recruitCommands[0]).toMatchObject({ type: 'RECRUIT_GENERAL', generalId: prisonerId });
    expect(plan.finalState.factions[state.playerFaction].roster).toContain(prisonerId);
  });

  it('skips an ineligible same-name prisoner and plans the next recruitable captive', () => {
    const state = createGameState('three-kingdoms-214', 'shu-han', 941);
    const duplicatePrisonerId = 'gongsun-08';
    const duplicatePrisoner = GENERAL_BY_ID[duplicatePrisonerId];
    const defenseValue = (general: typeof duplicatePrisoner) => general.stats.warfare * 0.45
      + general.stats.strategy * 0.32 + general.stats.governance * 0.13 + general.stats.charisma * 0.1;
    const eligiblePrisonerId = state.factions['cao-wei'].roster
      .filter((id) => defenseValue(GENERAL_BY_ID[id]) < defenseValue(duplicatePrisoner))
      .sort((left, right) => defenseValue(GENERAL_BY_ID[right]) - defenseValue(GENERAL_BY_ID[left]))[0];
    expect(eligiblePrisonerId).toBeDefined();

    for (const person of Object.values(state.generals)) {
      if (!person.faction && person.id !== duplicatePrisonerId) person.alive = false;
    }
    state.generals[duplicatePrisonerId].capturedBy = state.playerFaction;
    state.generals[eligiblePrisonerId].capturedBy = state.playerFaction;
    state.factions[state.playerFaction].actionPoints = 1;

    const plan = buildAutomationPlan(state, {
      ...constructionOptions, preset: 'defense', construction: false, recruitGenerals: true,
    });

    expect(plan.commands.filter((command) => command.type === 'RECRUIT_GENERAL')).toEqual([
      { type: 'RECRUIT_GENERAL', cityId: expect.any(String), generalId: eligiblePrisonerId },
    ]);
    expect(plan.finalState.factions[state.playerFaction].roster).toContain(eligiblePrisonerId);
    expect(plan.finalState.generals[duplicatePrisonerId].capturedBy).toBe(state.playerFaction);
  });

  it.each([
    { captureDianWei: false, generalId: 'shu-han-09', preference: 'charisma between free officers' },
    { captureDianWei: true, generalId: 'cao-wei-11', preference: 'a prisoner over a free officer' },
  ])('breaks equal recruitment scores using $preference and picks the first most prosperous city', ({ captureDianWei, generalId }) => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 941);
    const cities = getOwnedCities(state);
    const [, firstTied, secondTied] = cities;
    for (const city of cities) city.prosperity = 50;
    firstTied.prosperity = secondTied.prosperity = 80;

    // Dian Wei and Pang Tong have the same defense score. Pang Tong has higher charisma.
    for (const person of Object.values(state.generals)) {
      if (!person.faction && person.id !== 'cao-wei-11' && person.id !== 'shu-han-09') person.alive = false;
    }
    if (captureDianWei) state.generals['cao-wei-11'].capturedBy = state.playerFaction;
    state.factions[state.playerFaction].actionPoints = 1;

    const plan = buildAutomationPlan(state, {
      ...constructionOptions, preset: 'defense', construction: false, recruitGenerals: true,
    });

    expect(plan.commands[0]).toEqual({ type: 'RECRUIT_GENERAL', generalId, cityId: firstTied.id });
  });

  it('respects the configured food reserve when recruiting and keeps the planned reserve intact', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 730);
    const faction = state.factions[state.playerFaction];
    for (const city of Object.values(state.cities).filter((candidate) => candidate.owner === state.playerFaction)) city.troops = 1000;
    const troops = Object.values(state.cities).filter((city) => city.owner === state.playerFaction).reduce((sum, city) => sum + city.troops, 0);
    const upkeep = Math.ceil(troops * (0.024 - faction.technology.logistics * 0.003));
    faction.food = upkeep + 500;
    faction.gold = 5000;
    const options = {
      ...DEFAULT_AUTOMATION_OPTIONS,
      turns: 1 as const,
      foodReserve: 300 as const,
      governors: false,
      research: false,
      recruitGenerals: false,
      construction: false,
      recruitTroops: true,
      diplomacy: false,
      expansion: false,
    };

    const fastRecruitment = buildAutomationPlan(state, options);
    const protectedReserve = buildAutomationPlan(state, { ...options, foodReserve: 900 });
    const recruit = fastRecruitment.commands.find((command) => command.type === 'RAISE_TROOPS');
    const afterRecruit = recruit ? executeCommand(state, recruit) : undefined;

    expect(recruit?.type).toBe('RAISE_TROOPS');
    expect(protectedReserve.commands.some((command) => command.type === 'RAISE_TROOPS')).toBe(false);
    expect(afterRecruit?.error).toBeUndefined();
    expect(afterRecruit?.state.factions[state.playerFaction].food).toBeGreaterThanOrEqual(upkeep + options.foodReserve);
    expect(fastRecruitment.finalState.factions[state.playerFaction].food).toBeGreaterThanOrEqual(0);
  });

  it('recruits on an understrength hostile border before adding troops to an empty rear city', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 731);
    for (const city of Object.values(state.cities)) if (city.owner === state.playerFaction) city.troops = 1000;
    state.cities.beiping.troops = 0;
    state.factions[state.playerFaction].food = 50000;
    const plan = buildAutomationPlan(state, {
      ...DEFAULT_AUTOMATION_OPTIONS, turns: 1,
      governors: false, research: false, recruitGenerals: false, construction: false,
      recruitTroops: true, reinforceFronts: false, diplomacy: false, expansion: false,
    });
    const recruit = plan.commands.find((command) => command.type === 'RAISE_TROOPS');
    expect(recruit).toBeDefined();
    if (recruit?.type !== 'RAISE_TROOPS') throw new Error('Expected frontline recruitment.');
    expect(recruit.cityId).not.toBe('beiping');
    expect(CITY_BY_ID[recruit.cityId].neighbors.some((id) => state.cities[id].owner && state.cities[id].owner !== state.playerFaction)).toBe(true);
  });

  it('keeps preparing a front whose balanced-risk attack needs more than the former 14k troop cap', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 734);
    const actor = state.factions[state.playerFaction];
    actor.food = 100000;
    actor.gold = 100000;
    actor.actionPoints = 2;
    for (const city of Object.values(state.cities)) {
      if (city.owner === state.playerFaction) city.troops = 14000;
    }
    state.cities.lujiang.troops = 8000;
    state.cities.lujiang.fort = 2;
    state.factions[state.playerFaction].treaties['sun-wu'] = [];
    state.factions['sun-wu'].treaties[state.playerFaction] = [];
    const plan = buildAutomationPlan(state, {
      ...DEFAULT_AUTOMATION_OPTIONS, turns: 1,
      governors: false, research: false, recruitGenerals: false, construction: false,
      recruitTroops: true, reinforceFronts: false, diplomacy: false, expansion: true,
    });
    const recruit = plan.commands.find((command) => command.type === 'RAISE_TROOPS');
    expect(recruit).toBeDefined();
    if (recruit?.type !== 'RAISE_TROOPS') throw new Error('Expected continuing frontline preparation.');
    expect(state.cities[recruit.cityId].troops).toBe(14000);
    expect(executeCommand(state, recruit).state.cities[recruit.cityId].troops).toBeGreaterThan(14000);
  });

  it('honors the selected assembly cap for recruiting and front-line transfers', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 735);
    for (const city of Object.values(state.cities)) {
      city.owner = state.playerFaction;
      city.troops = 14000;
      city.morale = 100;
      city.fort = 0;
    }
    state.cities.hanzhong.owner = 'zhang-lu';
    state.cities.hanzhong.troops = 15000;
    state.cities.hanzhong.fort = 3;
    state.cities.changan.troops = 90000;
    state.factions[state.playerFaction].food = 1000000;
    state.factions[state.playerFaction].gold = 1000000;
    const options = {
      ...DEFAULT_AUTOMATION_OPTIONS, turns: 1 as const,
      governors: false, research: false, recruitGenerals: false, construction: false,
      recruitTroops: true, reinforceFronts: true, diplomacy: false, expansion: true,
    };
    const small = buildAutomationPlan(state, { ...options, troopCap: 14000 });
    expect(small.commands.some((command) => command.type === 'RAISE_TROOPS' || command.type === 'MOVE_TROOPS')).toBe(false);
    const large = buildAutomationPlan(state, { ...options, troopCap: 60000 });
    expect(large.commands.some((command) => command.type === 'RAISE_TROOPS')).toBe(true);
    expect(large.commands.some((command) => command.type === 'MOVE_TROOPS')).toBe(true);
    let replay = state;
    for (const command of large.commands) {
      const before = replay;
      replay = executeCommand(replay, command).state;
      if (command.type === 'RAISE_TROOPS') expect(replay.cities[command.cityId].troops).toBeLessThanOrEqual(60000);
      if (command.type === 'MOVE_TROOPS') {
        expect(replay.cities[command.toId].troops).toBeLessThanOrEqual(60000);
        expect(replay.cities[command.fromId].troops).toBeLessThan(before.cities[command.fromId].troops);
      }
    }
    expect(replay).toEqual(large.finalState);
  });

  it('buys an affordable discounted hundred instead of requiring the price of five hundred', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 732);
    const actor = state.factions[state.playerFaction];
    for (const city of Object.values(state.cities)) if (city.owner === state.playerFaction) city.troops = 1000;
    state.cities.beiping.buildings.barracks = 3;
    actor.actionPoints = 1;
    actor.gold = 17;
    const troops = Object.values(state.cities).filter((city) => city.owner === state.playerFaction).reduce((sum, city) => sum + city.troops, 0);
    const futureUpkeep = Math.ceil((troops + 100) * 0.024);
    actor.food = futureUpkeep + 300 + getRecruitTroopCost(state, 'beiping', 100).food;
    const plan = buildAutomationPlan(state, {
      ...DEFAULT_AUTOMATION_OPTIONS, turns: 1,
      governors: false, research: false, recruitGenerals: false, construction: false,
      recruitTroops: true, reinforceFronts: false, diplomacy: false, expansion: false,
    });
    const recruit = plan.commands.find((command) => command.type === 'RAISE_TROOPS');
    expect(recruit).toEqual({ type: 'RAISE_TROOPS', cityId: 'beiping', amount: 100 });
    const after = executeCommand(state, recruit!).state;
    expect(after.factions[state.playerFaction].gold).toBe(0);
    expect(after.factions[state.playerFaction].food).toBe(futureUpkeep + 300);
  });

  it('chooses the largest affordable batch at the boundary between 100-person steps', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 734);
    const actor = state.factions[state.playerFaction];
    for (const city of getOwnedCities(state)) city.troops = 1000;
    const troops = getOwnedCities(state).reduce((total, city) => total + city.troops, 0);
    const recruitAmount = 700;
    const upkeep = Math.max(20, Math.ceil((troops + recruitAmount) * 0.024));
    const foodReserve = DEFAULT_AUTOMATION_OPTIONS.foodReserve;
    const cost = getRecruitTroopCost(state, 'beiping', recruitAmount);
    actor.actionPoints = 1;
    actor.gold = cost.gold;
    actor.food = cost.food + foodReserve + upkeep;

    const plan = buildAutomationPlan(state, {
      ...DEFAULT_AUTOMATION_OPTIONS, turns: 1,
      governors: false, research: false, recruitGenerals: false, construction: false,
      recruitTroops: true, reinforceFronts: false, diplomacy: false, expansion: false,
    });
    const recruit = plan.commands.find((command) => command.type === 'RAISE_TROOPS');

    expect(recruit).toMatchObject({ type: 'RAISE_TROOPS', amount: recruitAmount });
    expect(getRecruitTroopCost(state, 'beiping', recruitAmount + 100).gold).toBeGreaterThan(actor.gold);
  });

  it('shrinks a recruit batch to preserve the reserve and the enlarged army upkeep', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 733);
    const actor = state.factions[state.playerFaction];
    for (const city of Object.values(state.cities)) if (city.owner === state.playerFaction) city.troops = 1000;
    const troops = Object.values(state.cities).filter((city) => city.owner === state.playerFaction).reduce((sum, city) => sum + city.troops, 0);
    actor.actionPoints = 1;
    actor.gold = 5000;
    actor.food = Math.ceil(troops * 0.024) + 300 + 160;
    const plan = buildAutomationPlan(state, {
      ...DEFAULT_AUTOMATION_OPTIONS, turns: 1,
      governors: false, research: false, recruitGenerals: false, construction: false,
      recruitTroops: true, reinforceFronts: false, diplomacy: false, expansion: false,
    });
    const recruit = plan.commands.find((command) => command.type === 'RAISE_TROOPS');
    expect(recruit).toMatchObject({ type: 'RAISE_TROOPS', amount: 400 });
    const after = executeCommand(state, recruit!).state;
    expect(after.factions[state.playerFaction].food).toBeGreaterThanOrEqual(300 + Math.ceil((troops + 400) * 0.024));
  });

  it('changes expansion plans with risk tolerance while retaining a troop-advantage requirement', () => {
    const state = prepareExpansionBattle(3500);
    const original = structuredClone(state);
    const options = {
      ...DEFAULT_AUTOMATION_OPTIONS,
      turns: 1 as const,
      governors: false,
      research: false,
      recruitGenerals: false,
      construction: false,
      recruitTroops: false, reinforceFronts: false,
      diplomacy: false,
      expansion: true,
    };

    const cautiousPlan = buildAutomationPlan(state, { ...options, expansionRisk: 'cautious' });
    const balancedPlan = buildAutomationPlan(state, { ...options, expansionRisk: 'balanced' });
    const boldPlan = buildAutomationPlan(state, { ...options, expansionRisk: 'bold' });
    const attack = balancedPlan.commands.find((command) => command.type === 'START_ATTACK');

    expect(cautiousPlan.commands.some((command) => command.type === 'START_ATTACK')).toBe(false);
    expect(boldPlan.commands.some((command) => command.type === 'START_ATTACK')).toBe(true);
    expect(attack).toMatchObject({ type: 'START_ATTACK', fromId: 'shouchun', toId: 'lujiang', amount: 7000, mode: 'auto' });
    const simulated = executeCommand(state, attack!);
    expect(simulated.error).toBeUndefined();
    expect(simulated.state.cities.lujiang.owner).toBe(state.playerFaction);
    const casualtyShare = (7000 - simulated.state.cities.lujiang.troops) / 7000;
    expect(casualtyShare).toBeGreaterThan(0.25);
    expect(casualtyShare).toBeLessThanOrEqual(0.5);
    expect(cautiousPlan.report.assessments).toContainEqual({
      turn: state.turn, sourceCityId: 'shouchun', targetCityId: 'lujiang', committedTroops: 7000,
      reason: 'losses', riskLimitPercent: 25, expectedLossPercent: Math.ceil(casualtyShare * 1000) / 10,
    });
    const insufficient = structuredClone(state);
    insufficient.cities.lujiang.troops = 8000;
    const outnumbered = buildAutomationPlan(insufficient, { ...options, expansionRisk: 'bold' });
    expect(outnumbered.commands.some((command) => command.type === 'START_ATTACK')).toBe(false);
    expect(outnumbered.report.assessments).toContainEqual(expect.objectContaining({
      sourceCityId: 'shouchun', targetCityId: 'lujiang', reason: 'strength',
    }));
    expect(state).toEqual(original);
  });

  it('prefers a healthy next-best commander over a severely injured strongest commander', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 732);
    const commanderScores = getAvailableCommanders(state)
      .map((commander) => ({
        commander,
        score: commander.stats.warfare * 0.65 + commander.stats.strategy * 0.35,
      }))
      .sort((a, b) => b.score - a.score);
    const strongest = commanderScores[0];
    if (!strongest) throw new Error('The test scenario has no eligible commanders.');
    const healthyRunnerUp = commanderScores.find((candidate) => candidate.commander.id !== strongest.commander.id
      && candidate.score > strongest.score * 0.7);
    if (!healthyRunnerUp) throw new Error('The test scenario has no healthy commander who can outrank the injured leader.');
    for (const { commander } of commanderScores) state.generals[commander.id].injury = 0;
    state.generals[strongest.commander.id].injury = 100;

    const source = Object.values(state.cities).find((city) => city.owner === state.playerFaction
      && CITIES.find((definition) => definition.id === city.id)?.neighbors.some((neighborId) => {
        const owner = state.cities[neighborId].owner;
        return owner !== null && owner !== state.playerFaction;
      }));
    expect(source).toBeTruthy();
    const sourceDefinition = CITIES.find((definition) => definition.id === source!.id)!;
    const targetId = sourceDefinition.neighbors.find((neighborId) => {
      const owner = state.cities[neighborId].owner;
      return owner !== null && owner !== state.playerFaction;
    })!;
    for (const city of Object.values(state.cities).filter((candidate) => candidate.owner === state.playerFaction)) city.troops = 0;
    source!.troops = 10000;
    for (const neighborId of sourceDefinition.neighbors) {
      if (neighborId !== targetId) state.cities[neighborId].troops = 100000;
    }
    state.cities[targetId].troops = 100;
    state.cities[targetId].fort = 0;
    const defender = state.cities[targetId].owner!;
    state.factions[state.playerFaction].treaties[defender] = [];
    state.factions[defender].treaties[state.playerFaction] = [];

    const plan = buildAutomationPlan(state, {
      ...DEFAULT_AUTOMATION_OPTIONS,
      turns: 1,
      governors: false,
      research: false,
      recruitGenerals: false,
      construction: false,
      recruitTroops: false, reinforceFronts: false,
      diplomacy: false,
      expansion: true,
      expansionRisk: 'balanced',
    });
    const attack = plan.commands.find((command) => command.type === 'START_ATTACK');

    expect(attack).toMatchObject({
      type: 'START_ATTACK',
      commanderId: healthyRunnerUp.commander.id,
      fromId: source!.id,
      toId: targetId,
    });
  });

  it('plans patrol for low-order cities and stratagems against strong enemy cities when enabled', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 741);
    state.factions['cao-wei'].gold = 3000;
    state.cities.luoyang.order = 42;
    const planPatrol = buildAutomationPlan(state, {
      ...DEFAULT_AUTOMATION_OPTIONS,
      turns: 1,
      governors: false, patrolLowOrder: true, research: false, recruitGenerals: false,
      construction: false, recruitTroops: false, reinforceFronts: false, diplomacy: false,
      useStratagems: false, expansion: false,
    });
    expect(planPatrol.commands[0]).toEqual({ type: 'PATROL_CITY', cityId: 'luoyang' });

    const stratState = createGameState('three-kingdoms-214', 'cao-wei', 742);
    stratState.factions['cao-wei'].gold = 3000;
    stratState.factions['cao-wei'].technology.administration = 3;
    stratState.cities.xuchang.owner = 'cao-wei';
    stratState.cities.wan.owner = 'shu-han';
    stratState.cities.wan.troops = 5000;
    stratState.cities.wan.fort = 4;
    const planStrat = buildAutomationPlan(stratState, {
      ...DEFAULT_AUTOMATION_OPTIONS,
      turns: 1,
      governors: false, patrolLowOrder: false, research: false, recruitGenerals: false,
      construction: false, recruitTroops: false, reinforceFronts: false, diplomacy: false,
      useStratagems: true, expansion: false,
    });
    expect(planStrat.commands.some((command) => command.type === 'STRATAGEM')).toBe(true);

    const pukState = createGameState('three-kingdoms-214', 'cao-wei', 743);
    pukState.factions['cao-wei'].gold = 4000;
    pukState.factions['cao-wei'].technology = { logistics: 2, warfare: 2, administration: 2 };
    pukState.cities.xuchang.owner = 'cao-wei';
    pukState.cities.xuchang.buildings.farm = 3;
    pukState.cities.xuchang.specialty = undefined;
    const planPuk = buildAutomationPlan(pukState, {
      ...DEFAULT_AUTOMATION_OPTIONS,
      turns: 1,
      governors: false, patrolLowOrder: false, research: true, recruitGenerals: false,
      construction: true, recruitTroops: false, reinforceFronts: false, diplomacy: false,
      useStratagems: false, developSpecialties: true, expansion: false,
    });
    expect(planPuk.commands.some((command) => command.type === 'ABSORB_CITY_FACILITY')).toBe(true);
    expect(planPuk.commands.some((command) => command.type === 'RESEARCH_PUK_TRAIT')).toBe(true);
  });

  it('auto-promotes imperial rank, bestows treasury relics, and pairs vice-commanders when developSpecialties is enabled', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 2003);
    state.factions['cao-wei'].renown = 220;
    state.factions['cao-wei'].treasury = ['qinglong'];
    state.cities.xuchang.troops = 18000;
    state.cities.wan.owner = 'shu-han';
    state.cities.wan.troops = 100;
    state.cities.wan.fort = 0;
    state.factions['cao-wei'].treaties['shu-han'] = [];
    state.factions['shu-han'].treaties['cao-wei'] = [];

    const plan = buildAutomationPlan(state, {
      ...DEFAULT_AUTOMATION_OPTIONS,
      turns: 1,
      governors: false,
      patrolLowOrder: false,
      research: false,
      recruitGenerals: false,
      construction: false,
      recruitTroops: false,
      reinforceFronts: false,
      diplomacy: false,
      useStratagems: false,
      developSpecialties: true,
      expansion: true,
      expansionRisk: 'balanced',
    });

    expect(plan.commands.some((command) => command.type === 'PROMOTE_RANK')).toBe(true);
    expect(plan.commands.some((command) => command.type === 'BESTOW_TREASURE' && command.treasureId === 'qinglong')).toBe(true);
    const attack = plan.commands.find((command): command is Extract<GameCommand, { type: 'START_ATTACK' }> => command.type === 'START_ATTACK');
    expect(attack).toBeDefined();
    expect(attack!.lieutenantId).toBeTruthy();
    expect(attack!.lieutenantId).not.toBe(attack!.commanderId);
  });
});
