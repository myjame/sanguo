import { describe, expect, it } from 'vitest';
import { CITIES, FACTIONS, SCENARIOS } from '../data/content';
import { filterCityOverview, getCityOverview, type CityOverviewEntry, type CityOverviewOptions } from './city-overview';
import { createGameState, getCityIncome } from './engine';

const defaultOptions: CityOverviewOptions = { query: '', filter: 'all', sort: 'name' };

describe('city overview data', () => {
  it('uses live ownership, income and scenario objectives without changing the campaign', () => {
    const state = createGameState('yiling-221', 'cao-wei', 942);
    state.cities.xiangyang.order = 40;
    state.cities.xiangyang.buildings.market = 2;
    const original = structuredClone(state);
    const entries = getCityOverview(state);
    const xiangyang = entries.find((entry) => entry.id === 'xiangyang')!;
    const income = getCityIncome(state, xiangyang.id);

    expect(entries.map((entry) => entry.id)).toEqual(CITIES.map((city) => city.id));
    expect(xiangyang).toMatchObject({
      name: '襄阳', owner: 'cao-wei', isOwned: true, order: 40, isObjective: true,
      goldIncome: income.gold, foodIncome: income.food,
    });
    expect(entries.filter((entry) => entry.isObjective).map((entry) => entry.id).sort())
      .toEqual([...SCENARIOS.find((scenario) => scenario.id === state.scenarioId)!.requiredVictoryCities].sort());
    expect(state).toEqual(original);
  });

  it('counts hostile neighbors while excluding treaties and neutral cities from defensive frontiers', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 943);
    state.cities.wan.owner = state.playerFaction;
    state.cities.xiangyang.owner = 'shu-han';
    state.cities.shangyong.owner = 'zhang-lu';
    state.cities.runan.owner = null;
    let wan = getCityOverview(state).find((entry) => entry.id === 'wan')!;
    expect(wan.hostileNeighbors).toBe(2);
    expect(wan.isFrontier).toBe(true);

    state.factions[state.playerFaction].treaties['shu-han'] = ['alliance'];
    state.factions['shu-han'].treaties[state.playerFaction] = ['alliance'];
    wan = getCityOverview(state).find((entry) => entry.id === 'wan')!;
    expect(wan.hostileNeighbors).toBe(1);
    state.factions[state.playerFaction].treaties['zhang-lu'] = ['ceasefire'];
    state.factions['zhang-lu'].treaties[state.playerFaction] = ['ceasefire'];
    wan = getCityOverview(state).find((entry) => entry.id === 'wan')!;
    expect(wan.hostileNeighbors).toBe(0);
    expect(wan.isFrontier).toBe(false);
  });

  it('searches names, regions, factions and neutral ownership and combines ownership filters', () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 944);
    state.cities.beiping.order = 59;
    state.cities.ji.order = 60;
    state.cities.xiangyang.order = 10;
    state.cities.changan.owner = null;
    const entries = getCityOverview(state);
    const find = (options: Partial<CityOverviewOptions>) => filterCityOverview(entries, { ...defaultOptions, ...options });

    expect(find({ query: '  北平 ' }).map((entry) => entry.id)).toEqual(['beiping']);
    expect(find({ query: '幽州' }).every((entry) => entry.region === '幽州')).toBe(true);
    const caoWeiName = FACTIONS.find((faction) => faction.id === state.playerFaction)!.name;
    expect(find({ query: caoWeiName }).every((entry) => entry.isOwned)).toBe(true);
    expect(find({ query: '中立' }).map((entry) => entry.id)).toEqual(['changan']);
    expect(find({ filter: 'low-order' }).map((entry) => entry.id)).toEqual(['beiping']);
    expect(find({ filter: 'owned' }).every((entry) => entry.isOwned)).toBe(true);
    expect(find({ filter: 'foreign' }).every((entry) => !entry.isOwned)).toBe(true);
    expect(find({ filter: 'frontier' }).every((entry) => entry.isOwned && entry.hostileNeighbors > 0)).toBe(true);
    expect(find({ query: '并不存在的城' })).toEqual([]);
    expect(entries.find((entry) => entry.id === 'changan')).toMatchObject({ goldIncome: 0, foodIncome: 0 });
  });

  it('sorts live numeric values in each direction and preserves original order for ties', () => {
    const entries = getCityOverview(createGameState('three-kingdoms-214', 'cao-wei', 945)).slice(0, 3);
    const values: CityOverviewEntry[] = entries.map((entry, index) => ({
      ...entry, troops: [100, 300, 200][index], order: [70, 30, 50][index],
      goldIncome: [10, 20, 30][index], foodIncome: [30, 10, 20][index],
    }));
    const original = structuredClone(values);
    const sortedIds = (sort: CityOverviewOptions['sort']) => filterCityOverview(values, { ...defaultOptions, sort }).map((entry) => entry.id);
    expect(sortedIds('name')).toEqual(values.map((entry) => entry.id));
    expect(sortedIds('troops-desc')).toEqual([values[1].id, values[2].id, values[0].id]);
    expect(sortedIds('order-asc')).toEqual([values[1].id, values[2].id, values[0].id]);
    expect(sortedIds('gold-desc')).toEqual([values[2].id, values[1].id, values[0].id]);
    expect(sortedIds('food-desc')).toEqual([values[0].id, values[2].id, values[1].id]);
    const tied = values.map((entry) => ({ ...entry, troops: 100 }));
    expect(filterCityOverview(tied, { ...defaultOptions, sort: 'troops-desc' }).map((entry) => entry.id))
      .toEqual(values.map((entry) => entry.id));
    expect(values).toEqual(original);
  });
});
