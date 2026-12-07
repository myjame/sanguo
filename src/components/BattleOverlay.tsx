import { memo, useEffect, useId, useRef, useState } from 'react';
import { CITY_BY_ID, SEASONAL_POETICS, type Terrain } from '../data/content';
import {
  getBattlefieldTacticInfo, getFaction, getFormationModifiers, getGeneral, getSiegeDefenseMultiplier,
  getSiegePressureMultiplier, MAX_SIEGE_PRESSURE,
} from '../engine/engine';
import { DUEL_STANCES, UNIT_FORMATIONS, type BattleSide, type DuelStance, type GameState, type Order } from '../engine/types';
import { useDialogFocus } from './ModalFrame';

interface BattleOverlayProps { state: GameState; dispatch: (command: import('../engine/types').GameCommand) => void; reducedMotion: boolean }

const BATTLE_TERRAIN: Record<Terrain, { name: string; effect: string; siegeEffect?: string }> = {
  plain: { name: '平原', effect: '侧袭和骑兵主将技更强。' },
  mountain: { name: '山地', effect: '双方战力下降，侧袭更弱。', siegeEffect: '攻方战力下降，侧袭更弱。' },
  pass: { name: '关隘', effect: '双方战力下降。', siegeEffect: '攻方战力下降。' },
  river: { name: '江河', effect: '水军主将技更强。' },
  coast: { name: '沿海', effect: '水军主将技更强。' },
};

const BATTLE_PALETTE: Record<Terrain, { sky: string; horizon: string; ground: string; haze: string }> = {
  plain: { sky: '#38444a', horizon: '#776c53', ground: '#37372d', haze: 'rgba(202, 186, 143, .15)' },
  mountain: { sky: '#414d49', horizon: '#73776b', ground: '#353a35', haze: 'rgba(190, 197, 169, .2)' },
  pass: { sky: '#404a48', horizon: '#777562', ground: '#343731', haze: 'rgba(194, 190, 159, .18)' },
  river: { sky: '#40525a', horizon: '#65766e', ground: '#313b3a', haze: 'rgba(174, 197, 193, .18)' },
  coast: { sky: '#53616a', horizon: '#82745b', ground: '#393c36', haze: 'rgba(191, 195, 173, .17)' },
};

function formatBattleBonus(multiplier: number) {
  return `+${Math.round((multiplier - 1) * 1000) / 10}%`;
}

interface BattlefieldSummaryProps { terrain: Terrain; isSiege: boolean; fort: number; pressure: number }

const BattlefieldSummary = memo(function BattlefieldSummary({ terrain, isSiege, fort, pressure }: BattlefieldSummaryProps) {
  const { name, effect, siegeEffect } = BATTLE_TERRAIN[terrain];
  return (
    <dl id="battlefield-summary" className={`battlefield-summary${isSiege ? ' battlefield-summary-siege' : ''}`}>
      <div>
        <dt>地形</dt>
        <dd>
          <strong className="battlefield-value">{name}</strong>
          <span className="battlefield-effect">{isSiege ? siegeEffect ?? effect : effect}</span>
        </dd>
      </div>
      {isSiege && <>
        <div>
          <dt>城防</dt>
          <dd>
            <strong className="battlefield-value">{fort} 级</strong>
            <span className="battlefield-effect">守方战力 {formatBattleBonus(getSiegeDefenseMultiplier(fort))}</span>
          </dd>
        </div>
        <div>
          <dt>围城压力</dt>
          <dd>
            <strong className="battlefield-value">{pressure} / {MAX_SIEGE_PRESSURE}</strong>
            <span className="battlefield-effect">攻方战力 {formatBattleBonus(getSiegePressureMultiplier(pressure))}</span>
          </dd>
        </div>
      </>}
    </dl>
  );
});

