import { act, createElement, Profiler, type ComponentProps, type ProfilerOnRenderCallback } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CITIES, FACTIONS } from './data/content';
import { BattleOverlay } from './components/BattleOverlay';
import { createGameState, executeCommand } from './engine/engine';
import * as engine from './engine/engine';
import { BUILDING_COSTS, MAX_CITY_RECRUITMENT_TROOPS, MOUNT_COST, type CityBuilding, type GameCommand, type GameState } from './engine/types';
import { GameScreen } from './App';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('battle render isolation', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    vi.restoreAllMocks();
    vi.useRealTimers();
    root = undefined;
    host = undefined;
  });

  const createGameScreenProps = (dispatch: (command: GameCommand) => boolean): Omit<ComponentProps<typeof GameScreen>, 'state'> => ({
    dispatch,
    openModal: vi.fn(),
    setModal: vi.fn(),
    toast: '',
    saveStatus: '自动存档已开启',
    saveListError: '',
    onRefreshSaves: vi.fn(async () => true),
    onHome: vi.fn(),
    onNewGame: vi.fn(),
    onSave: vi.fn(),
    onSettings: vi.fn(),
    modal: null,
    saves: [],
    saveToSlot: vi.fn(),
    loadSlot: vi.fn(),
    exportCurrent: vi.fn(),
    importSaveFile: vi.fn(),
    isSaving: false,
    settings: { sound: false, reducedMotion: false, highContrast: false, largeText: false },
    setSettings: vi.fn(),
    systemReducedMotion: false,
    setToast: vi.fn(),
    cheatOpen: false,
    setCheatOpen: vi.fn(),
    automationOpen: false,
    setAutomationOpen: vi.fn(),
    executeAutomation: vi.fn(async () => ({ applied: 0 })),
  });

  it('shows each new historical event after postponing the previous one', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 940);
    const addEvent = (campaign: GameState, id: string, title: string) => {
      campaign.pendingEvent = {
        id, title, description: `${title}的局势已经传来。`, year: campaign.year,
        choices: [
          { id: 'relief', label: '赈济屯粮', description: '稳定粮草与民心。' },
          { id: 'mobilize', label: '整军备战', description: '增援指定城池。' },
          { id: 'diplomacy', label: '修好诸侯', description: '改善诸侯关系。' },
        ],
      };
    };
    addEvent(state, 'event-one', '第一条史事');
    const dispatch = vi.fn((_command: GameCommand) => true);
    const props = createGameScreenProps(dispatch);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    const renderCampaign = (campaign: GameState) => root!.render(createElement(GameScreen, { ...props, state: campaign }));

    await act(async () => renderCampaign(state));
    expect(host.querySelector('[role="dialog"] h3')?.textContent).toBe('第一条史事');
    const mobilize = [...host.querySelectorAll<HTMLButtonElement>('.historical-event-choice')]
      .find((button) => button.textContent?.includes('整军备战'))!;
    await act(async () => mobilize.click());
    await act(async () => host!.querySelector<HTMLButtonElement>('.modal-close')!.click());
    expect(host.querySelector('[role="dialog"]')).toBeNull();

    const nextState = structuredClone(state);
    addEvent(nextState, 'event-two', '第二条史事');
    await act(async () => renderCampaign(nextState));

    expect(host.querySelector('[role="dialog"] h3')?.textContent).toBe('第二条史事');
    expect(host.querySelector('.historical-event-choice')?.getAttribute('aria-pressed')).toBe('true');
    expect(host.querySelector('.historical-event-choice')?.textContent).toContain('赈济屯粮');
  });

  it('keeps the strategy screen steady across battle ticks and updates it on resolution', async () => {
    vi.useFakeTimers();
    const context = createCanvasContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
    const initial = createGameState('three-kingdoms-214', 'sun-wu', 941);
    const source = initial.cities.jianye;
    source.troops = 6000;
    const targetId = CITIES.find((city) => city.id === source.id)!.neighbors
      .find((cityId) => initial.cities[cityId].owner && initial.cities[cityId].owner !== initial.playerFaction)!;
    initial.cities[targetId].troops = 5000;
    const commanderId = initial.factions[initial.playerFaction].roster[0];
    const started = executeCommand(initial, {
      type: 'START_ATTACK', fromId: source.id, toId: targetId, amount: 3000, commanderId,
    });
    expect(started.error).toBeUndefined();
    const running = executeCommand(started.state, { type: 'BATTLE_PAUSE' });
    expect(running.state.phase).toBe('battle');
    expect(running.state.battle?.paused).toBe(false);
    const cityIncome = vi.spyOn(engine, 'getCityIncome');

    let strategyCommits = 0;
    let battleCommits = 0;
    const strategyDurations: number[] = [];
    const onStrategyRender: ProfilerOnRenderCallback = (_id, _phase, actualDuration) => {
      strategyCommits += 1;
      strategyDurations.push(actualDuration);
    };
    const onBattleRender: ProfilerOnRenderCallback = () => { battleCommits += 1; };
    const dispatch = vi.fn((_command: GameCommand) => true);
    const stableProps = createGameScreenProps(dispatch);

    const renderCampaign = (state: GameState) => root!.render(createElement('main', null,
      createElement(Profiler, { id: 'strategy-screen', onRender: onStrategyRender },
        createElement(GameScreen, { ...stableProps, state })),
      state.phase === 'battle'
        ? createElement(Profiler, { id: 'battle-overlay', onRender: onBattleRender },
          createElement(BattleOverlay, { state, dispatch, reducedMotion: stableProps.settings.reducedMotion }))
        : null,
    ));

    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    let state = running.state;
    await act(async () => renderCampaign(state));
    const initialStrategyCommits = strategyCommits;
    const initialBattleCommits = battleCommits;
    cityIncome.mockClear();
    expect(initialStrategyCommits).toBeGreaterThan(0);
    expect(initialBattleCommits).toBeGreaterThan(0);

    for (let tick = 0; tick < 3; tick += 1) {
      state = executeCommand(state, { type: 'BATTLE_TICK' }).state;
      expect(state.phase).toBe('battle');
      const incomeCalculationsBeforeRender = cityIncome.mock.calls.length;
      await act(async () => renderCampaign(state));
      expect(cityIncome).toHaveBeenCalledTimes(incomeCalculationsBeforeRender);
    }
    expect(strategyCommits).toBe(initialStrategyCommits + 3);
    expect(strategyDurations.slice(initialStrategyCommits)).toHaveLength(3);
    expect(strategyDurations.slice(initialStrategyCommits).every((duration) => duration < 1)).toBe(true);
    expect(battleCommits).toBe(initialBattleCommits + 3);

    const decisiveState = structuredClone(state);
    decisiveState.battle!.attacker.troops = 0;
    state = executeCommand(decisiveState, { type: 'BATTLE_TICK' }).state;
    expect(state.phase).not.toBe('battle');
    const incomeCalculationsBeforeResolution = cityIncome.mock.calls.length;
    await act(async () => renderCampaign(state));
    expect(cityIncome.mock.calls.length).toBeGreaterThan(incomeCalculationsBeforeResolution);
    expect(strategyCommits).toBeGreaterThan(initialStrategyCommits + 3);
    expect(strategyDurations.slice(initialStrategyCommits + 3).some((duration) => duration > 1)).toBe(true);

    const lowOrder = structuredClone(state);
    lowOrder.cities[lowOrder.selectedCityId].order = 40;
    await act(async () => renderCampaign(lowOrder));
    expect(host.querySelector('.city-order-penalty')?.textContent).toBe('产出 −15%');

    await act(async () => host!.querySelector<HTMLButtonElement>('.city-more')!.click());
    expect(host.querySelector('.city-detail-stats')?.textContent).toContain('金钱与粮草 −15%');
  });

  it('reports only active factions that still control a city', async () => {
    const initial = createGameState('three-kingdoms-214', 'sun-wu', 943);
    const factionWithoutCities = FACTIONS.find((faction) => faction.id !== initial.playerFaction
      && initial.factions[faction.id].active
      && Object.values(initial.cities).some((city) => city.owner === faction.id));
    expect(factionWithoutCities).toBeDefined();
    const activeEnemyCount = FACTIONS.filter((faction) => faction.id !== initial.playerFaction
      && initial.factions[faction.id].active).length;
    const props = createGameScreenProps(vi.fn(() => true));
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => root!.render(createElement(GameScreen, { ...props, state: initial })));
    expect(host.querySelector('.intel-summary small')?.textContent)
      .toContain(`其余 ${activeEnemyCount} 方势力`);

    const later = structuredClone(initial);
    for (const city of Object.values(later.cities)) {
      if (city.owner === factionWithoutCities!.id) city.owner = null;
    }
    later.factions[factionWithoutCities!.id].active = true;
    await act(async () => root!.render(createElement(GameScreen, { ...props, state: later })));

    expect(host.querySelector('.intel-summary small')?.textContent)
      .toContain(`其余 ${activeEnemyCount - 1} 方势力`);
    expect([...host.querySelectorAll('.faction-chip span')]
      .some((name) => name.textContent === factionWithoutCities!.name)).toBe(false);
  });
});

