import { CITIES, FACTIONS, type FactionId } from '../data/content';
import { getCityIncome, getScenarioObjectiveProgress, isTreatyProtected } from './engine';
import type { GameState } from './types';

export interface CityOverviewEntry {
  id: string;
  name: string;
  region: string;
  owner: FactionId | null;
  troops: number;
  order: number;
  fort: number;
  goldIncome: number;
  foodIncome: number;
  isOwned: boolean;
  hostileNeighbors: number;
  isFrontier: boolean;
  isObjective: boolean;
}

export type CityOverviewFilter = 'all' | 'owned' | 'frontier' | 'low-order' | 'foreign';
export type CityOverviewSort = 'name' | 'troops-desc' | 'order-asc' | 'gold-desc' | 'food-desc';

export interface CityOverviewOptions {
  query: string;
  filter: CityOverviewFilter;
  sort: CityOverviewSort;
}

const FACTION_NAMES = new Map(FACTIONS.map((faction) => [faction.id, faction.name]));

export function getCityOverview(state: GameState): CityOverviewEntry[] {
  const objectiveIds = new Set(getScenarioObjectiveProgress(state).requiredCityIds);
  return CITIES.map((definition) => {
    const city = state.cities[definition.id];
    const income = getCityIncome(state, city.id);
    const isOwned = city.owner === state.playerFaction;
    const hostileNeighbors = definition.neighbors.filter((cityId) => {
      const owner = state.cities[cityId].owner;
      return owner !== null && owner !== state.playerFaction
        && !isTreatyProtected(state, state.playerFaction, owner);
    }).length;
    return {
      id: city.id,
      name: definition.name,
      region: definition.region,
      owner: city.owner,
      troops: city.troops,
      order: city.order,
      fort: city.fort,
      goldIncome: income.gold,
      foodIncome: income.food,
      isOwned,
      hostileNeighbors,
      isFrontier: isOwned && hostileNeighbors > 0,
      isObjective: objectiveIds.has(city.id),
    };
  });
}

export function filterCityOverview(entries: readonly CityOverviewEntry[], options: CityOverviewOptions): CityOverviewEntry[] {
  const query = options.query.trim().toLocaleLowerCase('zh-CN');
  const visible = entries.filter((entry) => {
    if (options.filter === 'owned' && !entry.isOwned) return false;
    if (options.filter === 'foreign' && entry.isOwned) return false;
    if (options.filter === 'frontier' && !entry.isFrontier) return false;
    if (options.filter === 'low-order' && (!entry.isOwned || entry.order >= 60)) return false;
    const ownerName = entry.owner ? FACTION_NAMES.get(entry.owner) ?? '' : '中立';
    return !query || `${entry.name} ${entry.region} ${ownerName}`.toLocaleLowerCase('zh-CN').includes(query);
  });
  return visible.sort((a, b) => {
    if (options.sort === 'troops-desc') return b.troops - a.troops;
    if (options.sort === 'order-asc') return a.order - b.order;
    if (options.sort === 'gold-desc') return b.goldIncome - a.goldIncome;
    if (options.sort === 'food-desc') return b.foodIncome - a.foodIncome;
    return 0;
  });
}