function drawTerrainRelief(context: CanvasRenderingContext2D, width: number, height: number, terrain: Terrain) {
  if (terrain === 'mountain') {
    context.fillStyle = 'rgba(54, 67, 56, .28)';
    context.beginPath();
    context.moveTo(0, height * .42);
    context.lineTo(width * .24, height * .16);
    context.lineTo(width * .52, height * .34);
    context.lineTo(width * .72, height * .13);
    context.lineTo(width, height * .35);
    context.lineTo(width, height * .64);
    context.lineTo(0, height * .64);
    context.fill();

    context.fillStyle = 'rgba(85, 103, 86, .35)';
    context.beginPath();
    context.moveTo(0, height * .46);
    context.lineTo(width * .15, height * .19);
    context.lineTo(width * .28, height * .38);
    context.lineTo(width * .43, height * .11);
    context.lineTo(width * .62, height * .4);
    context.lineTo(width * .79, height * .17);
    context.lineTo(width, height * .39);
    context.lineTo(width, height * .7);
    context.lineTo(0, height * .7);
    context.lineTo(0, height * .46);
    context.fill();

    context.strokeStyle = 'rgba(222, 220, 190, .3)';
    context.lineWidth = 1.2;
    context.beginPath();
    context.moveTo(width * .15, height * .19);
    context.lineTo(width * .2, height * .3);
    context.lineTo(width * .28, height * .38);
    context.moveTo(width * .43, height * .11);
    context.lineTo(width * .49, height * .27);
    context.lineTo(width * .62, height * .4);
    context.moveTo(width * .79, height * .17);
    context.lineTo(width * .84, height * .29);
    context.lineTo(width, height * .39);
    context.stroke();
    return;
  }

  if (terrain === 'pass') {
    context.fillStyle = 'rgba(77, 91, 76, .47)';
    context.beginPath();
    context.moveTo(0, height * .67);
    context.lineTo(0, height * .2);
    context.lineTo(width * .14, height * .08);
    context.lineTo(width * .25, height * .27);
    context.lineTo(width * .37, height * .18);
    context.lineTo(width * .48, height * .49);
    context.lineTo(width * .48, height * .71);
    context.lineTo(0, height * .8);
    context.lineTo(0, height * .67);
    context.fill();

    context.beginPath();
    context.moveTo(width, height * .67);
    context.lineTo(width, height * .2);
    context.lineTo(width * .86, height * .08);
    context.lineTo(width * .75, height * .27);
    context.lineTo(width * .63, height * .18);
    context.lineTo(width * .52, height * .49);
    context.lineTo(width * .52, height * .71);
    context.lineTo(width, height * .8);
    context.lineTo(width, height * .67);
    context.fill();

    context.strokeStyle = 'rgba(219, 215, 184, .3)';
    context.lineWidth = 1.1;
    context.beginPath();
    context.moveTo(0, height * .2);
    context.lineTo(width * .14, height * .08);
    context.lineTo(width * .25, height * .27);
    context.lineTo(width * .37, height * .18);
    context.lineTo(width * .48, height * .49);
    context.moveTo(width, height * .2);
    context.lineTo(width * .86, height * .08);
    context.lineTo(width * .75, height * .27);
    context.lineTo(width * .63, height * .18);
    context.lineTo(width * .52, height * .49);
    context.stroke();
    return;
  }

  if (terrain === 'river') {
    context.fillStyle = 'rgba(89, 133, 142, .32)';
    context.beginPath();
    context.moveTo(width * .48, 0);
    context.quadraticCurveTo(width * .7, height * .22, width * .53, height * .45);
    context.quadraticCurveTo(width * .37, height * .7, width * .57, height);
    context.lineTo(width * .71, height);
    context.quadraticCurveTo(width * .52, height * .69, width * .68, height * .45);
    context.quadraticCurveTo(width * .84, height * .2, width * .6, 0);
    context.lineTo(width * .48, 0);
    context.fill();

    context.strokeStyle = 'rgba(202, 215, 195, .36)';
    context.lineWidth = 1.2;
    context.beginPath();
    context.moveTo(width * .54, height * .07);
    context.quadraticCurveTo(width * .7, height * .24, width * .57, height * .44);
    context.quadraticCurveTo(width * .44, height * .68, width * .6, height * .94);
    context.stroke();
    context.beginPath();
    context.moveTo(width * .65, height * .18);
    context.quadraticCurveTo(width * .55, height * .34, width * .65, height * .42);
    context.stroke();
    return;
  }

  if (terrain === 'coast') {
    context.fillStyle = 'rgba(84, 127, 139, .38)';
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(width, 0);
    context.lineTo(width, height * .34);
    context.quadraticCurveTo(width * .78, height * .46, width * .59, height * .38);
    context.quadraticCurveTo(width * .33, height * .27, 0, height * .43);
    context.lineTo(0, 0);
    context.fill();

    context.strokeStyle = 'rgba(225, 211, 174, .53)';
    context.lineWidth = 1.5;
    context.beginPath();
    context.moveTo(0, height * .43);
    context.quadraticCurveTo(width * .33, height * .27, width * .59, height * .38);
    context.quadraticCurveTo(width * .78, height * .46, width, height * .34);
    context.stroke();
    context.strokeStyle = 'rgba(193, 208, 196, .27)';
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(width * .1, height * .15);
    context.quadraticCurveTo(width * .24, height * .12, width * .39, height * .17);
    context.moveTo(width * .57, height * .2);
    context.quadraticCurveTo(width * .75, height * .14, width * .93, height * .2);
    context.stroke();
    return;
  }

  context.strokeStyle = 'rgba(207, 193, 151, .17)';
  context.lineWidth = 1;
  for (let row = 0; row < 4; row += 1) {
    const y = height * (.36 + row * .11);
    context.beginPath();
    context.moveTo(0, y + height * .018);
    context.quadraticCurveTo(width * .24, y - height * .035, width * .48, y);
    context.quadraticCurveTo(width * .75, y + height * .035, width, y - height * .01);
    context.stroke();
  }
}