describe('reduced-motion battle rendering', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    vi.restoreAllMocks();
    vi.useRealTimers();
    root = undefined;
    host = undefined;
  });

  it('caches terrain artwork while tracking battle data and motion preference', async () => {
    const context = createCanvasContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
    const initial = createGameState('three-kingdoms-214', 'sun-wu', 942);
    const source = initial.cities.jianye;
    source.troops = 6000;
    const targetId = CITIES.find((city) => city.id === source.id)!.neighbors
      .find((cityId) => initial.cities[cityId].owner && initial.cities[cityId].owner !== initial.playerFaction)!;
    initial.cities[targetId].troops = 5000;
    const commanderId = initial.factions[initial.playerFaction].roster[0];
    const started = executeCommand(initial, {
      type: 'START_ATTACK', fromId: source.id, toId: targetId, amount: 3000, commanderId,
    });
    const running = executeCommand(started.state, { type: 'BATTLE_PAUSE' });
    let state = running.state;
    const dispatch = vi.fn((_command: GameCommand) => true);
    const renderBattle = (reducedMotion: boolean) => root!.render(createElement(BattleOverlay, { state, dispatch, reducedMotion }));

    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => renderBattle(true));
    expect(context.createLinearGradient).toHaveBeenCalledTimes(1);
    expect(context.drawImage).toHaveBeenCalledTimes(1);

    for (let tick = 0; tick < 3; tick += 1) {
      state = executeCommand(state, { type: 'BATTLE_TICK' }).state;
      await act(async () => renderBattle(true));
    }
    expect(context.createLinearGradient).toHaveBeenCalledTimes(1);
    expect(host.querySelector('.battle-status')?.textContent).toContain(`${state.battle!.elapsedTicks} 刻`);

    const logUpdate = structuredClone(state);
    logUpdate.battle!.logs.unshift('减动模式下战报仍然更新');
    state = logUpdate;
    await act(async () => renderBattle(true));
    expect(host.querySelector('.battle-report-latest')?.textContent).toBe('减动模式下战报仍然更新');
    expect(context.createLinearGradient).toHaveBeenCalledTimes(1);

    state = executeCommand(state, { type: 'BATTLE_ORDER', order: 'hold' }).state;
    await act(async () => renderBattle(true));
    expect(host.querySelector('.battle-orders button[aria-pressed="true"]')?.textContent).toContain('坚守');
    expect(context.createLinearGradient).toHaveBeenCalledTimes(1);

    await act(async () => renderBattle(false));
    expect(context.createLinearGradient).toHaveBeenCalledOnce();
    expect(context.drawImage).toHaveBeenCalledTimes(2);
    state = executeCommand(state, { type: 'BATTLE_TICK' }).state;
    await act(async () => renderBattle(false));
    expect(context.createLinearGradient).toHaveBeenCalledOnce();
    expect(context.drawImage).toHaveBeenCalledTimes(3);

    await act(async () => renderBattle(true));
    expect(context.createLinearGradient).toHaveBeenCalledOnce();
    expect(context.drawImage).toHaveBeenCalledTimes(4);
    state = executeCommand(state, { type: 'BATTLE_TICK' }).state;
    await act(async () => renderBattle(true));
    expect(context.createLinearGradient).toHaveBeenCalledOnce();
    expect(context.drawImage).toHaveBeenCalledTimes(4);
  });
});

