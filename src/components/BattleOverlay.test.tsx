import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FactionId } from '../data/content';
import { createGameState, executeCommand, getAvailableCommanders, getGeneral } from '../engine/engine';
import type { GameState, SiegePressure } from '../engine/types';
import { BattleOverlay } from './BattleOverlay';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('manual battle commander controls', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    root = undefined;
    host = undefined;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function battleState({
    deputy = false, scenario = 'three-kingdoms-214', faction = 'sun-wu',
    fromId = 'lujiang', toId = 'shouchun', fort = 0, pressure = 0, targetOwner,
  }: { deputy?: boolean; scenario?: string; faction?: FactionId; fromId?: string; toId?: string; fort?: number; pressure?: SiegePressure; targetOwner?: FactionId } = {}) {
    const state = createGameState(scenario, faction, 1932);
    state.selectedCityId = fromId;
    state.cities[fromId].troops = 5000;
    state.cities[toId].troops = 3000;
    if (targetOwner) state.cities[toId].owner = targetOwner;
    state.cities[toId].fort = fort;
    state.cities[toId].siege = pressure;
    if (deputy) {
      for (const generalId of state.factions[state.playerFaction].roster) {
        state.generals[generalId].faction = null;
        state.generals[generalId].governorCityId = null;
      }
      state.factions[state.playerFaction].roster = [];
      for (const city of Object.values(state.cities)) if (city.owner === state.playerFaction) city.governorId = null;
    }
    const begun = executeCommand(state, {
      type: 'START_ATTACK', fromId, toId, amount: 3000,
      commanderId: getAvailableCommanders(state)[0]?.id ?? '', mode: 'manual',
    });
    expect(begun.error).toBeUndefined();
    expect(begun.state.battle).not.toBeNull();
    return begun.state;
  }

  async function mount(state: GameState, context: CanvasRenderingContext2D | null = null, reducedMotion = true) {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context);
    const dispatch = vi.fn();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(BattleOverlay, { state, dispatch, reducedMotion })));
    return dispatch;
  }

  function createTerrainCanvasContext() {
    const backgroundColors: string[] = [];
    const backgroundGradient = {
      addColorStop: vi.fn((_offset: number, color: string) => backgroundColors.push(color)),
    };
    const context = {
      setTransform: vi.fn(),
      createLinearGradient: vi.fn(() => backgroundGradient),
      createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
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
    return { context: context as unknown as CanvasRenderingContext2D, backgroundColors };
  }

  it('disables the unavailable commander skill for a deputy-led army and explains why', async () => {
    const state = battleState({ deputy: true });
    const dispatch = await mount(state);
    const skill = host!.querySelector<HTMLButtonElement>('.battle-actions .button-gold')!;
    expect(skill.disabled).toBe(true);
    expect(skill.textContent).toContain('偏将无主将技');
    expect(skill.title).toContain('偏将代行，无法发动主将技');
    expect(host!.querySelector(`#${skill.getAttribute('aria-describedby')}`)?.textContent)
      .toContain('偏将代行，无法发动主将技');
    expect(host!.querySelector('.battle-action-guidance')?.textContent)
      .toContain('主将技暂不可用：偏将代行，无法发动主将技');
    await act(async () => skill.click());
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('names the battle dialog from its visible city heading', async () => {
    await mount(battleState());

    const dialog = host!.querySelector<HTMLElement>('[role="dialog"]')!;
    const heading = host!.querySelector<HTMLHeadingElement>('.battle-titlebar h2')!;

    expect(heading.textContent).toBe('寿春 · 决胜时刻');
    expect(dialog.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(dialog.hasAttribute('aria-label')).toBe(false);
  });

  it('groups battle controls, describes tactics, and explains when rally is unavailable', async () => {
    const state = battleState();
    state.battle!.attacker.morale = 88;
    const dispatch = await mount(state);

    const orderGroup = host!.querySelector<HTMLElement>('.battle-orders')!;
    const actionGroup = host!.querySelector<HTMLElement>('.battle-actions')!;
    const rally = [...orderGroup.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.getAttribute('aria-label')?.startsWith('整军'))!;

    expect(orderGroup.getAttribute('role')).toBe('group');
    expect(orderGroup.getAttribute('aria-label')).toBe('战场军令');
    const tactics = host!.querySelector('.battle-action-guidance p')!;
    expect(tactics.id).not.toBe('');
    expect(orderGroup.getAttribute('aria-describedby')).toBe(tactics.id);
    expect(tactics.textContent).toContain('坚守可减伤');
    expect(actionGroup.getAttribute('role')).toBe('group');
    expect(actionGroup.getAttribute('aria-label')).toBe('战斗操作');
    expect(rally.disabled).toBe(true);
    expect(rally.getAttribute('aria-label')).toContain('士气充足');
    expect(host!.querySelector(`#${rally.getAttribute('aria-describedby')}`)?.textContent)
      .toContain('士气充足');
    expect(rally.title).toContain('士气充足');
    await act(async () => rally.click());
    expect(dispatch).not.toHaveBeenCalled();

    const cooling = structuredClone(state);
    cooling.battle!.attacker.morale = 50;
    cooling.battle!.attacker.rallyCooldown = 20;
    await act(async () => root!.render(createElement(BattleOverlay, { state: cooling, dispatch, reducedMotion: true })));
    const coolingRally = [...host!.querySelectorAll<HTMLButtonElement>('.battle-orders button')]
      .find((button) => button.getAttribute('aria-label')?.startsWith('整军'))!;
    expect(coolingRally.disabled).toBe(true);
    expect(coolingRally.getAttribute('aria-label')).toContain('还需 20 刻');
    expect(host!.querySelector(`#${coolingRally.getAttribute('aria-describedby')}`)?.textContent)
      .toContain('还需 20 刻');
  });

  it('keeps real commander skills usable and disables them during cooldown', async () => {
    const state = battleState();
    const dispatch = await mount(state);
    const skill = host!.querySelector<HTMLButtonElement>('.battle-actions .button-gold')!;
    expect(skill.disabled).toBe(false);
    expect(skill.textContent).toContain(getGeneral(state.battle!.attacker.commanderId)!.skill);
    await act(async () => skill.click());
    expect(dispatch).toHaveBeenCalledExactlyOnceWith({ type: 'BATTLE_SKILL' });

    const cooling = structuredClone(state);
    cooling.battle!.attacker.skillCooldown = 20;
    await act(async () => root!.render(createElement(BattleOverlay, { state: cooling, dispatch, reducedMotion: true })));
    const coolingSkill = host!.querySelector<HTMLButtonElement>('.battle-actions .button-gold')!;
    const skillName = getGeneral(cooling.battle!.attacker.commanderId)!.skill;
    expect(coolingSkill.disabled).toBe(true);
    expect(coolingSkill.textContent).toContain(skillName);
    expect(coolingSkill.textContent).toContain('冷却 20');
    expect(coolingSkill.getAttribute('aria-label')).toContain(skillName);
    expect(coolingSkill.title).toContain('还需 20 刻');
    expect(host!.querySelector(`#${coolingSkill.getAttribute('aria-describedby')}`)?.textContent)
      .toContain('主将技冷却中，还需 20 刻');
    await act(async () => coolingSkill.click());
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it('renders an empty garrison as a finite zero-width troop meter with accurate accessible values', async () => {
    const state = battleState();
    state.cities.shouchun.troops = 0;
    state.battle!.originalDefender = 0;
    state.battle!.defender.troops = 0;
    await mount(state);
    const meter = host!.querySelector<HTMLElement>('.battle-side.right [role="progressbar"]')!;
    expect(meter.getAttribute('aria-label')).toBe('曹魏剩余兵力');
    expect(meter.getAttribute('aria-valuemin')).toBe('0');
    expect(meter.getAttribute('aria-valuemax')).toBe('0');
    expect(meter.getAttribute('aria-valuenow')).toBe('0');
    expect(meter.getAttribute('aria-valuetext')).toBe('0 人');
    expect(meter.querySelector<HTMLElement>('.troop-meter')!.style.width).toBe('0%');
    expect(host!.querySelector<HTMLElement>('.battle-side:not(.right) .troop-meter')!.style.width).toBe('100%');
    expect(host!.querySelector('.battle-side.right .battle-casualties')!.textContent).toBe('战损 0 人 · 0%');
    expect(host!.querySelector('.battle-side.right .battle-casualties')!.textContent).not.toMatch(/NaN|Infinity/);
  });

  it('keeps a paused battlefield canvas sharp after layout and pixel-ratio changes', async () => {
    let width = 540;
    let height = 260;
    vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect')
      .mockImplementation(() => new DOMRect(0, 0, width, height));

    class ResizeObserverMock {
      static current: ResizeObserverMock | undefined;
      readonly observe = vi.fn();
      readonly disconnect = vi.fn();

      constructor(private readonly onResize: () => void) {
        ResizeObserverMock.current = this;
      }

      trigger() {
        this.onResize();
      }
    }

    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    const pixelRatioDescriptor = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
    try {
      Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 1 });
      const { context } = createTerrainCanvasContext();
      await mount(battleState(), context, true);
      const canvas = host!.querySelector<HTMLCanvasElement>('.battle-canvas')!;
      const observer = ResizeObserverMock.current!;
      expect(observer.observe).toHaveBeenCalledWith(canvas);
      expect(canvas.width).toBe(540);
      expect(canvas.height).toBe(260);
      expect(context.createLinearGradient).toHaveBeenCalledOnce();
      expect(vi.mocked(context.drawImage).mock.lastCall?.[0]).toMatchObject({ width: 540, height: 260 });
      expect(vi.mocked(context.drawImage).mock.lastCall?.slice(1)).toEqual([0, 0, 540, 260]);

      width = 340;
      height = 190;
      observer.trigger();
      expect(canvas.width).toBe(340);
      expect(canvas.height).toBe(190);
      expect(context.createLinearGradient).toHaveBeenCalledTimes(2);
      expect(vi.mocked(context.drawImage).mock.lastCall?.[0]).toMatchObject({ width: 340, height: 190 });
      expect(vi.mocked(context.drawImage).mock.lastCall?.slice(1)).toEqual([0, 0, 340, 190]);
      observer.trigger();
      expect(context.createLinearGradient).toHaveBeenCalledTimes(2);
      expect(context.drawImage).toHaveBeenCalledTimes(2);

      Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 2 });
      await act(async () => window.dispatchEvent(new Event('resize')));
      expect(canvas.width).toBe(680);
      expect(canvas.height).toBe(380);
      expect(context.setTransform).toHaveBeenLastCalledWith(2, 0, 0, 2, 0, 0);
      expect(context.createLinearGradient).toHaveBeenCalledTimes(3);
      expect(vi.mocked(context.drawImage).mock.lastCall?.[0]).toMatchObject({ width: 680, height: 380 });
      expect(vi.mocked(context.drawImage).mock.lastCall?.slice(1)).toEqual([0, 0, 340, 190]);
    } finally {
      if (pixelRatioDescriptor) Object.defineProperty(window, 'devicePixelRatio', pixelRatioDescriptor);
      else Reflect.deleteProperty(window, 'devicePixelRatio');
    }
  });

  it('reuses the terrain artwork across battle ticks and rebuilds it when the terrain changes', async () => {
    const state = battleState({ fromId: 'guiyang', toId: 'changsha' });
    state.battle!.paused = false;
    const { context } = createTerrainCanvasContext();
    const dispatch = await mount(state, context, false);

    expect(context.createLinearGradient).toHaveBeenCalledOnce();
    expect(context.ellipse).toHaveBeenCalledTimes(5);

    let nextState = executeCommand(state, { type: 'BATTLE_TICK' }).state;
    const firstTickState = nextState;
    await act(async () => root!.render(createElement(BattleOverlay, { state: nextState, dispatch, reducedMotion: false })));
    nextState = executeCommand(nextState, { type: 'BATTLE_TICK' }).state;
    await act(async () => root!.render(createElement(BattleOverlay, { state: nextState, dispatch, reducedMotion: false })));

    const expectedFormations = [state, firstTickState, nextState].reduce((total, sample) => {
      const battle = sample.battle!;
      return total + [
        [battle.attacker.troops, battle.originalAttacker],
        [battle.defender.troops, battle.originalDefender],
      ].reduce((sideTotal, [troops, initialTroops]) => sideTotal + (troops > 0
        ? Math.max(7, Math.round(38 * Math.min(1, troops / Math.max(1, initialTroops))))
        : 0), 0);
    }, 0);
    expect(context.createLinearGradient).toHaveBeenCalledOnce();
    expect(context.ellipse).toHaveBeenCalledTimes(5);
    expect(context.drawImage).toHaveBeenCalledTimes(3);
    expect(context.arc).toHaveBeenCalledTimes(expectedFormations);

    const mountainBattle = battleState({ fromId: 'guiyang', toId: 'lingling' });
    await act(async () => root!.render(createElement(BattleOverlay, { state: mountainBattle, dispatch, reducedMotion: false })));

    expect(context.createLinearGradient).toHaveBeenCalledTimes(2);
    expect(context.ellipse).toHaveBeenCalledTimes(10);
    expect(context.drawImage).toHaveBeenCalledTimes(4);

    const siegeBattle = structuredClone(mountainBattle);
    siegeBattle.battle!.isSiege = !siegeBattle.battle!.isSiege;
    await act(async () => root!.render(createElement(BattleOverlay, { state: siegeBattle, dispatch, reducedMotion: false })));

    expect(context.createLinearGradient).toHaveBeenCalledTimes(3);
    expect(context.ellipse).toHaveBeenCalledTimes(15);
    expect(context.drawImage).toHaveBeenCalledTimes(5);
  });

  it('shows zero losses for newly deployed armies without adding a live announcement on every tick', async () => {
    await mount(battleState());
    const reports = [...host!.querySelectorAll('.battle-casualties')];
    expect(reports.map((report) => report.textContent)).toEqual(['战损 0 人 · 0%', '战损 0 人 · 0%']);
    expect(reports.every((report) => !report.hasAttribute('aria-live') && !report.hasAttribute('role'))).toBe(true);
    expect(host!.querySelectorAll('[role="status"]')).toHaveLength(1);
  });

  it('expands the eight-line battle report and keeps the latest announcement current', async () => {
    const state = battleState();
    const olderReports = Array.from({ length: 7 }, (_, index) => `战报 ${index + 2}`);
    state.battle!.logs = ['战报 1', ...olderReports];
    await mount(state);

    const toggle = host!.querySelector<HTMLButtonElement>('.battle-report-toggle')!;
    const history = host!.querySelector<HTMLUListElement>('.battle-report-history')!;
    const previousReport = host!.querySelector<HTMLParagraphElement>('.battle-report-previous')!;
    expect(toggle.textContent).toBe('展开战报');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBe(history.id);
    expect(previousReport.textContent).toBe(olderReports[0]);
    expect(history.children).toHaveLength(0);

    await act(async () => toggle.click());
    expect(toggle.textContent).toBe('收起战报');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect([...history.children].map((line) => line.textContent)).toEqual(olderReports.slice(1));
    expect(host!.querySelector('[role="status"][aria-live="polite"]')?.textContent).toBe('战报 1');

    const updatedState = structuredClone(state);
    updatedState.battle!.logs.unshift('最新战报');
    updatedState.battle!.logs.length = 8;
    await act(async () => root!.render(createElement(BattleOverlay, {
      state: updatedState,
      dispatch: vi.fn(),
      reducedMotion: true,
    })));

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(host!.querySelector('[role="status"][aria-live="polite"]')?.textContent).toBe('最新战报');
    expect(previousReport.textContent).toBe('战报 1');
    expect(history.children).toHaveLength(6);
    expect([...history.children].map((line) => line.textContent)).toEqual(olderReports.slice(0, 6));
  });

  it('displays each army’s lost soldiers and percentage to at most one decimal place', async () => {
    const state = battleState();
    state.battle!.attacker.troops = 2123;
    state.battle!.defender.troops = 2633;
    const dispatch = await mount(state);
    expect(host!.querySelector('.battle-side:not(.right) .battle-casualties')!.textContent).toBe('战损 877 人 · 29.2%');
    expect(host!.querySelector('.battle-side.right .battle-casualties')!.textContent).toBe('战损 367 人 · 12.2%');
    const attackerMeter = host!.querySelector('.battle-side:not(.right) [role="progressbar"]')!;
    expect(attackerMeter.getAttribute('aria-valuenow')).toBe('2123');
    expect(attackerMeter.getAttribute('aria-valuemax')).toBe('3000');

    const recovered = structuredClone(state);
    recovered.battle!.attacker.troops = 3200;
    recovered.battle!.defender.troops = 0;
    await act(async () => root!.render(createElement(BattleOverlay, { state: recovered, dispatch, reducedMotion: true })));
    expect(host!.querySelector('.battle-side:not(.right) .battle-casualties')!.textContent).toBe('战损 0 人 · 0%');
    expect(host!.querySelector('.battle-side.right .battle-casualties')!.textContent).toBe('战损 3,000 人 · 100%');
    expect(attackerMeter.getAttribute('aria-valuenow')).toBe('3200');
    expect(attackerMeter.getAttribute('aria-valuemax')).toBe('3200');
  });

  it('limits canvas soldiers to full-strength formations for overstrength armies', async () => {
    const state = battleState();
    const { context } = createTerrainCanvasContext();
    const dispatch = await mount(state, context, false);
    expect(context.arc).toHaveBeenCalledTimes(76);

    const restored = structuredClone(state);
    restored.battle!.attacker.troops = 12_000;
    restored.battle!.defender.troops = 18_000;
    vi.mocked(context.arc).mockClear();
    await act(async () => root!.render(createElement(BattleOverlay, { state: restored, dispatch, reducedMotion: false })));

    expect(context.arc).toHaveBeenCalledTimes(76);
  });

  it.each([
    { fromId: 'lujiang', toId: 'shouchun', terrain: '江河', effect: '水军主将技更强。' },
    { fromId: 'guiyang', toId: 'lingling', terrain: '山地', effect: '双方战力下降，侧袭更弱。' },
    { fromId: 'guiyang', toId: 'changsha', terrain: '平原', effect: '侧袭和骑兵主将技更强。' },
    { fromId: 'xiangyang', toId: 'wan', faction: 'shu-han' as const, terrain: '关隘', effect: '双方战力下降。' },
    { fromId: 'wujun', toId: 'kuaiji', targetOwner: 'cao-wei' as const, terrain: '沿海', effect: '水军主将技更强。' },
  ])('describes $terrain and omits siege bonuses in a field battle', async ({ terrain, effect, ...location }) => {
    const state = battleState({ ...location, pressure: 2, fort: 1 });
    expect(state.battle!.isSiege).toBe(false);
    await mount(state);
    const summary = host!.querySelector('.battlefield-summary')!;
    expect([...summary.querySelectorAll('dt')].map((term) => term.textContent)).toEqual(['地形']);
    expect([...summary.querySelector('dd')!.children].map((part) => part.textContent)).toEqual([terrain, effect]);
    expect(summary.hasAttribute('aria-live')).toBe(false);
    expect(host!.querySelector('.battle-action-guidance p')?.textContent).toBe('突击攻势较强，坚守可减伤；平原侧袭更强。');
    expect(host!.querySelector('.battle-action-guidance small')?.textContent).toBe('整军最多恢复 14 点士气，冷却 45 刻。');
  });

  it('shows the actual siege bonuses and updates them when the battlefield state changes', async () => {
    const location = { fromId: 'guiyang', toId: 'lingling' };
    const state = battleState({ ...location, fort: 3, pressure: 2 });
    expect(state.battle!.isSiege).toBe(true);
    const dispatch = await mount(state);
    const summary = host!.querySelector('.battlefield-summary')!;
    const values = () => [...summary.querySelectorAll('dd')].map((description) =>
      [...description.children].map((part) => part.textContent).join(' '));
    expect([...summary.querySelectorAll('dt')].map((term) => term.textContent)).toEqual(['地形', '城防', '围城压力']);
    expect(values()).toEqual(['山地 攻方战力下降，侧袭更弱。', '3 级 守方战力 +23.5%', '2 / 3 攻方战力 +16%']);

    const reloaded = battleState({ ...location, fort: 4, pressure: 0 });
    await act(async () => root!.render(createElement(BattleOverlay, { state: reloaded, dispatch, reducedMotion: true })));
    expect(values()).toEqual(['山地 攻方战力下降，侧袭更弱。', '4 级 守方战力 +26%', '0 / 3 攻方战力 +0%']);
  });

  it.each([
    {
      terrain: '平原', colors: ['#38444a', '#776c53', '#37372d'], curved: true,
      location: { fromId: 'guiyang', toId: 'changsha' },
    },
    {
      terrain: '山地', colors: ['#414d49', '#73776b', '#353a35'], curved: false,
      location: { fromId: 'guiyang', toId: 'lingling' },
    },
    {
      terrain: '关隘', colors: ['#404a48', '#777562', '#343731'], curved: false,
      location: { faction: 'shu-han' as const, fromId: 'xiangyang', toId: 'shangyong' },
    },
    {
      terrain: '江河', colors: ['#40525a', '#65766e', '#313b3a'], curved: true,
      location: { fromId: 'lujiang', toId: 'shouchun' },
    },
    {
      terrain: '沿海', colors: ['#53616a', '#82745b', '#393c36'], curved: true,
      location: { fromId: 'wujun', toId: 'kuaiji', targetOwner: 'cao-wei' as const },
    },
  ])('paints the $terrain battlefield and names it for assistive technology', async ({ terrain, colors, curved, location }) => {
    const state = battleState(location);
    expect(state.battle!.isSiege).toBe(false);
    const { context, backgroundColors } = createTerrainCanvasContext();
    await mount(state, context, false);

    expect(backgroundColors).toEqual(colors);
    const canvas = host!.querySelector('.battle-canvas')!;
    expect(canvas.getAttribute('role')).toBe('img');
    expect(canvas.getAttribute('aria-label')).toContain(`在${terrain}地形交战`);
    expect(canvas.getAttribute('aria-describedby')).toBe('battlefield-summary');
    expect(host!.querySelector('#battlefield-summary .battlefield-value')?.textContent).toBe(terrain);
    if (curved) expect(context.quadraticCurveTo).toHaveBeenCalled();
    else expect(context.quadraticCurveTo).not.toHaveBeenCalled();
  });

  it('offers commander duel once per battle and disables after duelUsed is true', async () => {
    const state = battleState({ fromId: 'lujiang', toId: 'shouchun', targetOwner: 'cao-wei' });
    const dispatch = await mount(state);
    const duelButton = host!.querySelector<HTMLButtonElement>('.battle-duel-button')!;
    expect(duelButton.disabled).toBe(false);
    expect(duelButton.textContent).toBe('主将单挑');
    await act(async () => duelButton.click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'BATTLE_DUEL' });

    const usedState = structuredClone(state);
    usedState.battle!.duelUsed = true;
    await act(async () => root!.render(createElement(BattleOverlay, { state: usedState, dispatch, reducedMotion: true })));
    const usedButton = host!.querySelector<HTMLButtonElement>('.battle-duel-button')!;
    expect(usedButton.disabled).toBe(true);
    expect(usedButton.textContent).toBe('已单挑');
  });

  it('supports duel stance selection and terrain-based battlefield tactics', async () => {
    const state = battleState({ fromId: 'lujiang', toId: 'shouchun', targetOwner: 'cao-wei' });
    state.battle!.attacker.formation = 'crossbow';
    state.battle!.defender.formation = 'halberd';
    const { context } = createTerrainCanvasContext();
    const dispatch = await mount(state, context, false);

    const stanceSelect = host!.querySelector<HTMLSelectElement>('.battle-duel-stance')!;
    await act(async () => {
      stanceSelect.value = 'swift';
      stanceSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => host!.querySelector<HTMLButtonElement>('.battle-duel-button')!.click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'BATTLE_DUEL', stance: 'swift' });

    const tacticButton = host!.querySelector<HTMLButtonElement>('.battle-tactic-button')!;
    expect(tacticButton.disabled).toBe(false);
    expect(tacticButton.textContent).toBe('水计决堤');
    await act(async () => tacticButton.click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'BATTLE_TACTIC' });

    const usedTactic = structuredClone(state);
    usedTactic.battle!.tacticUsed = true;
    await act(async () => root!.render(createElement(BattleOverlay, { state: usedTactic, dispatch, reducedMotion: true })));
    const disabledTactic = host!.querySelector<HTMLButtonElement>('.battle-tactic-button')!;
    expect(disabledTactic.disabled).toBe(true);
    expect(disabledTactic.textContent).toBe('奇策已用');
  });

  it('toggles the collapsible battle cheat quickbar and dispatches BATTLE_CHEAT actions', async () => {
    const state = battleState({ fromId: 'lujiang', toId: 'shouchun', targetOwner: 'cao-wei' });
    const dispatch = await mount(state);
    expect(host!.querySelector('.battle-cheat-bar')).toBeNull();

    const toggle = host!.querySelector<HTMLButtonElement>('.battle-cheat-toggle')!;
    await act(async () => toggle.click());
    expect(host!.querySelector('.battle-cheat-bar')).not.toBeNull();
    expect(host!.querySelectorAll('[role="status"]')).toHaveLength(1);

    const findCheatBtn = (label: string) => [...host!.querySelectorAll<HTMLButtonElement>('.battle-cheat-bar button')]
      .find((btn) => btn.textContent === label)!;
    await act(async () => findCheatBtn('军心战法全满').click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'BATTLE_CHEAT', effect: 'morale-max' });
    await act(async () => findCheatBtn('神兵 +5000').click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'BATTLE_CHEAT', effect: 'reinforce' });
    await act(async () => findCheatBtn('动摇敌军').click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'BATTLE_CHEAT', effect: 'demoralize-enemy' });
    await act(async () => findCheatBtn('一键破敌').click());
    expect(dispatch).toHaveBeenCalledWith({ type: 'BATTLE_CHEAT', effect: 'instant-win' });
  });
});