interface CanvasMetrics { width: number; height: number; ratio: number }

function getCanvasMetrics(canvas: HTMLCanvasElement): CanvasMetrics {
  const { width, height } = canvas.getBoundingClientRect();
  return { width, height, ratio: window.devicePixelRatio || 1 };
}

function canvasMetricsChanged(previous: CanvasMetrics, next: CanvasMetrics) {
  return previous.width !== next.width || previous.height !== next.height || previous.ratio !== next.ratio;
}

interface BattleBackgroundCache {
  key: string;
  canvas: HTMLCanvasElement;
}

function drawBattleBackground(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  terrain: Terrain,
  isSiege: boolean,
) {
  const palette = BATTLE_PALETTE[terrain];
  const gradient = context.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, palette.sky);
  gradient.addColorStop(.48, palette.horizon);
  gradient.addColorStop(1, palette.ground);
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);
  context.fillStyle = 'rgba(22, 27, 24, .32)';
  context.fillRect(0, height * .73, width, height * .27);
  context.fillStyle = palette.haze;
  for (let index = 0; index < 5; index += 1) {
    context.beginPath();
    context.ellipse(width * (.12 + index * .18), height * (.18 + (index % 2) * .09), width * .12, height * .12, 0, 0, Math.PI * 2);
    context.fill();
  }
  drawTerrainRelief(context, width, height, terrain);

  if (!isSiege) return;
  context.fillStyle = 'rgba(42, 28, 23, .55)';
  context.fillRect(width * .79, height * .25, width * .08, height * .5);
  context.fillStyle = 'rgba(65, 42, 31, .78)';
  context.beginPath();
  context.moveTo(width * .77, height * .25);
  context.lineTo(width * .83, height * .16);
  context.lineTo(width * .89, height * .25);
  context.lineTo(width * .77, height * .25);
  context.fill();
  context.strokeStyle = 'rgba(52, 31, 25, .88)';
  context.lineWidth = 8;
  context.beginPath();
  context.moveTo(width * .83, height * .25);
  context.lineTo(width * .83, height * .75);
  context.stroke();
  context.lineWidth = 3;
  for (let index = 0; index < 6; index += 1) {
    context.beginPath();
    context.moveTo(width * .79, height * (.28 + index * .085));
    context.lineTo(width * .87, height * (.28 + index * .085));
    context.stroke();
  }
}

function getBattleBackground(
  canvas: HTMLCanvasElement,
  terrain: Terrain,
  isSiege: boolean,
  metrics: CanvasMetrics,
  cache: React.MutableRefObject<BattleBackgroundCache | null>,
) {
  const key = `${metrics.width}:${metrics.height}:${metrics.ratio}:${terrain}:${isSiege}`;
  if (cache.current?.key === key) return cache.current.canvas;

  cache.current = null;
  const background = canvas.ownerDocument.createElement('canvas');
  background.width = Math.max(1, Math.floor(metrics.width * metrics.ratio));
  background.height = Math.max(1, Math.floor(metrics.height * metrics.ratio));
  const context = background.getContext('2d');
  if (!context) return null;

  context.setTransform(metrics.ratio, 0, 0, metrics.ratio, 0, 0);
  drawBattleBackground(context, metrics.width, metrics.height, terrain, isSiege);
  cache.current = { key, canvas: background };
  return background;
}