describe('campaign navigation, city actions and endgame accessibility', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    vi.restoreAllMocks();
    root = undefined;
    host = undefined;
  });

  function renderGameScreen(state: GameState, props: Omit<ComponentProps<typeof GameScreen>, 'state'>) {
    return root!.render(createElement(GameScreen, { ...props, state }));
  }

  it('provides keyboard users a visible entry to the main campaign content', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 946);
    const props = createGameScreenProps();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => renderGameScreen(state, props));

    const link = host.querySelector<HTMLAnchorElement>('.skip-link');
    const main = host.querySelector<HTMLElement>('#game-main');
    const firstAction = host.querySelector('.game-shell a[href], .game-shell button:not(:disabled)');
    expect(link?.getAttribute('href')).toBe('#game-main');
    expect(link?.textContent).toBe('跳至战略地图主内容');
    expect(link?.tabIndex).toBe(0);
    expect(firstAction).toBe(link);
    expect(main?.tagName).toBe('MAIN');
    expect(main?.tabIndex).toBe(-1);
    link?.focus();
    expect(document.activeElement).toBe(link);
  });

  it('clamps manual recruitment to the remaining troop cap and explains disabled states', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 946);
    const city = state.cities[state.selectedCityId];
    city.troops = MAX_CITY_RECRUITMENT_TROOPS - 400;
    const props = createGameScreenProps();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => renderGameScreen(state, props));

    let recruitButton = host.querySelector<HTMLButtonElement>('[aria-describedby="troop-recruitment-status"]')!;
    const fittedCost = engine.getRecruitTroopCost(state, city.id, 400);
    expect(recruitButton.disabled).toBe(false);
    expect(recruitButton.querySelector('b')?.textContent).toBe('募兵 400');
    expect(recruitButton.querySelector('small')?.textContent)
      .toBe(`${fittedCost.gold} 金 · ${fittedCost.food} 粮`);
    await act(async () => recruitButton.click());
    expect(props.dispatch).toHaveBeenCalledExactlyOnceWith({
      type: 'RAISE_TROOPS', cityId: city.id, amount: 400,
    });

    const limitedRoom = structuredClone(state);
    limitedRoom.cities[city.id].troops = MAX_CITY_RECRUITMENT_TROOPS - 50;
    await act(async () => renderGameScreen(limitedRoom, props));
    recruitButton = host.querySelector<HTMLButtonElement>('[aria-describedby="troop-recruitment-status"]')!;
    expect(recruitButton.disabled).toBe(true);
    expect(recruitButton.querySelector('small')?.textContent).toBe('剩余驻军名额不足 100 人。');

    const atLimit = structuredClone(state);
    atLimit.cities[city.id].troops = MAX_CITY_RECRUITMENT_TROOPS;
    await act(async () => renderGameScreen(atLimit, props));
    recruitButton = host.querySelector<HTMLButtonElement>('[aria-describedby="troop-recruitment-status"]')!;
    expect(recruitButton.disabled).toBe(true);
    expect(recruitButton.querySelector('small')?.textContent)
      .toBe(`本城已达 ${MAX_CITY_RECRUITMENT_TROOPS.toLocaleString()} 人募兵上限。`);

    const poor = structuredClone(state);
    poor.cities[city.id].troops = 50_000;
    poor.factions[poor.playerFaction].gold = 0;
    await act(async () => renderGameScreen(poor, props));
    recruitButton = host.querySelector<HTMLButtonElement>('[aria-describedby="troop-recruitment-status"]')!;
    expect(recruitButton.disabled).toBe(true);
    expect(recruitButton.querySelector('small')?.textContent).toMatch(/^资源不足，需 \d+ 金、\d+ 粮。$/);
  });

  it('explains why buying mounts is unavailable and dispatches when affordable', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 947);
    const props = createGameScreenProps();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    const mountButton = () => host!.querySelector<HTMLButtonElement>('.city-actions button[aria-label$="购马"]')!;

    await act(async () => renderGameScreen(state, props));
    await act(async () => [...host!.querySelectorAll<HTMLButtonElement>('.order-switch button')]
      .find((button) => button.textContent === '兵备')!.click());
    expect(mountButton().disabled).toBe(false);
    expect(mountButton().querySelector('small')?.textContent)
      .toBe(`${MOUNT_COST.gold} 金 · +${MOUNT_COST.troops} 人 · 军心 +${MOUNT_COST.moraleGain}`);
    await act(async () => mountButton().click());
    expect(props.dispatch).toHaveBeenCalledExactlyOnceWith({ type: 'BUY_MOUNTS', cityId: state.selectedCityId });

    const fullCity = structuredClone(state);
    fullCity.cities[fullCity.selectedCityId].troops = MAX_CITY_RECRUITMENT_TROOPS - MOUNT_COST.troops + 1;
    fullCity.factions[fullCity.playerFaction].gold = 0;
    await act(async () => renderGameScreen(fullCity, props));
    expect(mountButton().disabled).toBe(true);
    expect(mountButton().getAttribute('aria-describedby')).toBe('mount-order-status');
    expect(mountButton().querySelector('small')?.textContent)
      .toBe(`购马后驻军将超过 ${MAX_CITY_RECRUITMENT_TROOPS.toLocaleString()} 人上限。`);
    await act(async () => mountButton().click());
    expect(props.dispatch).toHaveBeenCalledOnce();

    const poor = structuredClone(state);
    poor.factions[poor.playerFaction].gold = MOUNT_COST.gold - 1;
    await act(async () => renderGameScreen(poor, props));
    expect(mountButton().disabled).toBe(true);
    expect(mountButton().getAttribute('aria-describedby')).toBe('mount-order-status');
    expect(mountButton().querySelector('small')?.textContent).toBe(`金钱不足，购马需 ${MOUNT_COST.gold} 金。`);

    const noActions = structuredClone(state);
    noActions.factions[noActions.playerFaction].actionPoints = 0;
    noActions.factions[noActions.playerFaction].gold = 0;
    noActions.cities[noActions.selectedCityId].troops = MAX_CITY_RECRUITMENT_TROOPS;
    await act(async () => renderGameScreen(noActions, props));
    expect(mountButton().disabled).toBe(true);
    expect(mountButton().getAttribute('aria-describedby')?.split(' ')).toEqual(['city-action-status', 'mount-order-status']);
    expect(mountButton().querySelector('small')?.textContent).toBe('本回合军令已用完，结束回合后恢复。');
  });

  it('announces the current troop recruitment amount as keyboard controls change it', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 946);
    const props = createGameScreenProps();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => renderGameScreen(state, props));

    const stepper = host.querySelector<HTMLElement>('.troop-stepper')!;
    const amount = stepper.querySelector<HTMLOutputElement>('output')!;
    const decrease = stepper.querySelector<HTMLButtonElement>('[aria-label="减少募兵"]')!;
    const increase = stepper.querySelector<HTMLButtonElement>('[aria-label="增加募兵"]')!;
    expect(stepper.getAttribute('role')).toBe('group');
    expect(stepper.getAttribute('aria-label')).toBe('调整募兵数量');
    expect(amount.getAttribute('aria-label')).toBe('当前募兵数量');
    expect(amount.getAttribute('aria-live')).toBe('polite');
    expect(amount.getAttribute('aria-atomic')).toBe('true');
    expect(amount.textContent).toBe('500');

    await act(async () => increase.click());
    expect(amount.textContent).toBe('600');

    await act(async () => decrease.click());
    expect(amount.textContent).toBe('500');
  });

  it('explains disabled city orders when the player has no actions left', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 946);
    state.factions[state.playerFaction].actionPoints = 0;
    const props = createGameScreenProps();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => renderGameScreen(state, props));

    const status = host.querySelector<HTMLElement>('#city-action-status');
    const actionButtons = [...host.querySelectorAll<HTMLButtonElement>('.city-actions .action-row button')];
    const governorSelect = host.querySelector<HTMLSelectElement>('.governor-line select');
    expect(status?.tagName).toBe('P');
    expect(status?.getAttribute('role')).toBe('status');
    expect(status?.textContent).toBe('本回合军令已用完，结束回合后恢复。');
    expect(actionButtons.length).toBeGreaterThan(0);
    for (const button of actionButtons) {
      expect(button.disabled).toBe(true);
      expect(button.getAttribute('aria-describedby')?.split(' ')).toContain('city-action-status');
    }
    expect(governorSelect?.disabled).toBe(true);
    expect(governorSelect?.getAttribute('aria-describedby')?.split(' ')).toContain('city-action-status');

    const ended = structuredClone(state);
    ended.phase = 'ended';
    ended.outcome = 'victory';
    await act(async () => renderGameScreen(ended, props));
    expect(host.querySelector('#city-action-status')?.textContent).toBe('本局战役已结束，无法下达军令。');
  });

  it('explains why a city has no attack targets without disabling domestic orders', async () => {
    const state = createGameState('three-kingdoms-214', 'sun-wu', 941);
    state.selectedCityId = 'lujiang';
    const props = createGameScreenProps();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    const attackButton = () => host!.querySelector<HTMLButtonElement>('.city-actions .button-danger')!;
    const attackStatus = () => host!.querySelector<HTMLElement>('#city-attack-status');

    await act(async () => renderGameScreen(state, props));
    expect(attackButton().disabled).toBe(false);
    expect(attackButton().textContent).toContain('目标 1 处');
    expect(attackButton().getAttribute('aria-label')).toBe('从庐江出征，可进攻 1 处城池');

    const truce = structuredClone(state);
    truce.factions['sun-wu'].treaties['cao-wei'] = ['ceasefire'];
    truce.factions['cao-wei'].treaties['sun-wu'] = ['ceasefire'];
    await act(async () => renderGameScreen(truce, props));

    expect(attackButton().disabled).toBe(true);
    expect(attackButton().getAttribute('aria-describedby')).toBe('city-attack-status');
    expect(attackButton().getAttribute('aria-label')).toBe('从庐江出征');
    expect(attackStatus()?.getAttribute('role')).toBe('status');
    expect(attackStatus()?.textContent).toBe('相邻势力受盟约或停战保护。');
    const domesticButton = host.querySelector<HTMLButtonElement>('.city-actions .city-action.primary');
    expect(domesticButton?.disabled).toBe(false);
    expect(domesticButton?.hasAttribute('aria-describedby')).toBe(false);

    await act(async () => renderGameScreen({ ...truce, selectedCityId: 'kuaiji' }, props));
    expect(attackButton().disabled).toBe(true);
    expect(attackButton().getAttribute('aria-label')).toBe('从会稽出征');
    expect(attackStatus()?.textContent).toBe('没有可进攻的相邻城池。');

    await act(async () => renderGameScreen(state, props));
    expect(attackButton().disabled).toBe(false);
    expect(attackButton().hasAttribute('aria-describedby')).toBe(false);
    expect(attackStatus()).toBeNull();
    await act(async () => attackButton().click());
    expect(props.setModal).toHaveBeenCalledExactlyOnceWith('attack');
  });

  it('reuses adjacent attack targets during unrelated screen updates', async () => {
    const state = createGameState('three-kingdoms-214', 'sun-wu', 957);
    state.selectedCityId = 'lujiang';
    const props = createGameScreenProps();
    const calculateAttackTargets = vi.spyOn(engine, 'getAdjacentAttackTargets');
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => renderGameScreen(state, props));
    expect(calculateAttackTargets).toHaveBeenCalledExactlyOnceWith(state, 'lujiang');

    calculateAttackTargets.mockClear();
    await act(async () => renderGameScreen(state, { ...props, toast: '存档已保存' }));
    expect(calculateAttackTargets).not.toHaveBeenCalled();

    const selectedElsewhere = { ...state, selectedCityId: 'jianye' };
    await act(async () => renderGameScreen(selectedElsewhere, props));
    expect(calculateAttackTargets).toHaveBeenCalledExactlyOnceWith(selectedElsewhere, 'jianye');

    const treatyChanged = { ...selectedElsewhere, factions: structuredClone(selectedElsewhere.factions) };
    treatyChanged.factions[treatyChanged.playerFaction].treaties['cao-wei'] = ['ceasefire'];
    await act(async () => renderGameScreen(treatyChanged, props));
    expect(calculateAttackTargets).toHaveBeenCalledTimes(2);
    expect(calculateAttackTargets).toHaveBeenLastCalledWith(treatyChanged, 'jianye');
  });

  it('explains that domestic orders pause during a live battle', async () => {
    const state = createGameState('three-kingdoms-214', 'sun-wu', 941);
    const sourceId = 'lujiang';
    state.selectedCityId = sourceId;
    state.cities[sourceId].troops = 6000;
    const targetId = CITIES.find((city) => city.id === sourceId)!.neighbors
      .find((cityId) => state.cities[cityId].owner !== state.playerFaction)!;
    const started = executeCommand(state, {
      type: 'START_ATTACK', fromId: sourceId, toId: targetId, amount: 3000,
      commanderId: state.factions[state.playerFaction].roster[0],
    });
    expect(started.error).toBeUndefined();
    expect(started.state.phase).toBe('battle');

    const props = createGameScreenProps();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => renderGameScreen(started.state, props));

    expect(host.querySelector('#city-action-status')?.textContent).toBe('战斗进行中，暂不可下达内政军令。');
    expect([...host.querySelectorAll<HTMLButtonElement>('.city-actions .action-row button')]
      .every((button) => button.disabled)).toBe(true);
    expect(host.querySelector<HTMLSelectElement>('.governor-line select')?.disabled).toBe(true);
  });

  it('names each compact city facility icon and announces its current level', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 948);
    const props = createGameScreenProps();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => renderGameScreen(state, props));

    const facilityIcons = [...host.querySelectorAll<HTMLElement>('.building-mini-row [role="img"]')];
    const buildings = Object.entries(BUILDING_COSTS);
    expect(facilityIcons).toHaveLength(buildings.length);
    buildings.forEach(([id, building], index) => {
      const level = state.cities[state.selectedCityId].buildings[id as CityBuilding];
      expect(facilityIcons[index].getAttribute('aria-label')).toBe(`${building.name} ${level}级`);
      expect(facilityIcons[index].getAttribute('title')).toBe(`${building.name} ${level}级`);
    });
  });

  it('reuses the selected city income when opening its detail panel and refreshes it with the campaign', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 947);
    const props = createGameScreenProps();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => renderGameScreen(state, props));
    const getIncome = vi.spyOn(engine, 'getCityIncome');

    await act(async () => host!.querySelector<HTMLButtonElement>('.city-more')!.click());

    const displayedIncome = () => host!.querySelector('.city-detail-income span')?.textContent;
    const sidebarIncome = () => host!.querySelector('.city-footer')?.textContent;
    expect(displayedIncome()).toMatch(/\d 金 · \d+ 粮/);
    expect(displayedIncome()?.replace(' · ', '·')).toBe(sidebarIncome()?.replace('本季产出', ''));
    expect(getIncome).not.toHaveBeenCalled();

    const selected = executeCommand(state, { type: 'SELECT_CITY', cityId: 'changan' });
    expect(selected.state.selectedCityId).toBe('changan');
    expect(selected.state).not.toBe(state);
    const previousIncome = displayedIncome();
    await act(async () => renderGameScreen(selected.state, props));

    expect(getIncome).toHaveBeenCalledExactlyOnceWith(selected.state, 'changan');
    expect(displayedIncome()).not.toBe(previousIncome);
    expect(displayedIncome()?.replace(' · ', '·')).toBe(sidebarIncome()?.replace('本季产出', ''));
  });

  it('locates a neighboring city from city details and closes only when selection succeeds', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 957);
    state.selectedCityId = 'luoyang';
    const props = createGameScreenProps();
    const dispatch = vi.mocked(props.dispatch);
    dispatch.mockReturnValueOnce(false).mockImplementation((command) => {
      const result = executeCommand(state, command);
      if (result.error) return false;
      renderGameScreen(result.state, props);
      return true;
    });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => renderGameScreen(state, props));

    const opener = host.querySelector<HTMLButtonElement>('.city-more')!;
    expect(opener.getAttribute('aria-label')).toBe('查看洛阳详情');
    opener.focus();
    await act(async () => opener.click());
    const dialog = host.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog.querySelector('h2')?.textContent).toBe('洛阳');
    expect(document.activeElement).toBe(dialog);

    const target = dialog.querySelector<HTMLButtonElement>('button[aria-label="在地图中定位长安"]')!;
    expect(target).toBeInstanceOf(HTMLButtonElement);
    const intel = document.getElementById(target.getAttribute('aria-describedby') ?? '');
    const troops = Math.floor(state.cities.changan.troops).toLocaleString('zh-CN');
    expect(intel?.textContent).toBe(`曹魏 · ${troops} 人`);

    target.focus();
    await act(async () => target.click());
    const selection = { type: 'SELECT_CITY', cityId: 'changan' };
    expect(dispatch).toHaveBeenNthCalledWith(1, selection);
    expect(dialog.isConnected).toBe(true);
    expect(document.activeElement).toBe(target);
    expect(host.querySelector('#map-city-luoyang')?.getAttribute('aria-pressed')).toBe('true');

    await act(async () => target.click());
    expect(dispatch).toHaveBeenNthCalledWith(2, selection);
    expect(host.querySelector('[role="dialog"]')).toBeNull();
    expect(host.querySelector('#map-city-changan')?.getAttribute('aria-pressed')).toBe('true');
    expect(host.querySelector('.city-title-row h2')?.textContent).toBe('长安');
    expect(opener.getAttribute('aria-label')).toBe('查看长安详情');
    const attackButton = host.querySelector<HTMLButtonElement>('.city-actions .button-danger')!;
    const attackTargets = engine.getAdjacentAttackTargets(state, 'changan').targets;
    expect(attackButton.getAttribute('aria-label')).toBe(
      `从长安出征${attackTargets.length > 0 ? `，可进攻 ${attackTargets.length} 处城池` : ''}`,
    );
    expect(document.activeElement).toBe(opener);
  });

  it('reuses the recruitable officer count after troop recruitment and refreshes it after hiring an officer', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 952);
    const props = createGameScreenProps();
    const countAvailable = vi.spyOn(engine, 'getAvailableGeneralCount');
    const getSortedRoster = vi.spyOn(engine, 'getAvailableGenerals');
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => renderGameScreen(state, props));

    expect(countAvailable).toHaveBeenCalledExactlyOnceWith(state);
    const initialCount = countAvailable.mock.results[0].value;
    const officerCountLabel = () => host?.querySelector('.city-action.primary small')?.textContent;
    expect(officerCountLabel()).toBe(`${initialCount} 人可寻`);
    expect(getSortedRoster).not.toHaveBeenCalled();

    countAvailable.mockClear();
    const increaseTroopAmount = host.querySelector<HTMLButtonElement>('[aria-label="增加募兵"]')!;
    expect(increaseTroopAmount.disabled).toBe(false);
    await act(async () => increaseTroopAmount.click());
    expect(countAvailable).not.toHaveBeenCalled();

    const raised = executeCommand(state, { type: 'RAISE_TROOPS', cityId: state.selectedCityId, amount: 100 });
    expect(raised.error).toBeUndefined();
    await act(async () => renderGameScreen(raised.state, props));
    expect(countAvailable).not.toHaveBeenCalled();
    expect(officerCountLabel()).toBe(`${initialCount} 人可寻`);

    const [candidate] = engine.getAvailableGeneralCandidates(raised.state);
    const hired = executeCommand(raised.state, {
      type: 'RECRUIT_GENERAL', cityId: state.selectedCityId, generalId: candidate.id,
    });
    expect(hired.error).toBeUndefined();
    await act(async () => renderGameScreen(hired.state, props));
    expect(countAvailable).toHaveBeenCalledExactlyOnceWith(hired.state);
    const nextCount = countAvailable.mock.results[0].value;
    expect(nextCount).toBeLessThan(initialCount);
    expect(officerCountLabel()).toBe(`${nextCount} 人可寻`);
    expect(getSortedRoster).not.toHaveBeenCalled();
  });

  it('derives all faction city counts without repeating ownership scans', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 956);
    let cityCollectionEnumerations = 0;
    state.cities = new Proxy(state.cities, {
      ownKeys(target) {
        cityCollectionEnumerations += 1;
        return Reflect.ownKeys(target);
      },
    });
    const props = createGameScreenProps();
    const getOwnedCities = vi.spyOn(engine, 'getOwnedCities');
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => renderGameScreen(state, props));

    expect(getOwnedCities).not.toHaveBeenCalled();
    expect(cityCollectionEnumerations).toBeGreaterThan(0);
    const expectedCount = (factionId: string) => Object.values(state.cities)
      .filter((city) => city.owner === factionId).length;
    const playerCityCount = expectedCount(state.playerFaction);
    expect(host.querySelector('.strategic-strip .strip-item b')?.textContent).toContain(`${playerCityCount}`);

    for (const card of host.querySelectorAll('.faction-chip')) {
      const factionName = card.querySelector('span')?.textContent;
      const faction = FACTIONS.find((item) => item.name === factionName);
      expect(faction).toBeDefined();
      expect(card.querySelector('b')?.textContent).toBe(`${expectedCount(faction!.id)}城`);
    }

    const cityEnumerationsBeforeConfirmation = cityCollectionEnumerations;
    await act(async () => host!.querySelector<HTMLButtonElement>('.end-turn')!.click());
    expect(cityCollectionEnumerations).toBe(cityEnumerationsBeforeConfirmation);
  });

  it('connects the economy shortcuts and confirms a real shortage even with no actions left', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 945);
    state.factions[state.playerFaction].food = 0;
    state.factions[state.playerFaction].actionPoints = 0;
    for (const city of Object.values(state.cities)) if (city.owner === state.playerFaction) city.troops = 60000;
    const props = createGameScreenProps();
    props.toast = '军务提示';
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => renderGameScreen(state, props));

    expect(host.querySelector('.economy-status')?.textContent).toBe('本季将缺粮');
    expect(host.querySelector('.toast-notice')?.textContent).toContain('军务提示');
    const shortcuts = host.querySelectorAll<HTMLButtonElement>('.economy-actions button');
    await act(async () => shortcuts[0].click());
    expect(props.openModal).toHaveBeenCalledWith('cities');
    await act(async () => shortcuts[1].click());
    expect(props.setAutomationOpen).toHaveBeenCalledWith(true);

    await act(async () => host!.querySelector<HTMLButtonElement>('.end-turn')!.click());
    expect(props.dispatch).not.toHaveBeenCalled();
    expect(host.querySelector('.confirm-banner')?.textContent).toContain('本季结算将缺粮');
    expect(host.querySelector('.toast-notice')).toBeNull();
    expect(host.querySelector('.confirm-banner')?.textContent).not.toContain('军令未用');
    const confirmation = host.querySelector('[role="group"][aria-label="结束回合确认"]');
    expect(confirmation?.querySelector('[role="status"]')?.textContent).toContain('确定结束回合？');
    expect(confirmation?.querySelector('[role="status"] button')).toBeNull();
    expect(confirmation?.querySelectorAll('button')).toHaveLength(2);
    expect(host.querySelector('[role="alert"]')).toBeNull();
    await act(async () => [...host!.querySelectorAll<HTMLButtonElement>('.confirm-banner button')]
      .find((button) => button.textContent === '继续行动')!.click());
    expect(host.querySelector('.confirm-banner')).toBeNull();
    expect(host.querySelector('.toast-notice')?.textContent).toContain('军务提示');
    expect(props.dispatch).not.toHaveBeenCalled();

    await act(async () => host!.querySelector<HTMLButtonElement>('.end-turn')!.click());
    await act(async () => [...host!.querySelectorAll<HTMLButtonElement>('.confirm-banner button')]
      .find((button) => button.textContent === '确定')!.click());
    expect(props.dispatch).toHaveBeenCalledExactlyOnceWith({ type: 'END_TURN' });

    const restored = structuredClone(state);
    restored.factions[state.playerFaction].food = 100000;
    restored.turn += 1;
    await act(async () => renderGameScreen(restored, props));
    expect(host.querySelector('.economy-shortage')).toBeNull();
    await act(async () => host!.querySelector<HTMLButtonElement>('.end-turn')!.click());
    expect(host.querySelector('.confirm-banner')).toBeNull();
    expect(props.dispatch).toHaveBeenCalledTimes(2);
  });

  it('focuses the safe option when ending a turn requires confirmation', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 951);
    state.factions[state.playerFaction].actionPoints = 1;
    const props = createGameScreenProps();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => renderGameScreen(state, props));

    const endTurnButton = host.querySelector<HTMLButtonElement>('.end-turn')!;
    await act(async () => endTurnButton.click());

    const continueButton = host.querySelector<HTMLButtonElement>('.confirm-banner button')!;
    expect(continueButton.textContent).toBe('继续行动');
    expect(document.activeElement).toBe(continueButton);
    expect(endTurnButton.getAttribute('aria-expanded')).toBe('true');
    expect(endTurnButton.getAttribute('aria-controls')).toBe('end-turn-confirmation');
    expect(host.querySelector('#end-turn-confirmation')?.contains(continueButton)).toBe(true);
    expect(props.dispatch).not.toHaveBeenCalled();

    await act(async () => continueButton.click());
    expect(host.querySelector('.confirm-banner')).toBeNull();
    expect(document.activeElement).toBe(endTurnButton);
    expect(endTurnButton.getAttribute('aria-expanded')).toBe('false');
    expect(props.dispatch).not.toHaveBeenCalled();

    await act(async () => endTurnButton.click());
    const confirmButton = [...host.querySelectorAll<HTMLButtonElement>('.confirm-banner button')]
      .find((button) => button.textContent === '确定')!;
    await act(async () => confirmButton.click());
    expect(props.dispatch).toHaveBeenCalledExactlyOnceWith({ type: 'END_TURN' });
  });

  it('opens the city overview from the rail and locates its selected city on the map', async () => {
    const state = createGameState('three-kingdoms-214', 'cao-wei', 944);
    const props = createGameScreenProps();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => renderGameScreen(state, props));

    const dialogTriggers = [...host.querySelectorAll<HTMLButtonElement>('.command-rail .rail-button')];
    expect(dialogTriggers.length).toBeGreaterThan(0);
    expect(dialogTriggers.every((button) => button.getAttribute('aria-haspopup') === 'dialog')).toBe(true);

    const rail = host.querySelector<HTMLButtonElement>('.command-rail button[aria-label="城池"]')!;
    await act(async () => rail.click());
    expect(props.openModal).toHaveBeenCalledWith('cities');
    expect(props.dispatch).not.toHaveBeenCalled();

    await act(async () => renderGameScreen(state, { ...props, modal: 'cities' }));
    expect(host.querySelector('[role="dialog"] h2')?.textContent).toBe('城池 · 天下总览');
    const target = host.querySelector<HTMLElement>('.cities-entry')!;
    await act(async () => target.querySelector<HTMLButtonElement>('button')!.click());
    expect(props.dispatch).toHaveBeenCalledWith({ type: 'SELECT_CITY', cityId: target.dataset.cityId });
    expect(props.setModal).toHaveBeenCalledWith(null);
  });

  it('lists each required city and updates its text status with objective progress', async () => {
    const state = createGameState('yiling-221', 'cao-wei', 941);
    const props = createGameScreenProps();
    const calculateObjectiveProgress = vi.spyOn(engine, 'getScenarioObjectiveProgress');
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => renderGameScreen(state, props));
    expect(calculateObjectiveProgress).toHaveBeenCalledTimes(1);
    const list = host.querySelector('.objective-city-list')!;
    expect(list.getAttribute('aria-label')).toBe('关键城池控制情况');
    expect(list.querySelectorAll('li')).toHaveLength(3);
    expect(list.textContent).toContain('襄阳已控制');
    expect(list.textContent).toContain('江陵待夺取');
    expect(host.querySelectorAll('.map-city.objective-city')).toHaveLength(3);
    expect(host.querySelector('#map-city-jiangling')?.getAttribute('aria-label')).toContain('剧本关键城池');
    expect(host.querySelector('.objective-progress')?.getAttribute('aria-valuetext')).toBe('1 / 3 关键城池已控制');
    const nextObjective = host.querySelector<HTMLButtonElement>('.campaign-next-objective')!;
    expect(nextObjective.textContent).toContain('目标 1/3');
    expect(nextObjective.textContent).toContain('下一城 · 永安');
    await act(async () => nextObjective.click());
    expect(props.dispatch).toHaveBeenCalledWith({ type: 'SELECT_CITY', cityId: 'yongan' });
    expect(nextObjective.getAttribute('aria-label')).toBe('在地图中定位下一关键城永安');

    await act(async () => host!.querySelector<HTMLButtonElement>('.objective-city-link')!.click());
    expect(props.dispatch).toHaveBeenCalledWith({ type: 'SELECT_CITY', cityId: 'yongan' });
    expect(host.querySelector('.objective-city-link')?.getAttribute('aria-label')).toBe('在地图中选择永安，待夺取');

    const updated = structuredClone(state);
    updated.cities.jiangling.owner = updated.playerFaction;
    await act(async () => renderGameScreen(updated, props));

    expect(calculateObjectiveProgress).toHaveBeenCalledTimes(2);
    expect(host.querySelector('.objective-city-list')?.textContent).toContain('江陵已控制');
    expect(host.querySelector('.objective-progress')?.getAttribute('aria-valuenow')).toBe('2');
    expect(host.querySelector('.objective-progress')?.getAttribute('aria-valuetext')).toBe('2 / 3 关键城池已控制');
  });

  it('announces the endgame as a modal dialog and traps keyboard focus', async () => {
    const state = createGameState('yiling-221', 'cao-wei', 942);
    for (const cityId of ['yongan', 'jiangling', 'xiangyang']) state.cities[cityId].owner = state.playerFaction;
    state.phase = 'ended';
    state.outcome = 'victory';
    const props = createGameScreenProps();
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([new DOMRect()] as unknown as DOMRectList);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    await act(async () => renderGameScreen(state, props));

    const dialog = host.querySelector<HTMLElement>('[role="dialog"]')!;
    const heading = dialog.querySelector('h2')!;
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(heading.textContent).toBe('战略目标达成');
    expect(document.activeElement).toBe(dialog);
    expect(dialog.querySelector('.objective-city-list')?.textContent).toContain('永安已控制');

    const buttons = [...dialog.querySelectorAll<HTMLButtonElement>('button')];
    expect(buttons).toHaveLength(3);
    const firstButton = buttons[0];
    const lastButton = buttons[buttons.length - 1];
    const forwardTab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    await act(async () => document.dispatchEvent(forwardTab));
    expect(forwardTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(firstButton);

    const backwardTab = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    await act(async () => document.dispatchEvent(backwardTab));
    expect(backwardTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(lastButton);

    const wrappedForwardTab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    await act(async () => document.dispatchEvent(wrappedForwardTab));
    expect(wrappedForwardTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(firstButton);
  });

  it('keeps focus in the endgame dialog when battle resolution removes the battle overlay', async () => {
    const canvasContext = createCanvasContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(canvasContext as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([new DOMRect()] as unknown as DOMRectList);
    const initial = createGameState('yiling-221', 'cao-wei', 943);
    const source = initial.cities.jiangling;
    source.owner = initial.playerFaction;
    source.troops = 5000;
    initial.cities.yongan.troops = 100;
    const begun = executeCommand(initial, {
      type: 'START_ATTACK', fromId: source.id, toId: 'yongan', amount: 300,
      commanderId: initial.factions[initial.playerFaction].roster[0],
    });
    expect(begun.error).toBeUndefined();
    const battle = structuredClone(begun.state);
    battle.battle!.attacker.troops = 300;
    battle.battle!.defender.troops = 1;
    battle.battle!.defender.morale = 14;
    battle.battle!.paused = false;
    const props = createGameScreenProps();
    const renderCampaign = (state: GameState) => root!.render(createElement('main', null,
      createElement('button', { id: 'background-control' }, '背景操作'),
      createElement(GameScreen, { ...props, state }),
      state.phase === 'battle'
        ? createElement(BattleOverlay, { state, dispatch: props.dispatch, reducedMotion: false })
        : null,
    ));

    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => renderCampaign(initial));
    host.querySelector<HTMLButtonElement>('#background-control')!.focus();
    expect(document.activeElement).toBe(host.querySelector('#background-control'));

    await act(async () => renderCampaign(battle));
    expect(document.activeElement).toBe(host.querySelector('.battle-modal'));

    const capture = executeCommand(battle, { type: 'BATTLE_TICK' });
    expect(capture.state.phase).toBe('ended');
    expect(capture.state.outcome).toBe('victory');
    await act(async () => renderCampaign(capture.state));

    const endgameDialog = host.querySelector<HTMLElement>('.endgame-card[role="dialog"]')!;
    expect(host.querySelector('.battle-modal')).toBeNull();
    expect(endgameDialog).toBeTruthy();
    expect(endgameDialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(host.querySelector('#background-control'));
  });

  it('returns keyboard focus to the strategy controls after a battle retreat', async () => {
    const canvasContext = createCanvasContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(canvasContext as unknown as CanvasRenderingContext2D);
    const initial = createGameState('three-kingdoms-214', 'sun-wu', 944);
    initial.selectedCityId = 'jianye';
    initial.factions[initial.playerFaction].actionPoints = 1;
    initial.cities.jianye.troops = 6000;
    const targetId = CITIES.find((city) => city.id === 'jianye')!.neighbors
      .find((cityId) => initial.cities[cityId].owner && initial.cities[cityId].owner !== initial.playerFaction)!;
    initial.cities[targetId].troops = 5000;
    const started = executeCommand(initial, {
      type: 'START_ATTACK', fromId: 'jianye', toId: targetId, amount: 3000,
      commanderId: initial.factions[initial.playerFaction].roster[0],
    });
    expect(started.error).toBeUndefined();
    const props = createGameScreenProps();
    const renderCampaign = (state: GameState) => root!.render(createElement('main', null,
      createElement(GameScreen, { ...props, state }),
      state.phase === 'battle'
        ? createElement(BattleOverlay, { state, dispatch: props.dispatch, reducedMotion: true })
        : null,
    ));

    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => renderCampaign(initial));
    const endTurn = host.querySelector<HTMLButtonElement>('.end-turn')!;
    const attackAction = host.querySelector<HTMLButtonElement>('.city-actions .button-danger')!;
    attackAction.focus();
    expect(document.activeElement).toBe(attackAction);

    await act(async () => renderCampaign(started.state));
    expect(document.activeElement).toBe(host.querySelector('.battle-modal'));
    expect(attackAction.disabled).toBe(true);

    const retreat = executeCommand(started.state, { type: 'BATTLE_RETREAT' });
    expect(retreat.error).toBeUndefined();
    expect(retreat.state.phase).toBe('planning');
    await act(async () => renderCampaign(retreat.state));

    expect(document.activeElement).toBe(endTurn);
  });
});

function createGameScreenProps(): Omit<ComponentProps<typeof GameScreen>, 'state'> {
  const dispatch = vi.fn((_command: GameCommand) => true);
  return {
    dispatch,
    openModal: vi.fn(),
    setModal: vi.fn(),
    toast: '',
    saveStatus: '自动存档已开启',
    saveListError: '',
    onRefreshSaves: vi.fn(async () => true),
    onHome: vi.fn(),
    onNewGame: vi.fn(),
    onSave: vi.fn(),
    onSettings: vi.fn(),
    modal: null,
    saves: [],
    saveToSlot: vi.fn(),
    loadSlot: vi.fn(),
    exportCurrent: vi.fn(),
    importSaveFile: vi.fn(),
    isSaving: false,
    settings: { sound: false, reducedMotion: false, highContrast: false, largeText: false },
    setSettings: vi.fn(),
    systemReducedMotion: false,
    setToast: vi.fn(),
    cheatOpen: false,
    setCheatOpen: vi.fn(),
    automationOpen: false,
    setAutomationOpen: vi.fn(),
    executeAutomation: vi.fn(async () => ({ applied: 0 })),
  };
}

function createCanvasContext() {
  const gradient = { addColorStop: vi.fn() };
  return {
    setTransform: vi.fn(),
    createLinearGradient: vi.fn(() => gradient),
    createRadialGradient: vi.fn(() => gradient),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    drawImage: vi.fn(),
    stroke: vi.fn(),
    ellipse: vi.fn(),
    fill: vi.fn(),
    arc: vi.fn(),
    fillText: vi.fn(),
    setLineDash: vi.fn(),
  };
}
