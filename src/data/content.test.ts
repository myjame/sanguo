import { describe, expect, it } from 'vitest';
import {
  CITIES, FACTIONS, FACTION_IDS, GENERAL_TRAIT_DESCRIPTIONS, GENERALS, SCENARIOS,
  getGeneralRoster, getGeneralTraitEffects, getScenarioLeader, isCanonicalGeneral,
} from './content';
import { DEFAULT_HISTORICAL_EVENT_PROFILE, HISTORICAL_EVENT_PROFILES_BY_TITLE } from './historical-events';

describe('world and scenario content', () => {
  it('contains the planned breadth of cities, factions, named generals and scenarios', () => {
    expect(CITIES).toHaveLength(42);
    expect(FACTIONS).toHaveLength(14);
    expect(GENERALS.length).toBeGreaterThanOrEqual(160);
    expect(new Set(GENERALS.map((general) => general.name)).size).toBeGreaterThanOrEqual(160);
    expect(SCENARIOS).toHaveLength(6);
  });

  it('uses unique ids and references only existing map nodes', () => {
    const cityIds = new Set(CITIES.map((city) => city.id));
    const generalIds = new Set(GENERALS.map((general) => general.id));
    expect(cityIds.size).toBe(CITIES.length);
    expect(generalIds.size).toBe(GENERALS.length);
    for (const city of CITIES) {
      expect(city.x).toBeGreaterThanOrEqual(0);
      expect(city.x).toBeLessThanOrEqual(100);
      expect(city.y).toBeGreaterThanOrEqual(0);
      expect(city.y).toBeLessThanOrEqual(100);
      expect(new Set(city.neighbors).size).toBe(city.neighbors.length);
      for (const neighborId of city.neighbors) {
        const neighbor = CITIES.find((item) => item.id === neighborId);
        expect(neighbor, `${city.name} has unknown neighbor ${neighborId}`).toBeDefined();
        expect(neighbor!.neighbors).toContain(city.id);
      }
    }

    const reached = new Set<string>();
    const frontier = [CITIES[0].id];
    while (frontier.length) {
      const currentId = frontier.pop()!;
      if (reached.has(currentId)) continue;
      reached.add(currentId);
      frontier.push(...CITIES.find((city) => city.id === currentId)!.neighbors);
    }
    expect(reached.size).toBe(CITIES.length);
  });

  it('keeps every scenario internally consistent, playable, and connected', () => {
    const factionIds = new Set<string>(FACTION_IDS);
    const cityIds = new Set(CITIES.map((city) => city.id));
    for (const scenario of SCENARIOS) {
      expect(scenario.activeFactions.length).toBeGreaterThanOrEqual(3);
      expect(new Set(scenario.activeFactions).size).toBe(scenario.activeFactions.length);
      for (const faction of scenario.activeFactions) expect(factionIds.has(faction)).toBe(true);
      const usedCities = new Set<string>();
      for (const [faction, holdings] of Object.entries(scenario.holdings)) {
        expect(factionIds.has(faction)).toBe(true);
        expect(scenario.activeFactions).toContain(faction);
        for (const cityId of holdings ?? []) {
          expect(cityIds.has(cityId), `${scenario.id} has unknown city ${cityId}`).toBe(true);
          expect(usedCities.has(cityId), `${scenario.id} assigns ${cityId} twice`).toBe(false);
          usedCities.add(cityId);
        }
      }
      expect(scenario.requiredVictoryCities.length).toBeGreaterThanOrEqual(2);
      expect(scenario.requiredVictoryCities.length).toBeLessThanOrEqual(4);
      expect(new Set(scenario.requiredVictoryCities).size).toBe(scenario.requiredVictoryCities.length);
      for (const cityId of scenario.requiredVictoryCities) {
        expect(cityIds.has(cityId), `${scenario.id} has unknown victory city ${cityId}`).toBe(true);
      }
      for (const faction of scenario.activeFactions) {
        const startingCities = new Set(scenario.holdings[faction] ?? []);
        expect(scenario.requiredVictoryCities.every((cityId) => startingCities.has(cityId)),
          `${scenario.id} gives ${faction} an already-completed objective`).toBe(false);
      }
      for (const faction of scenario.activeFactions) expect(scenario.holdings[faction]?.length ?? 0).toBeGreaterThan(0);
      expect(scenario.startingGold).toBeGreaterThan(0);
      expect(scenario.startingFood).toBeGreaterThan(0);
      expect(scenario.startingTroops).toBeGreaterThan(0);
    }
  });

  it('preserves the first roster entry as canonical for each shared historical name', () => {
    const firstByName = new Map<string, string>();
    for (const general of GENERALS) {
      const canonicalId = firstByName.get(general.name);
      expect(isCanonicalGeneral(general)).toBe(canonicalId === undefined);
      if (canonicalId === undefined) firstByName.set(general.name, general.id);
    }
  });

  it('gives every scenario event a themed description, three choices, and a distinct effect profile', () => {
    const titles = [...new Set(SCENARIOS.flatMap((scenario) => scenario.historicalEvents))];
    expect(titles).toHaveLength(17);
    expect(Object.keys(HISTORICAL_EVENT_PROFILES_BY_TITLE).sort()).toEqual(titles.sort());
    expect(new Set(Object.values(HISTORICAL_EVENT_PROFILES_BY_TITLE).map((profile) => profile.id)).size).toBe(17);

    for (const title of titles) {
      const profile = HISTORICAL_EVENT_PROFILES_BY_TITLE[title];
      expect(profile.description.length, title).toBeGreaterThan(20);
      expect(profile.choices.map((choice) => choice.id), title).toEqual(['relief', 'mobilize', 'diplomacy']);
      expect(profile.choices.every((choice) => choice.label.length > 0 && choice.description.length > 0), title).toBe(true);
      expect(profile.effects.relief, `${title} relief`).not.toEqual(DEFAULT_HISTORICAL_EVENT_PROFILE.effects.relief);
      expect(profile.effects.mobilize, `${title} mobilize`).not.toEqual(DEFAULT_HISTORICAL_EVENT_PROFILE.effects.mobilize);
      expect(profile.effects.diplomacy, `${title} diplomacy`).not.toEqual(DEFAULT_HISTORICAL_EVENT_PROFILE.effects.diplomacy);
    }
  });

  it('gives each starting faction a living scenario leader without duplicate historical aliases', () => {
    for (const scenario of SCENARIOS) {
      for (const faction of scenario.activeFactions) {
        const leader = getScenarioLeader(scenario, faction);
        expect(leader, `${scenario.id} ${faction} has no leader`).toBeDefined();
        expect(leader!.born).toBeLessThanOrEqual(scenario.year);
        expect(leader!.died).toBeGreaterThanOrEqual(scenario.year);
        expect(getGeneralRoster(faction, scenario.year, scenario)[0]?.id).toBe(leader!.id);
      }
    }

    const coalition = SCENARIOS.find((scenario) => scenario.id === 'dong-zhuo-190')!;
    expect(getScenarioLeader(coalition, 'sun-wu')?.name).toBe('孙策');
    const yiling = SCENARIOS.find((scenario) => scenario.id === 'yiling-221')!;
    expect(yiling.year).toBe(221);
    expect(getScenarioLeader(yiling, 'cao-wei')?.name).toBe('曹丕');
    expect(getScenarioLeader(yiling, 'shu-han')?.name).toBe('刘备');
    expect(getScenarioLeader(yiling, 'sun-wu')?.name).toBe('孙权');
    expect(yiling.objective).toContain('江陵');
    expect(yiling.requiredVictoryCities).toEqual(['yongan', 'jiangling', 'xiangyang']);
    expect(new Set(Object.values(yiling.holdings).flat()).size).toBe(CITIES.length);
    const names = GENERALS.filter(isCanonicalGeneral).map((general) => general.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('defines a visible gameplay effect for every general trait', () => {
    const traits = new Set(GENERALS.flatMap((general) => general.traits));
    for (const trait of traits) {
      expect(GENERAL_TRAIT_DESCRIPTIONS[trait], `${trait} needs a player-facing explanation`).toBeTruthy();
      expect(Object.values(getGeneralTraitEffects([trait])).some((effect) => effect > 0), `${trait} needs a gameplay effect`).toBe(true);
    }
    expect(getGeneralTraitEffects(['骁勇', '坚毅'])).toMatchObject({ battlePowerBonus: 0.08, moraleLossReduction: 0.15 });
    expect(getGeneralTraitEffects(['勤政', '仁厚'])).toMatchObject({ governanceBonus: 0.08, orderRecovery: 0.5, cityMoraleRecovery: 0.5 });
  });
});