function drawBattle(
  canvas: HTMLCanvasElement,
  state: GameState,
  metrics = getCanvasMetrics(canvas),
  backgroundCache: React.MutableRefObject<BattleBackgroundCache | null>,
) {
  const battle = state.battle;
  if (!battle) return;
  const { width, height, ratio } = metrics;
  const pixelWidth = Math.max(1, Math.floor(width * ratio));
  const pixelHeight = Math.max(1, Math.floor(height * ratio));
  // Assigning canvas dimensions resets its context and reallocates the backing
  // bitmap, even when the values are unchanged. Battle ticks redraw often, so
  // only resize when the layout or device-pixel ratio actually changes.
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  const context = canvas.getContext('2d');
  if (!context) return;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  const terrain = CITY_BY_ID[battle.targetCityId]?.terrain ?? 'plain';
  const background = getBattleBackground(canvas, terrain, battle.isSiege, metrics, backgroundCache);
  if (background) context.drawImage(background, 0, 0, width, height);
  else drawBattleBackground(context, width, height, terrain, battle.isSiege);
  const attackerColor = getFaction(battle.attacker.faction)?.color ?? '#a8402f';
  const defenderColor = battle.defender.faction ? getFaction(battle.defender.faction)?.color ?? '#476d88' : '#8a8174';
  const renderSide = (side: BattleSide, left: boolean, color: string) => {
    const initialTroops = left ? battle.originalAttacker : battle.originalDefender;
    // A restored army can exceed its deployment size. Keep its drawn formation bounded.
    const survival = Math.min(1, side.troops / Math.max(1, initialTroops));
    const count = side.troops > 0 ? Math.max(7, Math.round(38 * survival)) : 0;
    const front = left ? width * (.39 + (1 - survival) * .08) : width * (.61 - (1 - survival) * .08);
    context.fillStyle = color;
    for (let i = 0; i < count; i += 1) {
      const row = Math.floor(i / 10);
      const col = i % 10;
      const x = front + (left ? -1 : 1) * row * width * .023 + (col - 4.5) * width * .018;
      const y = height * (.43 + (col % 3) * .075 + row * .022);
      context.beginPath(); context.arc(x, y - 4, 3.1, 0, Math.PI * 2); context.fill();
      context.strokeStyle = 'rgba(27, 29, 27, .72)'; context.lineWidth = 2;
      context.beginPath(); context.moveTo(x, y); context.lineTo(x, y + 8); context.stroke();
      context.beginPath(); context.moveTo(x, y + 2); context.lineTo(x + (left ? 4 : -4), y + 5); context.stroke();
    }
    const bannerX = left ? width * .2 : width * .8;
    context.fillStyle = color;
    context.fillRect(bannerX - 10, height * .21, 20, 36);
    context.fillStyle = '#f4e8c5';
    context.font = 'bold 12px serif'; context.textAlign = 'center';
    context.fillText(side.order === 'charge' ? '攻' : side.order === 'hold' ? '守' : side.order === 'flank' ? '奇' : '整', bannerX, height * .21 + 23);
    if (side.formation && side.formation !== 'standard') {
      const subX = left ? bannerX + 20 : bannerX - 20;
      context.fillStyle = 'rgba(32, 36, 35, .86)';
      context.fillRect(subX - 8, height * .24, 16, 22);
      context.fillStyle = '#e7cf96';
      context.font = 'bold 10px serif';
      context.fillText(UNIT_FORMATIONS[side.formation].glyph, subX, height * .24 + 15);
    }
  };
  renderSide(battle.attacker, true, attackerColor);
  renderSide(battle.defender, false, defenderColor);
  const clash = Math.min(.48, battle.elapsedTicks / 340);
  context.strokeStyle = 'rgba(235, 211, 149, .65)';
  context.setLineDash([5, 7]); context.beginPath(); context.moveTo(width * (.5 - clash), height * .72); context.lineTo(width * (.5 + clash), height * .72); context.stroke(); context.setLineDash([]);
  const sun = context.createRadialGradient(width * .78, height * .2, 2, width * .78, height * .2, 36);
  sun.addColorStop(0, 'rgba(224, 183, 121, .48)'); sun.addColorStop(1, 'rgba(224, 183, 121, 0)');
  context.fillStyle = sun; context.fillRect(width * .64, 0, width * .28, height * .5);
}

