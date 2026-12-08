import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CITIES, GENERAL_BY_ID } from '../data/content';
import { HISTORICAL_EVENT_PROFILES_BY_TITLE } from '../data/historical-events';
import { createGameState, executeCommand } from './engine';
import { deleteSave, exportSave, listSaves, loadGame, parseImportedSave, saveGame, validateSave, type SaveSlot } from './storage';

const makeSave = () => createGameState('three-kingdoms-214', 'cao-wei', 31415);

function makeBattleSave() {
  const state = createGameState('three-kingdoms-214', 'sun-wu', 31415);
  state.cities.lujiang.troops = 1000;
  const result = executeCommand(state, {
    type: 'START_ATTACK', fromId: 'lujiang', toId: 'shouchun', amount: 300,
    commanderId: state.factions[state.playerFaction].roster[0],
  });
  if (result.error) throw new Error(result.error);
  return result.state;
}

function openSaveDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('qunxiong-zhi-saves', 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('saves')) request.result.createObjectStore('saves', { keyPath: 'slot' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function writeIndexedRecord(slot: SaveSlot, state: ReturnType<typeof makeSave>, updatedAt: number) {
  const database = await openSaveDatabase();
  try {
    const transaction = database.transaction('saves', 'readwrite');
    const completed = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
    transaction.objectStore('saves').put({ slot, updatedAt, state });
    await completed;
  } finally {
    database.close();
  }
}

async function readIndexedRecord(slot: SaveSlot) {
  const database = await openSaveDatabase();
  try {
    const transaction = database.transaction('saves', 'readonly');
    const request = transaction.objectStore('saves').get(slot);
    return await new Promise<{ slot: SaveSlot; updatedAt: number; state: ReturnType<typeof makeSave> } | undefined>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    database.close();
  }
}

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const slot of ['autosave', 'slot-1', 'slot-2', 'slot-3'] as const) await deleteSave(slot);
  localStorage.clear();
});