const BattleReport = memo(function BattleReport({ logs }: { logs: readonly string[] }) {
  const [expanded, setExpanded] = useState(false);
  const historyId = useId();

  return (
    <div className="battle-report">
      {logs.length > 2 && (
        <button
          type="button"
          className="button button-ghost battle-report-toggle"
          aria-controls={historyId}
          aria-expanded={expanded}
          onClick={() => setExpanded((previous) => !previous)}
        >{expanded ? '收起战报' : '展开战报'}</button>
      )}
      <div className="battle-report-copy">
        <p className="battle-report-latest" role="status" aria-live="polite" aria-atomic="true">{logs[0] ?? '暂无战报。'}</p>
        {logs[1] && <p className="battle-report-previous">{logs[1]}</p>}
        <ul id={historyId} className="battle-report-history" aria-label="此前战报">
          {logs.slice(2, expanded ? undefined : 2).map((line, index) => <li key={`${index}-${line}`}>{line}</li>)}
        </ul>
      </div>
    </div>
  );
}, (previous, next) => previous.logs.length === next.logs.length
  && previous.logs.every((line, index) => line === next.logs[index]));

export function BattleOverlay({ state, dispatch, reducedMotion }: BattleOverlayProps) {
  const battle = state.battle;
  const headingId = useId();
  const orderHelpId = useId();
  const rallyHelpId = useId();
  const skillHelpId = useId();
  const [duelStance, setDuelStance] = useState<'' | DuelStance>('');
  const [cheatOpen, setCheatOpen] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const backgroundCacheRef = useRef<BattleBackgroundCache | null>(null);
  const lastCanvasModeRef = useRef<{ battleId: string; reducedMotion: boolean } | null>(null);
  const latestStateRef = useRef(state);
  const dialogRef = useDialogFocus(() => {
    if (battle && !battle.paused) dispatch({ type: 'BATTLE_PAUSE' });
  });
  useEffect(() => {
    if (!battle || battle.paused) return;
    const timer = window.setInterval(() => dispatch({ type: 'BATTLE_TICK' }), 310);
    return () => window.clearInterval(timer);
  }, [battle?.id, battle?.paused, battle?.speed, dispatch]);
  useEffect(() => {
    latestStateRef.current = state;
  }, [state]);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !battle) {
      lastCanvasModeRef.current = null;
      return;
    }
    const lastCanvasMode = lastCanvasModeRef.current;
    const modeChanged = !lastCanvasMode || lastCanvasMode.battleId !== battle.id || lastCanvasMode.reducedMotion !== reducedMotion;
    if (reducedMotion && !modeChanged) return;
    drawBattle(canvas, state, getCanvasMetrics(canvas), backgroundCacheRef);
    lastCanvasModeRef.current = { battleId: battle.id, reducedMotion };
  }, [battle?.id, reducedMotion, state]);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !battle) return;

    let previousMetrics = getCanvasMetrics(canvas);
    const redrawAfterResize = () => {
      const nextMetrics = getCanvasMetrics(canvas);
      if (!canvasMetricsChanged(previousMetrics, nextMetrics)) return;
      previousMetrics = nextMetrics;

      const latestState = latestStateRef.current;
      if (latestState.battle?.id === battle.id) drawBattle(canvas, latestState, nextMetrics, backgroundCacheRef);
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(redrawAfterResize);
    observer?.observe(canvas);
    window.addEventListener('resize', redrawAfterResize);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', redrawAfterResize);
    };
  }, [battle?.id]);
  useEffect(() => {
    if (!battle || battle.outcome) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.matches('input, select, textarea') || target.isContentEditable)) return;
      if (event.key === 'F2' || event.key === '`') {
        event.preventDefault();
        setCheatOpen((previous) => !previous);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [battle?.id, battle?.outcome]);
  if (!battle) return null;
  const attackerFaction = getFaction(battle.attacker.faction);
  const defenderFaction = battle.defender.faction ? getFaction(battle.defender.faction) : undefined;
  const attackerName = attackerFaction?.name ?? '我方';
  const defenderName = battle.defender.faction ? defenderFaction?.name ?? '守军' : '中立守军';
  const targetCity = state.cities[battle.targetCityId];
  const targetDefinition = CITY_BY_ID[battle.targetCityId];
  const terrain = targetDefinition?.terrain ?? 'plain';
  const terrainName = BATTLE_TERRAIN[terrain].name;
  const attackerGeneral = getGeneral(battle.attacker.commanderId);
  const attackerLieutenant = battle.attacker.lieutenantId ? getGeneral(battle.attacker.lieutenantId) : undefined;
  const defenderGeneral = getGeneral(battle.defender.commanderId);
  const defenderLieutenant = battle.defender.lieutenantId ? getGeneral(battle.defender.lieutenantId) : undefined;
  const orders: { id: Order; label: string; icon: string }[] = [
    { id: 'charge', label: '突击', icon: '⚔' }, { id: 'hold', label: '坚守', icon: '盾' }, { id: 'flank', label: '侧袭', icon: '↗' }, { id: 'rally', label: '整军', icon: '旗' },
  ];
  const rallyCooldown = battle.attacker.rallyCooldown ?? 0;
  const rallyCooling = rallyCooldown > 0;
  const rallyReady = battle.attacker.morale >= 88;
  const rallyBlockedReason = rallyCooling
    ? `冷却中，还需 ${rallyCooldown} 刻。`
    : rallyReady ? '士气充足，当前无需整军。' : undefined;
  const skillBlockedReason = !attackerGeneral
    ? '偏将代行，无法发动主将技。'
    : battle.attacker.skillCooldown > 0
      ? `主将技冷却中，还需 ${battle.attacker.skillCooldown} 刻。`
      : undefined;
  const duelBlockedReason = battle.duelUsed
    ? '本场战斗已单挑过。'
    : !attackerGeneral || !defenderGeneral
      ? '双方均有主将坐镇时方可单挑。'
      : battle.attacker.troops <= 0 || battle.defender.troops <= 0
        ? '当前兵力不足，无法单挑。'
        : undefined;
  const tactic = getBattlefieldTacticInfo(terrain);
  const tacticBlockedReason = battle.tacticUsed
    ? '本场战斗已施展过奇策。'
    : !attackerGeneral
      ? '偏将代行，无法施展战场奇策。'
      : battle.attacker.troops <= 0 || battle.defender.troops <= 0
        ? '当前兵力不足，无法施展奇策。'
        : undefined;
  const attackerFormation = battle.attacker.formation;
  const defenderFormation = battle.defender.formation;
  const formationCounter = attackerFormation
    ? getFormationModifiers(attackerFormation, defenderFormation, terrain, battle.isSiege).counterRelation
    : 'neutral';
  const renderSide = (
    name: string,
    general: string,
    troops: number,
    morale: number,
    color: string,
    reverse = false,
    formation?: BattleSide['formation'],
  ) => {
    const initialTroops = reverse ? battle.originalDefender : battle.originalAttacker;
    const safeMorale = Math.max(0, Math.min(100, morale));
    const initialStrength = Math.max(0, Math.round(initialTroops));
    const currentTroops = Math.max(0, Math.round(troops));
    const formattedTroops = currentTroops.toLocaleString();
    const troopMeterMax = Math.max(initialStrength, currentTroops);
    const troopPercent = troopMeterMax > 0 ? currentTroops / troopMeterMax * 100 : 0;
    const lostTroops = Math.max(0, initialStrength - currentTroops);
    const lossPercent = initialStrength > 0 ? Math.round(lostTroops / initialStrength * 1000) / 10 : 0;
    return (
      <div className={`battle-side ${reverse ? 'right' : ''} ${safeMorale <= 35 ? 'battle-side-low-morale' : ''}`}>
        <div className="battle-side-head"><span className="faction-mark" style={{ background: color }} /> <div><b>{name}</b><small>{general}{formation ? ` · ${UNIT_FORMATIONS[formation].name}` : ''}</small></div></div>
        <strong>{formattedTroops} <small>人</small></strong>
        <p className="battle-casualties"><span>战损 {lostTroops.toLocaleString('zh-CN')} 人</span>{' '}<span>· {lossPercent.toLocaleString('zh-CN', { maximumFractionDigits: 1 })}%</span></p>
        <div
          className="meter"
          role="progressbar"
          aria-label={`${name}剩余兵力`}
          aria-valuemin={0}
          aria-valuemax={troopMeterMax}
          aria-valuenow={currentTroops}
          aria-valuetext={`${formattedTroops} 人`}
        >
          <i className="troop-meter" style={{ width: `${troopPercent}%`, background: color }} />
        </div>
        <div className="morale-line">
          <span>士气</span>
          <div
            className="meter"
            role="progressbar"
            aria-label={`${name}士气`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(safeMorale)}
            aria-valuetext={`${Math.round(safeMorale)} 点${safeMorale <= 35 ? '，低士气' : ''}`}
          >
            <i className="morale-meter" style={{ width: `${safeMorale}%` }} />
          </div>
          <b>{Math.round(safeMorale)}</b>
          {safeMorale <= 35 && <span className="battle-morale-warning">低</span>}
        </div>
      </div>
    );
  };
  return (
    <div className="battle-scrim" role="dialog" aria-modal="true" aria-labelledby={headingId}>
      <section ref={dialogRef} className="battle-modal" tabIndex={-1}>
        <header className="battle-titlebar">
          <div><span className="eyebrow">实时战场 · {SEASONAL_POETICS[state.season]} · {battle.isSiege ? '城池攻防' : '野外交锋'}</span><h2 id={headingId}>{targetDefinition?.name ?? '战场'} · 决胜时刻</h2></div>
          <div className="battle-status">{battle.paused ? '战场暂停' : `交锋第 ${battle.elapsedTicks} 刻`}<span className="pulse-dot" /></div>
        </header>
        <div className="battle-roster-line">
          {renderSide(attackerName, `${attackerGeneral?.name ?? '无名主将'}${attackerLieutenant ? ` · 副 ${attackerLieutenant.name}` : ''}`, battle.attacker.troops, battle.attacker.morale, attackerFaction?.color ?? '#ad4f3c', false, attackerFormation)}
          <div className="battle-vs"><span>VS</span><i /> <small>{battle.isSiege ? '攻城战' : '野战'}</small>{formationCounter !== 'neutral' && <em className={`battle-counter-badge ${formationCounter === 'advantage' ? 'good' : 'bad'}`}>{formationCounter === 'advantage' ? '兵科克制' : '兵科受制'}</em>}</div>
          {renderSide(defenderName, `${defenderGeneral?.name ?? (battle.defender.faction ? '守城主将' : '城防军')}${defenderLieutenant ? ` · 副 ${defenderLieutenant.name}` : ''}`, battle.defender.troops, battle.defender.morale, defenderFaction?.color ?? (battle.defender.faction ? '#557e8e' : '#867a68'), true, defenderFormation)}
        </div>
        <canvas
          ref={canvasRef}
          className="battle-canvas"
          role="img"
          aria-label={`${attackerName}与${defenderName}在${terrainName}地形交战的示意画面`}
          aria-describedby="battlefield-summary"
        />
        <BattlefieldSummary
          terrain={terrain}
          isSiege={battle.isSiege}
          fort={targetCity?.fort ?? 0}
          pressure={targetCity?.siege ?? 0}
        />
        <div className="battle-control-panel">
          <div className="battle-orders" role="group" aria-label="战场军令" aria-describedby={orderHelpId}>
            <span className="control-label" aria-hidden="true">军令</span>
            {orders.map((order) => {
              const isRally = order.id === 'rally';
              return (
                <button
                  key={order.id}
                  className={battle.attacker.order === order.id ? 'order-active' : ''}
                  onClick={() => dispatch({ type: 'BATTLE_ORDER', order: order.id })}
                  aria-pressed={battle.attacker.order === order.id}
                  aria-label={isRally ? `整军${rallyBlockedReason ? `，${rallyBlockedReason}` : ''}` : undefined}
                  aria-describedby={isRally && rallyBlockedReason ? rallyHelpId : undefined}
                  disabled={isRally && (rallyCooling || rallyReady)}
                  title={isRally
                    ? `${rallyBlockedReason ? `${rallyBlockedReason} ` : ''}整军最多恢复 14 点士气，冷却 45 刻。`
                    : undefined}
                >
                  <b>{order.icon}</b>
                  {isRally && rallyCooling ? `整军 ${rallyCooldown}` : order.label}
                </button>
              );
            })}
          </div>
          <div className="battle-actions" role="group" aria-label="战斗操作">
            <button
              className="button button-gold"
              onClick={() => dispatch({ type: 'BATTLE_SKILL' })}
              disabled={Boolean(skillBlockedReason)}
              aria-label={attackerGeneral ? `${attackerGeneral.skill}，${skillBlockedReason ?? '发动主将技'}` : skillBlockedReason}
              aria-describedby={skillBlockedReason ? skillHelpId : undefined}
              title={skillBlockedReason}
            ><span aria-hidden="true">✦</span>{attackerGeneral
              ? `${attackerGeneral.skill}${battle.attacker.skillCooldown > 0 ? ` · 冷却 ${battle.attacker.skillCooldown}` : ''}`
              : '偏将无主将技'}</button>
            <div className="battle-duel-group">
              <select
                className="battle-duel-stance"
                aria-label="单挑架势"
                value={duelStance}
                disabled={Boolean(duelBlockedReason)}
                onChange={(event) => setDuelStance(event.target.value as '' | DuelStance)}
              >
                <option value="">临机单挑</option>
                {(Object.entries(DUEL_STANCES) as [DuelStance, (typeof DUEL_STANCES)[DuelStance]][]).map(([id, info]) => (
                  <option key={id} value={id}>{info.name}</option>
                ))}
              </select>
              <button
                className="button button-ghost battle-duel-button"
                onClick={() => dispatch(duelStance ? { type: 'BATTLE_DUEL', stance: duelStance } : { type: 'BATTLE_DUEL' })}
                disabled={Boolean(duelBlockedReason)}
                title={duelBlockedReason ?? `阵前单挑：${attackerGeneral?.name}（武 ${attackerGeneral?.stats.warfare}）对阵 ${defenderGeneral?.name}（武 ${defenderGeneral?.stats.warfare}）`}
                aria-label={duelBlockedReason ? `主将单挑，${duelBlockedReason}` : `主将单挑，${attackerGeneral?.name}对阵${defenderGeneral?.name}`}
              >{battle.duelUsed ? '已单挑' : '主将单挑'}</button>
            </div>
            <button
              className="button button-ghost battle-tactic-button"
              onClick={() => dispatch({ type: 'BATTLE_TACTIC' })}
              disabled={Boolean(tacticBlockedReason)}
              title={tacticBlockedReason ?? tactic.description}
              aria-label={tacticBlockedReason ? `${tactic.name}，${tacticBlockedReason}` : `发动战场奇策：${tactic.name}`}
            >{battle.tacticUsed ? '奇策已用' : tactic.name}</button>
            <button className="button button-ghost" onClick={() => dispatch({ type: 'BATTLE_PAUSE' })}>{battle.paused ? '▶ 继续战斗' : 'Ⅱ 暂停'}</button>
            <button className="button button-ghost" onClick={() => dispatch({ type: 'BATTLE_SPEED' })}>{battle.speed}× 速度</button>
            <button className="button button-ghost" onClick={() => dispatch({ type: 'BATTLE_AUTO_RESOLVE' })}>快速结算</button>
            <button
              className="button button-ghost battle-cheat-toggle"
              aria-expanded={cheatOpen}
              onClick={() => setCheatOpen((previous) => !previous)}
            >神策秘籍</button>
            <button className="button button-danger" onClick={() => dispatch({ type: 'BATTLE_RETREAT' })}>撤退</button>
          </div>
          {!battle.outcome && cheatOpen && (
            <div className="battle-cheat-bar" role="group" aria-label="战场秘籍">
              <button className="button button-ghost" onClick={() => dispatch({ type: 'BATTLE_CHEAT', effect: 'morale-max' })}>军心战法全满</button>
              <button className="button button-ghost" onClick={() => dispatch({ type: 'BATTLE_CHEAT', effect: 'reinforce' })}>神兵 +5000</button>
              <button className="button button-ghost" onClick={() => dispatch({ type: 'BATTLE_CHEAT', effect: 'demoralize-enemy' })}>动摇敌军</button>
              <button className="button button-ghost" onClick={() => dispatch({ type: 'BATTLE_CHEAT', effect: 'instant-win' })}>一键破敌</button>
            </div>
          )}
        </div>
        <div className="battle-bottom">
          <div className="battle-action-guidance">
            <p id={orderHelpId}>突击攻势较强，坚守可减伤；平原侧袭更强。</p>
            <small>整军最多恢复 14 点士气，冷却 45 刻。</small>
            {rallyBlockedReason && <small id={rallyHelpId}>整军暂不可用：{rallyBlockedReason}</small>}
            {skillBlockedReason && <small id={skillHelpId}>主将技暂不可用：{skillBlockedReason}</small>}
          </div>
          <BattleReport key={battle.id} logs={battle.logs} />
        </div>
      </section>
    </div>
  );
}