describe('versioned local saves', () => {
  it.each(['cities', 'factions', 'generals'] as const)('rejects an unknown %s entry before importing and traversing entity tables', (table) => {
    const state = makeSave();
    (state[table] as Record<string, unknown>)['not-in-content'] = null;

    expect(validateSave(state)).toBe(false);
    expect(() => parseImportedSave(exportSave(state))).toThrow(/无效/);
  });

  it('round-trips all canonical entities and continues the loaded campaign', async () => {
    const state = makeSave();
    await saveGame(state, 'slot-3');
    const loaded = await loadGame('slot-3');

    expect(loaded).toEqual(state);
    expect(Object.keys(loaded!.cities)).toEqual(Object.keys(state.cities));
    expect(Object.keys(loaded!.factions)).toEqual(Object.keys(state.factions));
    expect(Object.keys(loaded!.generals)).toEqual(Object.keys(state.generals));
    const advanced = executeCommand(loaded!, { type: 'END_TURN' });
    expect(advanced.error).toBeUndefined();
    expect(advanced.state.turn).toBe(state.turn + 1);
    expect(validateSave(advanced.state)).toBe(true);
  });

  it('continues to load both the versioned envelope and legacy raw V1 state', () => {
    const state = makeSave();
    expect(parseImportedSave(exportSave(state))).toEqual(state);
    expect(parseImportedSave(JSON.stringify({ version: 1, state }))).toEqual(state);
    expect(parseImportedSave(JSON.stringify(state))).toEqual(state);
  });

  it('rejects incomplete city, faction and selected-city data before loading', () => {
    const state = makeSave();
    const cityId = state.selectedCityId;
    const city = state.cities[cityId];
    const faction = state.factions[state.playerFaction];
    const missingBuilding = structuredClone(state);
    missingBuilding.cities[cityId].buildings = { farm: 1 } as typeof city.buildings;
    const missingTech = structuredClone(state);
    missingTech.factions[state.playerFaction].technology = {} as typeof faction.technology;
    const missingSelection = { ...state, selectedCityId: 'missing-city' };

    expect(validateSave(state)).toBe(true);
    expect(validateSave(missingBuilding)).toBe(false);
    expect(validateSave(missingTech)).toBe(false);
    expect(validateSave(missingSelection)).toBe(false);
    expect(() => parseImportedSave(JSON.stringify(missingBuilding))).toThrow(/无效/);
  });

  it('rejects imported city values that exceed playable bounds', () => {
    const initial = makeSave();
    const cityId = initial.selectedCityId;
    const invalidStates = [
      { description: 'fractional troop count', mutate: (state: typeof initial) => { state.cities[cityId].troops = 100.5; } },
      { description: 'morale over 100', mutate: (state: typeof initial) => { state.cities[cityId].morale = 101; } },
      { description: 'negative order', mutate: (state: typeof initial) => { state.cities[cityId].order = -1; } },
      { description: 'order over 100', mutate: (state: typeof initial) => { state.cities[cityId].order = 101; } },
      { description: 'prosperity under 10', mutate: (state: typeof initial) => { state.cities[cityId].prosperity = 9; } },
      { description: 'overflowing prosperity', mutate: (state: typeof initial) => { state.cities[cityId].prosperity = 1e308; } },
      { description: 'fractional development', mutate: (state: typeof initial) => { state.cities[cityId].development = 6.5; } },
      { description: 'development over 6', mutate: (state: typeof initial) => { state.cities[cityId].development = 7; } },
      { description: 'fort over 7', mutate: (state: typeof initial) => { state.cities[cityId].fort = 8; } },
      { description: 'building level over 3', mutate: (state: typeof initial) => { state.cities[cityId].buildings.market = 4; } },
    ];

    for (const { description, mutate } of invalidStates) {
      const invalid = structuredClone(initial);
      mutate(invalid);
      expect(validateSave(invalid), description).toBe(false);
      expect(() => parseImportedSave(exportSave(invalid)), description).toThrow(/无效/);
    }
  });

  it('preserves safe integer resources and troop counts above cheat limits', () => {
    const state = makeSave();
    state.factions[state.playerFaction].gold = 10_500_000;
    state.factions[state.playerFaction].food = 10_500_000;
    state.cities[state.selectedCityId].troops = 10_500_000;

    expect(validateSave(state)).toBe(true);
    expect(parseImportedSave(exportSave(state))).toEqual(state);
  });

  it('rejects counters and officer values outside safe game ranges', () => {
    const initial = makeSave();
    const invalidStates = [
      { description: 'unsafe turn counter', mutate: (state: typeof initial) => { state.turn = Number.MAX_SAFE_INTEGER + 1; } },
      { description: 'year that cannot advance', mutate: (state: typeof initial) => { state.year = Number.MAX_SAFE_INTEGER; } },
      { description: 'event index beyond the scenario', mutate: (state: typeof initial) => { state.eventIndex = 999; } },
      { description: 'unsafe gold balance', mutate: (state: typeof initial) => { state.factions[state.playerFaction].gold = 1e308; } },
      { description: 'relation outside -100 to 100', mutate: (state: typeof initial) => { state.factions[state.playerFaction].relations['sun-wu'] = 101; } },
      { description: 'loyalty over 100', mutate: (state: typeof initial) => { state.generals[state.factions[state.playerFaction].roster[0]].loyalty = 101; } },
      { description: 'negative injury', mutate: (state: typeof initial) => { state.generals[state.factions[state.playerFaction].roster[0]].injury = -1; } },
      { description: 'log entry from a future turn', mutate: (state: typeof initial) => { state.log[0].turn = state.turn + 1; } },
    ];

    for (const { description, mutate } of invalidStates) {
      const invalid = structuredClone(initial);
      mutate(invalid);
      expect(validateSave(invalid), description).toBe(false);
      expect(() => parseImportedSave(exportSave(invalid)), description).toThrow(/无效/);
    }
  });

  it('rejects unknown governors and inconsistent city-officer appointments before importing', () => {
    const initial = makeSave();
    const cityId = initial.selectedCityId;
    const governorId = initial.factions[initial.playerFaction].roster[0];
    const appointed = executeCommand(initial, { type: 'APPOINT_GOVERNOR', cityId, generalId: governorId }).state;
    expect(validateSave(appointed)).toBe(true);

    const unknown = structuredClone(initial);
    unknown.cities[cityId].governorId = 'missing-governor';
    const missingCityLink = structuredClone(appointed);
    missingCityLink.generals[governorId].governorCityId = null;
    const missingOfficerLink = structuredClone(appointed);
    missingOfficerLink.cities[cityId].governorId = null;
    const unknownCity = structuredClone(appointed);
    unknownCity.generals[governorId].governorCityId = 'missing-city';
    const foreignCity = structuredClone(appointed);
    foreignCity.cities[cityId].owner = 'sun-wu';
    const dead = structuredClone(appointed);
    dead.generals[governorId].alive = false;
    const captured = structuredClone(appointed);
    captured.generals[governorId].capturedBy = 'sun-wu';
    const duplicateAppointment = structuredClone(appointed);
    duplicateAppointment.cities.ji.governorId = governorId;

    for (const invalid of [unknown, missingCityLink, missingOfficerLink, unknownCity, foreignCity, dead, captured, duplicateAppointment]) {
      expect(validateSave(invalid)).toBe(false);
      expect(() => parseImportedSave(exportSave(invalid))).toThrow(/无效/);
    }
  });

  it('round-trips real appointments and dismissals in legacy V1 saves', () => {
    const initial = makeSave();
    const cityId = initial.selectedCityId;
    const governorId = initial.factions[initial.playerFaction].roster[0];
    const appointed = executeCommand(initial, { type: 'APPOINT_GOVERNOR', cityId, generalId: governorId });
    expect(appointed.error).toBeUndefined();
    const legacy = structuredClone(appointed.state);
    delete legacy.campaignEffects;
    for (const city of Object.values(legacy.cities)) delete (city as Partial<typeof city>).siege;
    const loaded = parseImportedSave(exportSave(legacy));
    expect(loaded.cities[cityId].governorId).toBe(governorId);
    expect(loaded.generals[governorId].governorCityId).toBe(cityId);

    const dismissed = executeCommand(loaded, { type: 'APPOINT_GOVERNOR', cityId, generalId: null });
    expect(dismissed.error).toBeUndefined();
    expect(dismissed.state.cities[cityId].governorId).toBeNull();
    expect(dismissed.state.generals[governorId].governorCityId).toBeNull();
    expect(parseImportedSave(exportSave(dismissed.state))).toEqual(dismissed.state);
  });

  it('keeps governor references valid when battle victory and annual mortality remove appointments', () => {
    let state = createGameState('three-kingdoms-214', 'sun-wu', 31415);
    const attackerId = state.factions['sun-wu'].roster[0];
    state = executeCommand(state, { type: 'APPOINT_GOVERNOR', cityId: 'lujiang', generalId: attackerId }).state;
    state.playerFaction = 'cao-wei';
    const defenderId = state.factions['cao-wei'].roster[0];
    state = executeCommand(state, { type: 'APPOINT_GOVERNOR', cityId: 'shouchun', generalId: defenderId }).state;
    state.playerFaction = 'sun-wu';
    state.cities.lujiang.troops = 5000;
    state.cities.shouchun.troops = 100;
    const begun = executeCommand(state, {
      type: 'START_ATTACK', fromId: 'lujiang', toId: 'shouchun', amount: 3000, commanderId: attackerId,
    });
    expect(begun.error).toBeUndefined();
    expect(validateSave(begun.state)).toBe(true);
    begun.state.battle!.defender.troops = 1;
    begun.state.battle!.defender.morale = 14;
    begun.state.battle!.paused = false;
    const won = executeCommand(begun.state, { type: 'BATTLE_TICK' });
    expect(won.state.cities.shouchun.owner).toBe('sun-wu');
    expect(won.state.generals[attackerId].governorCityId).toBeNull();
    expect(won.state.generals[defenderId].governorCityId).toBeNull();
    expect(won.state.cities.lujiang.governorId).toBeNull();
    expect(won.state.cities.shouchun.governorId).toBeNull();
    expect(parseImportedSave(exportSave(won.state))).toEqual(won.state);

    const initial = makeSave();
    const governorId = initial.factions[initial.playerFaction].roster[0];
    const appointed = executeCommand(initial, { type: 'APPOINT_GOVERNOR', cityId: initial.selectedCityId, generalId: governorId }).state;
    appointed.year = GENERAL_BY_ID[governorId].died - 1;
    appointed.season = 3;
    const aged = executeCommand(appointed, { type: 'END_TURN' });
    expect(aged.error).toBeUndefined();
    expect(aged.state.generals[governorId].alive).toBe(false);
    expect(aged.state.generals[governorId].governorCityId).toBeNull();
    expect(aged.state.cities[initial.selectedCityId].governorId).toBeNull();
    expect(parseImportedSave(exportSave(aged.state))).toEqual(aged.state);
  });

  it('continues to load older version-one saves that predate siege pressure', () => {
    const legacy = makeSave();
    for (const city of Object.values(legacy.cities)) delete (city as Partial<typeof city>).siege;

    expect(validateSave(legacy)).toBe(true);
    const loaded = parseImportedSave(exportSave(legacy));
    expect(Object.values(loaded.cities).every((city) => city.siege === 0)).toBe(true);
    expect(loaded.scenarioId).toBe(legacy.scenarioId);
  });

  it('migrates a version-one save without campaign effects', () => {
    const legacy = makeSave();
    delete legacy.campaignEffects;

    expect(validateSave(legacy)).toBe(true);
    const migrated = parseImportedSave(exportSave(legacy));
    expect(migrated.campaignEffects).toEqual([]);
    expect(legacy.campaignEffects).toBeUndefined();
  });

  it('rejects invalid persistent campaign effects', () => {
    const invalidAmount = makeSave();
    invalidAmount.campaignEffects = [{
      id: 'event-1:relief', sourceEventId: 'event-1', title: '粮道', description: '补给',
      factionId: invalidAmount.playerFaction, remainingSeasons: 2,
      kind: 'food-income', amount: Number.POSITIVE_INFINITY, cityIds: [],
    }];
    const invalidCity = makeSave();
    invalidCity.campaignEffects = [{
      id: 'event-1:fort', sourceEventId: 'event-1', title: '城防', description: '加固',
      factionId: invalidCity.playerFaction, remainingSeasons: 2,
      kind: 'defense-power', amount: 0.2, cityIds: ['missing-city'],
    }];

    expect(validateSave(invalidAmount)).toBe(false);
    expect(validateSave(invalidCity)).toBe(false);
  });

  it('rejects battle saves whose route or city ownership does not match the battle', () => {
    const initial = makeSave();
    const source = Object.values(initial.cities).find((city) => city.owner === initial.playerFaction
      && CITIES.find((definition) => definition.id === city.id)?.neighbors.some((neighborId) => initial.cities[neighborId].owner !== initial.playerFaction))!;
    const targetId = CITIES.find((definition) => definition.id === source.id)!.neighbors
      .find((neighborId) => initial.cities[neighborId].owner && initial.cities[neighborId].owner !== initial.playerFaction)!;
    source.troops = 1000;
    const commanderId = initial.factions[initial.playerFaction].roster[0];
    const begun = executeCommand(initial, {
      type: 'START_ATTACK', fromId: source.id, toId: targetId, amount: 300, commanderId,
    });
    expect(begun.error).toBeUndefined();
    expect(validateSave(begun.state)).toBe(true);

    const nonAdjacent = structuredClone(begun.state);
    nonAdjacent.battle!.targetCityId = CITIES.find((city) => city.id !== source.id && city.id !== targetId
      && !CITIES.find((candidate) => candidate.id === source.id)!.neighbors.includes(city.id))!.id;
    const wrongSourceOwner = structuredClone(begun.state);
    wrongSourceOwner.cities[source.id].owner = null;
    const wrongDefenderOwner = structuredClone(begun.state);
    const defender = wrongDefenderOwner.battle!.defender.faction;
    wrongDefenderOwner.battle!.defender.faction = defender === 'cao-wei' ? 'sun-wu' : 'cao-wei';
    const friendlyTarget = structuredClone(begun.state);
    friendlyTarget.cities[targetId].owner = initial.playerFaction;
    friendlyTarget.battle!.defender.faction = initial.playerFaction;

    expect(validateSave(nonAdjacent)).toBe(false);
    expect(validateSave(wrongSourceOwner)).toBe(false);
    expect(validateSave(wrongDefenderOwner)).toBe(false);
    expect(validateSave(friendlyTarget)).toBe(false);
  });

  it('rejects battle values that exceed combat limits', () => {
    const initial = makeBattleSave();
    const invalidStates = [
      { description: 'attacker morale over 100', mutate: (state: typeof initial) => { state.battle!.attacker.morale = 101; } },
      { description: 'fractional defender troops', mutate: (state: typeof initial) => { state.battle!.defender.troops = 1.5; } },
      { description: 'skill cooldown over 38', mutate: (state: typeof initial) => { state.battle!.attacker.skillCooldown = 39; } },
      { description: 'negative skill boost', mutate: (state: typeof initial) => { state.battle!.attacker.skillBoost = -0.1; } },
      { description: 'fractional original army', mutate: (state: typeof initial) => { state.battle!.originalAttacker = 300.5; } },
      { description: 'battle past its tick limit', mutate: (state: typeof initial) => { state.battle!.elapsedTicks = 181; } },
      { description: 'excess battle log entries', mutate: (state: typeof initial) => { state.battle!.logs = Array.from({ length: 9 }, () => '战报'); } },
    ];

    for (const { description, mutate } of invalidStates) {
      const invalid = structuredClone(initial);
      mutate(invalid);
      expect(validateSave(invalid), description).toBe(false);
      expect(() => parseImportedSave(exportSave(invalid)), description).toThrow(/无效/);
    }
  });

  it('rejects unknown or ineligible commanders before importing a battle save', () => {
    const battle = makeBattleSave();
    expect(validateSave(battle)).toBe(true);
    expect(battle.battle!.attacker.commanderId).not.toBe('');
    expect(battle.battle!.defender.commanderId).not.toBe('');

    for (const side of ['attacker', 'defender'] as const) {
      const unknown = structuredClone(battle);
      unknown.battle![side].commanderId = 'missing-commander';
      expect(validateSave(unknown)).toBe(false);
      expect(() => parseImportedSave(exportSave(unknown))).toThrow(/无效/);

      const wrongFaction = structuredClone(battle);
      wrongFaction.battle![side].commanderId = battle.battle![side === 'attacker' ? 'defender' : 'attacker'].commanderId;
      expect(validateSave(wrongFaction)).toBe(false);

      const dead = structuredClone(battle);
      dead.generals[dead.battle![side].commanderId].alive = false;
      expect(validateSave(dead)).toBe(false);

      const captured = structuredClone(battle);
      captured.generals[captured.battle![side].commanderId].capturedBy = side === 'attacker' ? 'cao-wei' : 'sun-wu';
      expect(validateSave(captured)).toBe(false);

      const missingSelection = structuredClone(battle);
      missingSelection.battle![side].commanderId = '';
      expect(validateSave(missingSelection)).toBe(false);
    }
  });

  it('loads and resolves deputy-led V1 battle saves when neither faction has an available commander', () => {
    const initial = makeBattleSave();
    const state = executeCommand(initial, { type: 'BATTLE_RETREAT' }).state;
    for (const factionId of ['sun-wu', 'cao-wei'] as const) {
      for (const officerId of state.factions[factionId].roster) {
        state.generals[officerId].alive = false;
      }
      state.factions[factionId].roster = [];
    }
    const begun = executeCommand(state, {
      type: 'START_ATTACK', fromId: 'lujiang', toId: 'shouchun', amount: 300, commanderId: '',
    });
    expect(begun.error).toBeUndefined();
    expect(begun.state.battle!.attacker.commanderId).toBe('');
    expect(begun.state.battle!.defender.commanderId).toBe('');
    delete begun.state.battle!.attacker.rallyCooldown;
    delete begun.state.battle!.defender.rallyCooldown;
    expect(validateSave(begun.state)).toBe(true);
    const loaded = parseImportedSave(exportSave(begun.state));
    const retreat = executeCommand(loaded, { type: 'BATTLE_RETREAT' });
    expect(retreat.error).toBeUndefined();
    expect(validateSave(retreat.state)).toBe(true);
    expect(retreat.state.phase).toBe('planning');
  });

  it('requires neutral defenders to use a deputy instead of a faction officer', () => {
    const state = makeBattleSave();
    state.cities.shouchun.owner = null;
    state.battle!.defender.faction = null;
    expect(validateSave(state)).toBe(false);
    state.battle!.defender.commanderId = '';
    expect(validateSave(state)).toBe(true);
  });

  it('requires reciprocal treaties and consistent officer rosters', () => {
    const state = makeSave();
    const unilateralTreaty = structuredClone(state);
    unilateralTreaty.factions['cao-wei'].treaties['sun-wu'] = ['ceasefire'];
    const reciprocalTreaty = structuredClone(unilateralTreaty);
    reciprocalTreaty.factions['sun-wu'].treaties['cao-wei'] = ['ceasefire'];
    const duplicateRoster = structuredClone(state);
    const officerId = duplicateRoster.factions[state.playerFaction].roster[0];
    duplicateRoster.factions['sun-wu'].roster.push(officerId);
    const missingOfficer = structuredClone(state);
    missingOfficer.factions[state.playerFaction].roster = missingOfficer.factions[state.playerFaction].roster.slice(1);

    expect(validateSave(state)).toBe(true);
    expect(validateSave(unilateralTreaty)).toBe(false);
    expect(validateSave(reciprocalTreaty)).toBe(true);
    expect(validateSave(duplicateRoster)).toBe(false);
    expect(validateSave(missingOfficer)).toBe(false);

    const selfTreaty = structuredClone(state);
    selfTreaty.factions['cao-wei'].treaties['cao-wei'] = ['alliance'];
    expect(validateSave(selfTreaty)).toBe(false);
  });

  it('validates pending historical choices while still allowing pre-event V1 states', () => {
    const legacy = makeSave();
    expect(validateSave(legacy)).toBe(true);
    const state = structuredClone(legacy);
    state.pendingEvent = {
      id: `${state.scenarioId}:${state.year}:1`,
      title: '汉中争夺',
      description: '天下有变，请选择方略。',
      year: state.year,
      choices: [
        { id: 'relief', label: '赈济屯粮', description: '增加粮草并安抚民心。' },
        { id: 'mobilize', label: '整军备战', description: '为己方城池增兵。' },
        { id: 'diplomacy', label: '修好诸侯', description: '改善各方关系。' },
      ],
    };
    expect(validateSave(state)).toBe(true);
    const malformed = structuredClone(state);
    malformed.pendingEvent!.choices.pop();
    const unknownProfile = structuredClone(state);
    unknownProfile.pendingEvent!.outcomeProfile = 'unrecognized' as unknown as NonNullable<typeof unknownProfile.pendingEvent>['outcomeProfile'];

    expect(validateSave(malformed)).toBe(false);
    expect(validateSave(unknownProfile)).toBe(false);
  });

  it('migrates a previously saved themed event while preserving older generic outcomes', () => {
    const profile = HISTORICAL_EVENT_PROFILES_BY_TITLE['乌巢粮仓'];
    const previouslyThemed = makeSave();
    previouslyThemed.pendingEvent = {
      id: `${previouslyThemed.scenarioId}:${previouslyThemed.year}:1`,
      title: '乌巢粮仓', description: profile.description, year: previouslyThemed.year,
      choices: structuredClone(profile.choices),
    };
    const migrated = parseImportedSave(exportSave(previouslyThemed));

    expect(migrated.pendingEvent?.outcomeProfile).toBe('ucha-granary');

    const olderGeneric = structuredClone(previouslyThemed);
    olderGeneric.pendingEvent!.description = '乌巢粮仓的局势传来新报。';
    olderGeneric.pendingEvent!.choices = [
      { id: 'relief', label: '赈济屯粮', description: '增加 300 粮草。' },
      { id: 'mobilize', label: '整军备战', description: '增兵 450 人。' },
      { id: 'diplomacy', label: '修好诸侯', description: '改善关系。' },
    ];
    const retained = parseImportedSave(exportSave(olderGeneric));

    expect(retained.pendingEvent?.outcomeProfile).toBeUndefined();
    expect(retained.pendingEvent?.choices[0].label).toBe('赈济屯粮');
    const oldEffect = executeCommand(retained, {
      type: 'HISTORICAL_EVENT_CHOICE', eventId: retained.pendingEvent!.id, choice: 'relief',
    });
    expect(oldEffect.state.factions[retained.playerFaction].food).toBe(retained.factions[retained.playerFaction].food + 300);
  });

  it('loads legacy events whose titles match inherited object keys', () => {
    const state = makeSave();
    state.pendingEvent = {
      id: `${state.scenarioId}:${state.year}:1`,
      title: 'toString',
      description: '天下有变，请选择方略。',
      year: state.year,
      choices: [
        { id: 'relief', label: '赈济屯粮', description: '增加粮草。' },
        { id: 'mobilize', label: '整军备战', description: '整备兵马。' },
        { id: 'diplomacy', label: '修好诸侯', description: '改善关系。' },
      ],
    };

    expect(parseImportedSave(exportSave(state)).pendingEvent?.outcomeProfile).toBeUndefined();
  });

  it('round-trips saves through IndexedDB, reports metadata and deletes the record', async () => {
    const state = makeSave();
    await saveGame(state, 'slot-2');

    expect(await readIndexedRecord('slot-2')).toEqual(expect.objectContaining({ slot: 'slot-2', state }));
    expect(localStorage.getItem('qunxiong-zhi:save:slot-2')).toBeNull();
    await expect(loadGame('slot-2')).resolves.toEqual(state);
    await expect(listSaves()).resolves.toContainEqual(expect.objectContaining({
      slot: 'slot-2', turn: state.turn, year: state.year, faction: state.playerFaction,
    }));

    await deleteSave('slot-2');
    await expect(readIndexedRecord('slot-2')).resolves.toBeUndefined();
    await expect(loadGame('slot-2')).resolves.toBeNull();
  });

  it('explicitly uses the localStorage fallback when IndexedDB is unavailable', async () => {
    const state = makeSave();
    const previousState = makeSave();
    const previousUpdatedAt = Date.now() + 60_000;
    localStorage.setItem('qunxiong-zhi:save:slot-3', JSON.stringify({
      slot: 'slot-3', updatedAt: previousUpdatedAt, state: previousState,
    }));
    vi.stubGlobal('indexedDB', undefined);

    await saveGame(state, 'slot-3');

    const fallback = JSON.parse(localStorage.getItem('qunxiong-zhi:save:slot-3') ?? 'null');
    expect(fallback).toEqual(expect.objectContaining({ slot: 'slot-3', state }));
    expect(fallback.updatedAt).toBeGreaterThan(previousUpdatedAt);
    await expect(loadGame('slot-3')).resolves.toEqual(state);
    await expect(listSaves()).resolves.toContainEqual(expect.objectContaining({ slot: 'slot-3', turn: state.turn }));

    await deleteSave('slot-3');
    expect(localStorage.getItem('qunxiong-zhi:save:slot-3')).toBeNull();
  });

  it('saves newer than both IndexedDB and fallback copies when the clock moves backward', async () => {
    const baseTime = Date.now();
    const attemptedSave = makeSave();
    attemptedSave.turn += 1;
    attemptedSave.factions[attemptedSave.playerFaction].gold += 10;

    const oldIndexed = makeSave();
    oldIndexed.turn += 2;
    const oldFallback = makeSave();
    oldFallback.turn += 3;
    oldFallback.factions[oldFallback.playerFaction].gold += 50;
    const oldIndexedTime = baseTime + 30_000;
    const oldFallbackTime = baseTime + 60_000;
    await writeIndexedRecord('slot-1', oldIndexed, oldIndexedTime);
    localStorage.setItem('qunxiong-zhi:save:slot-1', JSON.stringify({
      slot: 'slot-1', updatedAt: oldFallbackTime, state: oldFallback,
    }));

    await saveGame(attemptedSave, 'slot-1');

    const fallbackConflictResult = await readIndexedRecord('slot-1');
    expect(fallbackConflictResult?.state).toEqual(attemptedSave);
    expect(fallbackConflictResult?.updatedAt).toBeGreaterThan(oldFallbackTime);
    expect(fallbackConflictResult?.updatedAt).toBeGreaterThan(oldIndexedTime);
    expect(localStorage.getItem('qunxiong-zhi:save:slot-1')).toBeNull();
    await expect(loadGame('slot-1')).resolves.toEqual(attemptedSave);
    await expect(listSaves()).resolves.toContainEqual(expect.objectContaining({ slot: 'slot-1', turn: attemptedSave.turn }));

    const oldFallbackState = makeSave();
    oldFallbackState.turn += 4;
    const oldIndexedState = makeSave();
    oldIndexedState.turn += 5;
    oldIndexedState.factions[oldIndexedState.playerFaction].gold += 80;
    const fallbackTime = baseTime + 30_000;
    const indexedTime = baseTime + 60_000;
    await writeIndexedRecord('slot-2', oldIndexedState, indexedTime);
    localStorage.setItem('qunxiong-zhi:save:slot-2', JSON.stringify({
      slot: 'slot-2', updatedAt: fallbackTime, state: oldFallbackState,
    }));

    await saveGame(attemptedSave, 'slot-2');

    const indexedConflictResult = await readIndexedRecord('slot-2');
    expect(indexedConflictResult?.state).toEqual(attemptedSave);
    expect(indexedConflictResult?.updatedAt).toBeGreaterThan(indexedTime);
    expect(indexedConflictResult?.updatedAt).toBeGreaterThan(fallbackTime);
    expect(localStorage.getItem('qunxiong-zhi:save:slot-2')).toBeNull();
    await expect(loadGame('slot-2')).resolves.toEqual(attemptedSave);
    await expect(listSaves()).resolves.toContainEqual(expect.objectContaining({ slot: 'slot-2', turn: attemptedSave.turn }));
  });

  it('serializes same-slot concurrent saves with strictly increasing timestamps', async () => {
    const states = Array.from({ length: 6 }, (_, index) => {
      const state = makeSave();
      state.turn += index + 1;
      state.rngSeed += index + 1;
      state.factions[state.playerFaction].gold += (index + 1) * 10;
      return state;
    });
    const baseTime = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(baseTime);

    await Promise.all(states.map((state) => saveGame(state, 'slot-1')));

    const finalRecord = await readIndexedRecord('slot-1');
    expect(finalRecord?.updatedAt).toBe(baseTime + states.length - 1);
    expect(states).toContainEqual(finalRecord?.state);
    await expect(loadGame('slot-1')).resolves.toEqual(finalRecord?.state);
  });

  it('migrates an older raw fallback record keyed by its save slot', async () => {
    const state = makeSave();
    localStorage.setItem('qunxiong-zhi:save:slot-3', JSON.stringify(state));

    await expect(loadGame('slot-3')).resolves.toEqual(state);
    await expect(listSaves()).resolves.toContainEqual(expect.objectContaining({ slot: 'slot-3' }));
  });

  it('keeps malformed fallback bytes intact while ignoring them in the save list', async () => {
    localStorage.setItem('qunxiong-zhi:save:slot-1', '{bad json');

    await expect(loadGame('slot-1')).resolves.toBeNull();
    await expect(listSaves()).resolves.toEqual([]);
    expect(localStorage.getItem('qunxiong-zhi:save:slot-1')).toBe('{bad json');
  });

  it('uses a valid fallback and preserves both copies when IndexedDB contains a corrupt record', async () => {
    const validSave = makeSave();
    const corruptState = structuredClone(validSave);
    corruptState.cities['unknown-city' as keyof typeof corruptState.cities] = structuredClone(validSave.cities['luoyang']);
    await writeIndexedRecord('slot-2', corruptState, Date.now());
    localStorage.setItem('qunxiong-zhi:save:slot-2', JSON.stringify({
      slot: 'slot-2', updatedAt: Date.now() + 1000, state: validSave,
    }));

    await expect(loadGame('slot-2')).resolves.toEqual(validSave);
    expect((await readIndexedRecord('slot-2'))?.state).toEqual(corruptState);
    expect(localStorage.getItem('qunxiong-zhi:save:slot-2')).not.toBeNull();
  });

  it('reports a storage read failure without deleting the unreadable fallback', async () => {
    const validSave = makeSave();
    localStorage.setItem('qunxiong-zhi:save:slot-2', JSON.stringify({
      slot: 'slot-2', updatedAt: Date.now(), state: validSave,
    }));
    vi.stubGlobal('indexedDB', undefined);
    const removeItem = vi.spyOn(Storage.prototype, 'removeItem');
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('存储不可用'); });

    await expect(loadGame('slot-2')).rejects.toThrow('无法读取本地存档');
    expect(removeItem).not.toHaveBeenCalled();
  });

  it('reports malformed and oversized imported files in Chinese', () => {
    expect(() => parseImportedSave('{bad json')).toThrow('文件不是有效的 JSON 存档');
    expect(() => parseImportedSave(' '.repeat(8 * 1024 * 1024 + 1))).toThrow('存档文件过大');
  });

  it('rejects unknown save data and oversized text that would be retained or rendered', () => {
    const unknownTopLevel = Object.assign(makeSave(), { unrecognizedPayload: 'x'.repeat(1024 * 1024) });
    const unknownCityField = makeSave();
    Object.assign(unknownCityField.cities[unknownCityField.selectedCityId], { unrecognizedPayload: 'ignored' });
    const oversizedLog = makeSave();
    oversizedLog.log[0].text = 'x'.repeat(1025);

    for (const state of [unknownTopLevel, unknownCityField, oversizedLog]) {
      expect(validateSave(state)).toBe(false);
      expect(() => parseImportedSave(exportSave(state))).toThrow(/无效/);
    }
  });

  it('rejects unknown fields throughout nested save records', () => {
    const unknownBuilding = makeSave();
    Object.assign(unknownBuilding.cities[unknownBuilding.selectedCityId].buildings, { unrecognizedPayload: 'ignored' });
    const unknownFaction = makeSave();
    Object.assign(unknownFaction.factions[unknownFaction.playerFaction], { unrecognizedPayload: 'ignored' });
    const unknownTechnology = makeSave();
    Object.assign(unknownTechnology.factions[unknownTechnology.playerFaction].technology, { unrecognizedPayload: 'ignored' });
    const unknownGeneral = makeSave();
    const generalId = unknownGeneral.factions[unknownGeneral.playerFaction].roster[0];
    Object.assign(unknownGeneral.generals[generalId], { unrecognizedPayload: 'ignored' });
    const unknownLog = makeSave();
    Object.assign(unknownLog.log[0], { unrecognizedPayload: 'ignored' });
    const unknownEvent = makeSave();
    unknownEvent.pendingEvent = {
      id: 'event', title: '史事', description: '史事说明', year: unknownEvent.year,
      choices: [
        { id: 'relief', label: '赈济屯粮', description: '安定民心' },
        { id: 'mobilize', label: '整军备战', description: '补充城池兵力' },
        { id: 'diplomacy', label: '修好诸侯', description: '改善势力关系' },
      ],
    };
    Object.assign(unknownEvent.pendingEvent, { unrecognizedPayload: 'ignored' });
    const unknownChoice = makeSave();
    unknownChoice.pendingEvent = structuredClone(unknownEvent.pendingEvent);
    Object.assign(unknownChoice.pendingEvent!.choices[0], { unrecognizedPayload: 'ignored' });
    const unknownEffect = makeSave();
    unknownEffect.campaignEffects = [{
      id: 'effect', sourceEventId: 'event', title: '军务', description: '持续一季', factionId: unknownEffect.playerFaction,
      remainingSeasons: 1, kind: 'food-income', amount: 1, cityIds: [],
    }];
    Object.assign(unknownEffect.campaignEffects[0], { unrecognizedPayload: 'ignored' });
    const unknownBattle = makeBattleSave();
    Object.assign(unknownBattle.battle!, { unrecognizedPayload: 'ignored' });
    const unknownBattleSide = makeBattleSave();
    Object.assign(unknownBattleSide.battle!.attacker, { unrecognizedPayload: 'ignored' });

    for (const state of [
      unknownBuilding, unknownFaction, unknownTechnology, unknownGeneral, unknownLog,
      unknownEvent, unknownChoice, unknownEffect, unknownBattle, unknownBattleSide,
    ]) {
      expect(validateSave(state)).toBe(false);
    }
  });

  it('accepts the campaign-effect limit and rejects entries beyond it', () => {
    const state = makeSave();
    const effect = (index: number) => ({
      id: `effect-${index}`,
      sourceEventId: `event-${index}`,
      title: '军务',
      description: '持续一季',
      factionId: state.playerFaction,
      remainingSeasons: 1,
      kind: 'food-income' as const,
      amount: 1,
      cityIds: [] as string[],
    });
    state.campaignEffects = Array.from({ length: 64 }, (_, index) => effect(index));
    expect(validateSave(state)).toBe(true);

    state.campaignEffects.push(effect(64));
    expect(validateSave(state)).toBe(false);
  });

  it('validates optional battle duelUsed boolean while rejecting malformed values', () => {
    const validWithDuel = makeBattleSave();
    validWithDuel.battle!.duelUsed = true;
    validWithDuel.battle!.tacticUsed = true;
    validWithDuel.battle!.attacker.formation = 'spear';
    validWithDuel.battle!.defender.formation = 'halberd';
    expect(validateSave(validWithDuel)).toBe(true);
    expect(parseImportedSave(exportSave(validWithDuel))).toEqual(validWithDuel);

    const invalidDuel = makeBattleSave();
    (invalidDuel.battle as unknown as Record<string, unknown>).duelUsed = 'yes';
    expect(validateSave(invalidDuel)).toBe(false);

    const invalidTactic = makeBattleSave();
    (invalidTactic.battle as unknown as Record<string, unknown>).tacticUsed = 1;
    expect(validateSave(invalidTactic)).toBe(false);

    const invalidFormation = makeBattleSave();
    (invalidFormation.battle!.attacker as unknown as Record<string, unknown>).formation = 'tank';
    expect(validateSave(invalidFormation)).toBe(false);
  });

  it('validates optional SAN11 PUK specialty, unlockedTraits, customTrait and statBonuses fields', () => {
    const valid = makeSave();
    const cityId = valid.selectedCityId;
    const officerId = valid.factions[valid.playerFaction].roster[0];
    valid.cities[cityId].specialty = 'citadel';
    valid.factions[valid.playerFaction].unlockedTraits = ['飞将', '神算'];
    valid.generals[officerId].customTrait = '飞将';
    valid.generals[officerId].statBonuses = { warfare: 6, strategy: 3 };
    expect(validateSave(valid)).toBe(true);
    expect(parseImportedSave(exportSave(valid))).toEqual(valid);

    const badSpecialty = makeSave();
    (badSpecialty.cities[cityId] as unknown as Record<string, unknown>).specialty = 'invalid';
    expect(validateSave(badSpecialty)).toBe(false);

    const badUnlocked = makeSave();
    (badUnlocked.factions[badUnlocked.playerFaction] as unknown as Record<string, unknown>).unlockedTraits = ['飞将', '飞将'];
    expect(validateSave(badUnlocked)).toBe(false);

    const badCustomTrait = makeSave();
    (badCustomTrait.generals[officerId] as unknown as Record<string, unknown>).customTrait = '未知特技';
    expect(validateSave(badCustomTrait)).toBe(false);

    const badBonus = makeSave();
    (badBonus.generals[officerId] as unknown as Record<string, unknown>).statBonuses = { warfare: 999 };
    expect(validateSave(badBonus)).toBe(false);
  });

  it('validates v1.1.0 treasures, sworn brotherhood reciprocity, imperial rank AP caps, and cheatUsed flag', () => {
    const valid = makeSave();
    const roster = valid.factions[valid.playerFaction].roster;
    valid.factions[valid.playerFaction].imperialRank = 'duke';
    valid.factions[valid.playerFaction].actionPoints = 3;
    valid.factions[valid.playerFaction].treasury = ['fangtian', 'yuxi'];
    valid.generals[roster[0]].treasureId = 'chitu';
    valid.generals[roster[0]].swornId = roster[1];
    valid.generals[roster[1]].swornId = roster[0];
    valid.cheatUsed = false;
    expect(validateSave(valid)).toBe(true);
    expect(parseImportedSave(exportSave(valid))).toEqual(valid);

    const dupTreasure = structuredClone(valid);
    dupTreasure.factions[dupTreasure.playerFaction].treasury!.push('chitu');
    expect(validateSave(dupTreasure)).toBe(false);

    const asymmetricSworn = structuredClone(valid);
    delete asymmetricSworn.generals[roster[1]].swornId;
    expect(validateSave(asymmetricSworn)).toBe(false);

    const badRankAp = makeSave();
    badRankAp.factions[badRankAp.playerFaction].actionPoints = 3;
    expect(validateSave(badRankAp)).toBe(false);
  });

  it('validates v1.3.0 eternalRoster and challengeGoal contract fields', () => {
    const valid = makeSave();
    valid.eternalRoster = true;
    valid.challengeGoal = { title: '十二季破曹', maxTurns: 12, startTurn: 1 };
    expect(validateSave(valid)).toBe(true);
    expect(parseImportedSave(exportSave(valid))).toEqual(valid);

    const badChallenge = structuredClone(valid);
    badChallenge.challengeGoal!.maxTurns = 999;
    expect(validateSave(badChallenge)).toBe(false);
  });

  it('validates v2.0.0 battle lieutenantId contracts', () => {
    const valid = makeBattleSave();
    const lieutenantId = valid.factions[valid.playerFaction].roster[1];
    valid.battle!.attacker.lieutenantId = lieutenantId;
    valid.generals[lieutenantId].usedThisBattle = true;
    expect(validateSave(valid)).toBe(true);
    expect(parseImportedSave(exportSave(valid))).toEqual(valid);

    const selfPair = structuredClone(valid);
    selfPair.battle!.attacker.lieutenantId = selfPair.battle!.attacker.commanderId!;
    expect(validateSave(selfPair)).toBe(false);

    const unknownOfficer = structuredClone(valid);
    unknownOfficer.battle!.attacker.lieutenantId = 'non-existent-general';
    expect(validateSave(unknownOfficer)).toBe(false);
  });

  it('validates v2.3.0 lastDecreeTurn field contracts', () => {
    const state = makeSave();
    state.turn = 3;
    state.lastDecreeTurn = 2;
    expect(validateSave(state)).toBe(true);
    expect(parseImportedSave(exportSave(state))).toEqual(state);

    const invalidFuture = structuredClone(state);
    invalidFuture.lastDecreeTurn = 5;
    expect(validateSave(invalidFuture)).toBe(false);
  });
});
