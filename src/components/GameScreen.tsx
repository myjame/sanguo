import { memo, useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react';
import { CITIES, CITY_BY_ID, CITY_LANDMARKS, FACTIONS, SCENARIOS, SEASONAL_POETICS, type FactionId } from '../data/content';
import {
  getAdjacentAttackTargets, getAvailableGeneralCount, getCityIncome, getCityOrderEfficiency,
  getFaction, getFactionEconomy, getFactionMaxActions, getGeneral, getNextImperialRank, getOwnedCities,
  getRecruitTroopCost, getScenarioObjectiveProgress, getTroopTotal, getActiveScout, getScoutDepartureCity, getActiveMuster,
} from '../engine/engine';
import type { SaveMetadata, SaveSlot } from '../engine/storage';
import {
  BUILDING_COSTS, CITY_SPECIALTIES, CONSCRIPT_COST, DRILL_COST, REST_COST, FORAGE_MIN_MORALE, FORAGE_MIN_TROOPS, FORAGE_MORALE_DROP, FORAGE_YIELD, FORT_CAP, REPAIR_COST, BORDER_MARKET_COST, SETTLE_COST, TRIBUTE_COST, MOUNT_COST, HARASS_COST, DREDGE_COST, LEVY_COST, DISBAND_COST, SURVEY_COST, GOVERN_COST, DAREDEVIL_COST, MINT_COST, OXEN_COST, SALT_COST, FARM_COST, HERB_COST, BEACON_COST, GRAIN_SALE, ARCHERY_COST, COURTESY_COST, DEVELOP_CAP, DEVELOP_COST, TARIFF_COST, HUNT_COST, VOLUNTEER_COST, FISH_COST, BANQUET_COST, FEAST_COST, TRIAGE_COST, GRANARY_CAP, GRANARY_DEPOSIT, GRANARY_RESERVE, IMPERIAL_RANKS, MAX_CITY_RECRUITMENT_TROOPS, MUSTER_GOLD_COST, PATROL_COST, RELIEF_COST, SCOUT_GOLD_COST, SEASONS, TRAIN_TROOPS_COST,
  type CityBuilding, type GameCommand, type GameState,
} from '../engine/types';
import type { Settings, SettingsSetter } from '../app-types';
import { formatCurrency as currency } from '../formatting';
import { WorldMap } from './WorldMap';
import { getMapCityOrders, getMapSecondaryOrders, type MapCityAction, type MapCityOrder } from './MapCityMenu';
import { CityOverviewModal, type CityOverviewTab } from './CityOverviewModal';
import {
  AttackModal, BuildModal, DiplomacyModal, GeneralRosterModal, MoveModal, RecruitModal,
  StratagemModal, TechnologyModal, type ModalKind,
} from './StrategyModals';
import { SettingsModal } from './SettingsModal';
import { SaveModal } from './SaveModal';
import { CheatModal } from './CheatModal';
import { AutomationModal } from './AutomationModal';
import { HistoricalEventModal } from './HistoricalEventModal';
import { CampaignEffects } from './CampaignEffects';
import { ChallengeModal } from './ChallengeModal';
import { ChronicleModal } from './ChronicleModal';
import { CodexModal } from './CodexModal';
import { CourtModal } from './CourtModal';
import { CustomHeroModal } from './CustomHeroModal';
import { CommandPalette } from './CommandPalette';
import type { AchievementStore } from '../engine/achievements';
import type { CustomGeneralDefinition } from '../engine/custom-generals';
import { encodeVictorySeal } from '../engine/challenge-code';
import { copyTextOfflineSafe } from '../utils/clipboard';
import { EconomyOverview } from './EconomyOverview';
import { Frame, useDialogFocus } from './ModalFrame';

const BUILDING_GLYPHS: Record<CityBuilding, string> = {
  farm: '田',
  market: '市',
  barracks: '营',
  wall: '城',
  academy: '学',
};
const FACTIONS_BY_ID = new Map(FACTIONS.map((faction) => [faction.id, faction]));

export interface GameScreenProps {
  state: GameState;
  dispatch: (command: GameCommand) => boolean;
  openModal: (modal: ModalKind) => void;
  setModal: (modal: ModalKind) => void;
  toast: string;
  saveStatus: string;
  saveListError: string;
  onRefreshSaves: () => Promise<boolean>;
  onHome: () => void;
  onNewGame: () => void;
  onSave: () => void;
  onSettings: () => void;
  modal: ModalKind;
  saves: SaveMetadata[];
  saveToSlot: (slot: SaveSlot) => void;
  loadSlot: (slot: SaveSlot) => void;
  exportCurrent: () => void;
  importSaveFile: (file: File) => void;
  isSaving: boolean;
  settings: Settings;
  setSettings: SettingsSetter;
  systemReducedMotion: boolean;
  setToast: (value: string) => void;
  cheatOpen: boolean;
  setCheatOpen: (value: boolean) => void;
  automationOpen: boolean;
  setAutomationOpen: (value: boolean) => void;
  onStartChallenge?: (nextState: GameState) => void;
  canUndo?: boolean;
  onUndo?: () => boolean;
  onQuickSave?: () => void;
  onQuickLoad?: () => void;
  customHeroes?: CustomGeneralDefinition[];
  onSaveCustomHeroes?: (next: CustomGeneralDefinition[]) => void;
  achievements?: AchievementStore;
  onRefreshAchievements?: () => void;
  executeAutomation: (commands: GameCommand[], onProgress: (applied: number, total: number) => void, signal: AbortSignal) => Promise<{ applied: number; error?: string }>;
}

function areGameScreenPropsEqual(previous: GameScreenProps, next: GameScreenProps) {
  const sameBattle = previous.state.phase === 'battle'
    && next.state.phase === 'battle'
    && previous.state.battle?.id === next.state.battle?.id;
  if (!sameBattle) return false;

  // While a battle is active, its sibling overlay owns updates to the battle-only state.
  return (Object.keys(previous) as Array<keyof GameScreenProps>)
    .every((key) => key === 'state' || previous[key] === next[key]);
}

function ScenarioObjectiveCityList({ state, objective, onSelectCity }: {
  state: GameState;
  objective: ReturnType<typeof getScenarioObjectiveProgress>;
  onSelectCity?: (cityId: string) => void;
}) {
  if (!objective.requiredCityIds.length) return null;

  return <ul className="objective-city-list" aria-label="关键城池控制情况">
    {objective.requiredCityIds.map((cityId) => {
      const city = CITIES.find((definition) => definition.id === cityId);
      const controlled = state.cities[cityId]?.owner === state.playerFaction;
      return <li key={cityId}>
        {onSelectCity
          ? <button className="objective-city-link" aria-label={`在地图中选择${city?.name ?? cityId}，${controlled ? '已控制' : '待夺取'}`} onClick={() => onSelectCity(cityId)}>{city?.name ?? cityId}</button>
          : <span>{city?.name ?? cityId}</span>}
        <span className={controlled ? 'objective-city-status controlled' : 'objective-city-status needed'}>{controlled ? '已控制' : '待夺取'}</span>
      </li>;
    })}
  </ul>;
}

function EndgameDialog({ state, onNewGame, onSave }: { state: GameState; onNewGame: () => void; onSave: () => void }) {
  const dialogRef = useDialogFocus();
  const headingId = useId();
  const [sealNote, setSealNote] = useState('');
  const owned = getOwnedCities(state);
  const objective = getScenarioObjectiveProgress(state);
  const objectiveVictory = state.outcome === 'victory' && owned.length < CITIES.length;
  const outcomeTitle = state.outcome === 'victory'
    ? objectiveVictory ? '战略目标达成' : '天下归一'
    : '大势已去';
  const outcomeCopy = state.outcome === 'victory'
    ? objectiveVictory ? '剧本目标达成。' : '群雄逐鹿，最终由你写下结局。'
    : '最后的城池失守，但史书仍可重开一页。';
  const copyVictorySeal = async () => {
    const code = encodeVictorySeal(state, owned.length);
    const copied = await copyTextOfflineSafe(code);
    setSealNote(copied ? '已复制 QXM1 捷报铭文，可在战帖擂台验印比较！' : code);
  };

  return <div className="endgame-scrim"><section ref={dialogRef} className="endgame-card" role="dialog" aria-modal="true" aria-labelledby={headingId} tabIndex={-1}>
    <span className="endgame-seal" aria-hidden="true">{state.outcome === 'victory' ? objectiveVictory ? '策' : '统' : '败'}</span>
    <span className="eyebrow">战役终局 · {state.scenarioName}</span>
    <h2 id={headingId}>{outcomeTitle}</h2>
    <p>{state.outcome === 'victory' && objectiveVictory
      ? `掌控${objective.requiredCityIds.map((cityId) => CITIES.find((city) => city.id === cityId)?.name ?? cityId).join('、')}，${outcomeCopy}`
      : outcomeCopy}</p>
    <ScenarioObjectiveCityList state={state} objective={objective}/>
    <div className="endgame-stats"><span>{state.year} 年<b>终局之年</b></span><span>{owned.length} 座<b>最终城池</b></span><span>{state.turn} 回合<b>运筹岁月</b></span></div>
    <button className="button button-gold button-large" onClick={onNewGame}>再开新局</button>
    <button className="button button-ghost" onClick={onSave}>保存终局</button>
    <button type="button" className="button button-ghost endgame-seal-btn" onClick={() => { void copyVictorySeal(); }}>复制捷报铭文 (QXM1)</button>
    {sealNote && <small className="endgame-seal-note">{sealNote}</small>}
  </section></div>;
}

export const GameScreen = memo(function GameScreen({
  state, dispatch, openModal, setModal, toast, saveStatus, saveListError, onRefreshSaves, onHome, onNewGame, onSave, onSettings, modal, saves,
  saveToSlot, loadSlot, exportCurrent, importSaveFile, isSaving, settings, setSettings, systemReducedMotion, setToast, cheatOpen, setCheatOpen,
  automationOpen, setAutomationOpen, executeAutomation, onStartChallenge,
  canUndo = false, onUndo, onQuickSave, onQuickLoad,
  customHeroes = [], onSaveCustomHeroes, achievements, onRefreshAchievements,
}: GameScreenProps) {
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [troopAmount, setTroopAmount] = useState(500);
  const [orderGroup, setOrderGroup] = useState<(typeof orderGroups)[number]>('常用');
  const [cityDetails, setCityDetails] = useState(false);
  const [cityOverviewTab, setCityOverviewTab] = useState<CityOverviewTab>('cities');
  const [mapOrderTarget, setMapOrderTarget] = useState<{ order: MapCityOrder | 'stratagem'; cityId: string } | null>(null);
  const endTurnButtonRef = useRef<HTMLButtonElement>(null);
  const continueActionButtonRef = useRef<HTMLButtonElement>(null);
  const { owned, ownedCountByFaction } = useMemo(() => {
    const ownedCountByFaction = Object.fromEntries(FACTIONS.map((item) => [item.id, 0])) as Record<FactionId, number>;
    const owned: ReturnType<typeof getOwnedCities> = [];
    for (const city of Object.values(state.cities)) {
      if (!city.owner) continue;
      ownedCountByFaction[city.owner] += 1;
      if (city.owner === state.playerFaction) owned.push(city);
    }
    return { owned, ownedCountByFaction };
  }, [state.cities, state.playerFaction]);
  const scenario = SCENARIOS.find((item) => item.id === state.scenarioId) ?? SCENARIOS[0];
  const objectiveProgress = useMemo(
    () => getScenarioObjectiveProgress(state),
    [state.cities, state.playerFaction, state.scenarioId],
  );
  const controlledObjectiveCityIds = new Set(objectiveProgress.controlledCityIds);
  const nextObjectiveCityId = objectiveProgress.requiredCityIds.find((cityId) => !controlledObjectiveCityIds.has(cityId));
  const nextObjectiveCityName = nextObjectiveCityId ? CITY_BY_ID[nextObjectiveCityId]?.name : undefined;
  const faction = FACTIONS_BY_ID.get(state.playerFaction)!;
  const city = state.cities[state.selectedCityId];
  const cityDef = CITY_BY_ID[city.id]!;
  const governor = city.governorId ? getGeneral(city.governorId) : undefined;
  const governorState = city.governorId ? state.generals[city.governorId] : undefined;
  const activeEnemies = useMemo(
    () => FACTIONS.filter((item) => item.id !== state.playerFaction
      && state.factions[item.id].active && ownedCountByFaction[item.id] > 0),
    [state.factions, state.playerFaction, ownedCountByFaction],
  );
  const { targets: attackTargets, hasProtectedNeighbors } = useMemo(
    () => getAdjacentAttackTargets(state, state.selectedCityId),
    [state.cities, state.factions, state.playerFaction, state.selectedCityId],
  );
  const attackTargetCount = attackTargets.length;
  const recruitGenerals = useMemo(() => getAvailableGeneralCount(state), [state.generals, state.year]);
  const visibleLog = useMemo(() => state.log.slice(0, 9), [state.log]);
  const activeCampaignEffects = useMemo(
    () => (state.campaignEffects ?? []).filter((effect) => effect.factionId === state.playerFaction),
    [state.campaignEffects, state.playerFaction],
  );
  const actionEnabled = state.phase === 'planning' && state.factions[state.playerFaction].actionPoints > 0 && city.owner === state.playerFaction;
  const actionDisabledMessage = state.phase === 'battle'
    ? '战斗进行中，暂不可下达内政军令。'
    : state.phase === 'ended'
      ? '本局战役已结束，无法下达军令。'
      : '本回合军令已用完，结束回合后恢复。';
  const attackBlockedMessage = attackTargetCount > 0 ? undefined
    : hasProtectedNeighbors ? '相邻势力受盟约或停战保护。' : '没有可进攻的相邻城池。';
  const attackDescriptionId = !actionEnabled ? 'city-action-status'
    : attackBlockedMessage ? 'city-attack-status' : undefined;
  const selectMapCity = useCallback((cityId: string) => dispatch({ type: 'SELECT_CITY', cityId }), [dispatch]);
  const mapCityOrders = useMemo(() => getMapCityOrders(state, state.selectedCityId, attackTargets), [state, attackTargets]);
  const mapSecondaryOrders = useMemo(
    () => getMapSecondaryOrders(state, state.selectedCityId),
    [state.phase, state.cities, state.factions, state.generals, state.playerFaction, state.selectedCityId],
  );
  const handleMapCityAction = useCallback((action: MapCityAction, cityId: string) => {
    if (action === 'details') {
      if (selectMapCity(cityId)) setCityDetails(true);
      return;
    }
    if (action === 'patrol') {
      dispatch({ type: 'PATROL_CITY', cityId });
      return;
    }
    setMapOrderTarget({ order: action, cityId });
    setModal(action);
  }, [dispatch, selectMapCity, setModal]);
  const closeMapOrderModal = () => {
    setMapOrderTarget(null);
    setModal(null);
  };
  const dispatchAndClose = (command: GameCommand): boolean => dispatch(command);
  const remainingRecruitmentCapacity = Math.max(0, MAX_CITY_RECRUITMENT_TROOPS - city.troops);
  const maximumRecruitmentAmount = Math.min(1500, Math.floor(remainingRecruitmentCapacity / 100) * 100);
  const recruitAmount = Math.min(troopAmount, maximumRecruitmentAmount);
  const recruitCost = getRecruitTroopCost(state, city.id, recruitAmount);
  const playerFaction = state.factions[state.playerFaction];
  const canAffordRecruitment = playerFaction.gold >= recruitCost.gold && playerFaction.food >= recruitCost.food;
  const mountBlockedMessage = !actionEnabled
    ? actionDisabledMessage
    : city.troops + MOUNT_COST.troops > MAX_CITY_RECRUITMENT_TROOPS
      ? `购马后驻军将超过 ${MAX_CITY_RECRUITMENT_TROOPS.toLocaleString()} 人上限。`
      : playerFaction.gold < MOUNT_COST.gold
        ? `金钱不足，购马需 ${MOUNT_COST.gold} 金。`
        : undefined;
  const scoutReport = city.owner === state.playerFaction ? undefined : getActiveScout(state, state.playerFaction, city.id);
  const scoutFromId = city.owner === state.playerFaction ? undefined : getScoutDepartureCity(state, city.id);
  const scoutFromName = scoutFromId ? CITY_BY_ID[scoutFromId].name : undefined;
  const canScout = state.phase === 'planning' && playerFaction.actionPoints > 0 && playerFaction.gold >= SCOUT_GOLD_COST && Boolean(scoutFromId) && !scoutReport;
  const musterReport = city.owner === state.playerFaction ? getActiveMuster(state, state.playerFaction, city.id) : undefined;
  const bordersForeign = (CITY_BY_ID[city.id]?.neighbors ?? []).some((id) => state.cities[id]?.owner !== state.playerFaction);
  const recruitmentStatus = recruitAmount < 100
    ? remainingRecruitmentCapacity === 0
      ? `本城已达 ${MAX_CITY_RECRUITMENT_TROOPS.toLocaleString()} 人募兵上限。`
      : '剩余驻军名额不足 100 人。'
    : canAffordRecruitment
      ? `${currency(recruitCost.gold)} 金 · ${currency(recruitCost.food)} 粮`
      : `资源不足，需 ${currency(recruitCost.gold)} 金、${currency(recruitCost.food)} 粮。`;
  const cityIncome = useMemo(
    () => getCityIncome(state, state.selectedCityId),
    [state.cities, state.factions, state.generals, state.selectedCityId],
  );
  const economy = useMemo(
    () => getFactionEconomy(state),
    [state.cities, state.factions, state.generals, state.campaignEffects, state.playerFaction],
  );
  const openCityOverview = useCallback((tab: CityOverviewTab) => {
    setCityOverviewTab(tab);
    openModal('cities');
  }, [openModal]);
  const endTurn = () => {
    if ((state.factions[state.playerFaction].actionPoints > 0 || economy.wouldStarve) && !confirmEnd) { setConfirmEnd(true); return; }
    setConfirmEnd(false);
    dispatch({ type: 'END_TURN' });
  };
  useEffect(() => {
    if (state.phase !== 'planning' || modal !== null || automationOpen || cityDetails || confirmEnd || state.pendingEvent) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const target = event.target;
      const editingText = target instanceof HTMLElement
        && (target.matches('input, select, textarea') || target.isContentEditable);
      if ((event.ctrlKey || event.metaKey) && !event.altKey && key === 'k' && !editingText && !cheatOpen) {
        event.preventDefault();
        setCommandPaletteOpen((open) => !open);
        return;
      }
      if (commandPaletteOpen || event.ctrlKey || event.metaKey || event.altKey) return;
      if (editingText) return;
      if (event.key === 'F5') {
        event.preventDefault();
        onQuickSave?.();
        return;
      }
      if (event.key === 'F9') {
        event.preventDefault();
        onQuickLoad?.();
        return;
      }
      if (event.key === 'F2' || event.key === '`') {
        event.preventDefault();
        if (event.repeat) return;
        setCheatOpen(!cheatOpen);
        return;
      }
      if (cheatOpen) return;
      if (key === 'z' && onUndo) {
        if (onUndo()) event.preventDefault();
        return;
      }
      if (key === 'c') openCityOverview('cities');
      else if (key === 'g') openModal('generals');
      else if (key === 'd') openModal('diplomacy');
      else if (key === 't') openModal('technology');
      else if (key === 'h') openModal('chronicle');
      else if (key === 'w') openModal('challenges');
      else if (key === 'n') openModal('custom-heroes');
      else if (key === 'q') openModal('court');
      else if (key === 'b') openModal('codex');
      else if (key === 'a') setAutomationOpen(true);
      else if (key === 'e') endTurn();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });
  const cityOwner = city.owner ? getFaction(city.owner) : undefined;
  useEffect(() => {
    if (confirmEnd) {
      continueActionButtonRef.current?.focus({ preventScroll: true });
      return;
    }
    if (document.activeElement === document.body) endTurnButtonRef.current?.focus({ preventScroll: true });
  }, [confirmEnd, state.phase]);
  useEffect(() => { setConfirmEnd(false); }, [state.turn, state.phase]);
  const playerFactionState = state.factions[state.playerFaction];
  const maxActions = getFactionMaxActions(playerFactionState);
  const currentRank = playerFactionState.imperialRank ?? 'prefect';
  const nextRank = useMemo(
    () => getNextImperialRank(state, state.playerFaction, owned.length),
    [state, owned.length],
  );
  return <div className="game-shell" style={{ '--player-color': faction.color } as CSSProperties}>
    <a className="skip-link" href="#game-main">跳至战略地图主内容</a>
    <header className="game-topbar">
      <div className="game-brand"><button className="brand-seal small" onClick={onHome} aria-label="返回主菜单">群</button><div><b>群雄志</b><small>天下 · 战略图</small></div></div>
      <div className="campaign-date"><span className="date-year"><b>{state.year}</b> 年</span><span className="date-season" title={SEASONAL_POETICS[state.season]}><i/>{SEASONS[state.season]} · {SEASONAL_POETICS[state.season]}</span><span className="date-turn">第 {state.turn} 回合</span></div>
      <div className="resource-strip"><Resource icon="金" label="金钱" value={currency(playerFactionState.gold)} /><Resource icon="粮" label="粮草" value={currency(playerFactionState.food)} /><div className="action-counter"><span>军令</span><b>{playerFactionState.actionPoints}<i>/{maxActions}</i></b><div>{Array.from({ length: maxActions }, (_, index) => <i key={index} className={index < playerFactionState.actionPoints ? 'action-lit' : ''}/>)}</div></div></div>
      <div className="topbar-buttons"><span className="save-indicator"><i/>{saveStatus}</span><button type="button" className="icon-button dark command-trigger" onClick={() => setCommandPaletteOpen(true)} title="战局指令 (Ctrl+K)" aria-label="打开战局指令" aria-keyshortcuts="Control+K Meta+K"><span aria-hidden="true">⌕</span><small>指令</small></button><button type="button" className="icon-button dark undo-btn" onClick={() => onUndo?.()} disabled={!canUndo || state.phase === 'battle'} title="悔棋回溯上一步 (快捷键 Z)" aria-label="悔棋回溯">↶</button><button className="icon-button dark" onClick={onSave} aria-label="存档">册</button><button className="icon-button dark" onClick={onSettings} aria-label="设置" aria-haspopup="dialog">⚙</button><button ref={endTurnButtonRef} className="button button-gold end-turn" onClick={endTurn} disabled={state.phase !== 'planning'} aria-expanded={confirmEnd} aria-controls={confirmEnd ? 'end-turn-confirmation' : undefined}>结束回合 <span>→</span></button></div>
    </header>
      <nav className="command-rail" aria-label="策略主菜单"><div className="rail-section"><span className="rail-caption">军政</span><RailButton glyph="奏" label="朝堂" active={modal === 'court'} onClick={() => openModal('court')}/><RailButton glyph="城" label="城池" active={modal === 'cities'} onClick={() => openCityOverview('cities')}/><RailButton glyph="将" label="武将" badge={state.factions[state.playerFaction].roster.length} onClick={() => openModal('generals')}/><RailButton glyph="交" label="外交" onClick={() => openModal('diplomacy')}/><RailButton glyph="研" label="科技" onClick={() => openModal('technology')}/><RailButton glyph="史" label="史册" active={modal === 'chronicle'} onClick={() => openModal('chronicle')}/><RailButton glyph="帖" label="战帖" active={modal === 'challenges'} onClick={() => openModal('challenges')}/>{onSaveCustomHeroes && <RailButton glyph="英" label="自建" active={modal === 'custom-heroes'} onClick={() => openModal('custom-heroes')}/>}{achievements && <RailButton glyph="鉴" label="宝鉴" active={modal === 'codex'} onClick={() => openModal('codex')}/>}{state.phase === 'planning' && <RailButton glyph="循" label="自动方案" onClick={() => setAutomationOpen(true)}/>}{state.phase === 'planning' && <RailButton glyph="策" label="秘籍工具" onClick={() => setCheatOpen(true)}/>}</div><div className="rail-bottom"><RailButton glyph="册" label="存档" onClick={onSave}/><RailButton glyph="⚙" label="设置" onClick={onSettings}/><button className="rail-version" onClick={onNewGame}>新战役</button></div></nav>
    <main className="game-main" id="game-main" tabIndex={-1}>
      <div className="campaign-title"><div><span className="eyebrow">{state.scenarioName} · {faction.epithet} · {IMPERIAL_RANKS[currentRank].name}</span><h1>{faction.name}<small> · 战略总览</small></h1></div>
          <a className="dispatch-link" href="#campaign-intel"><b>军报</b><span>{visibleLog[0]?.text ?? scenario.objective}</span> ↓</a>
        <div className="campaign-rank"><span>势力声望</span><b>{playerFactionState.renown}</b><i>✦</i>{state.phase === 'planning' && <button type="button" className="button button-small button-gold tribute-btn" disabled={playerFactionState.actionPoints <= 0 || playerFactionState.gold < TRIBUTE_COST.gold} aria-label="献捷请封" onClick={() => dispatch({ type: 'PRESENT_TRIBUTE' })}>献捷 +{TRIBUTE_COST.renown}</button>}{nextRank && state.phase === 'planning' && <button type="button" className="button button-small button-gold promote-rank-btn" onClick={() => dispatch({ type: 'PROMOTE_RANK' })}>晋封{IMPERIAL_RANKS[nextRank].name}</button>}</div>
        {state.phase === 'planning' && nextObjectiveCityId && nextObjectiveCityName && <button type="button" className="campaign-next-objective" aria-label={`在地图中定位下一关键城${nextObjectiveCityName}`} title={`目标推进：定位${nextObjectiveCityName}`} onClick={() => selectMapCity(nextObjectiveCityId)}><span>目标 {objectiveProgress.controlledCityIds.length}/{objectiveProgress.requiredCityIds.length}</span><b>下一城 · {nextObjectiveCityName}</b><i aria-hidden="true">↗</i></button>}</div>
      <div className="play-area">
        <div className="map-column"><WorldMap state={state} onSelect={selectMapCity} cityOrders={mapCityOrders} secondaryOrders={mapSecondaryOrders} onCityAction={handleMapCityAction}/>
          <div className="strategic-strip"><div className="strip-item"><span className="strip-icon">势</span><div><small>控制城池</small><b>{owned.length} <i>/ {CITIES.length}</i></b></div></div><div className="strip-item"><span className="strip-icon">军</span><div><small>总兵力</small><b>{currency(getTroopTotal(owned))}</b></div></div><div className="strip-item"><span className="strip-icon">将</span><div><small>在册武将</small><b>{state.factions[state.playerFaction].roster.length}</b></div></div><div className="strip-item"><span className="strip-icon">招</span><div><small>可招贤士</small><b>{recruitGenerals} 人可寻</b></div></div></div>{state.phase === 'planning' && <EconomyOverview economy={economy} taxPolicy={playerFaction.taxPolicy ?? 'standard'} canSetTax={playerFaction.actionPoints > 0} onSetTax={(policy) => dispatch({ type: 'SET_TAX', policy })} onOpenCities={() => openCityOverview('cities')} onOpenTrade={() => openCityOverview('trade')} onOpenAutomation={() => setAutomationOpen(true)}/>}</div>
        <aside className="city-panel">
          <div className="city-heading">
            <div className="city-title-row"><div><h2>{cityDef.name}</h2><span className="city-province">{cityOwner?.name ?? '中立城池'} · {cityOwner?.epithet ?? '未定归属'}</span></div><span className="city-seal" style={{ '--faction-color': cityOwner?.color ?? '#80786a' } as CSSProperties}>{cityOwner?.name.slice(0,1) ?? '中'}</span></div>
            <div className="city-panel-top"><span className="eyebrow">{cityDef.region} · {cityDef.terrain === 'mountain' || cityDef.terrain === 'pass' ? '山地要冲' : cityDef.terrain === 'river' ? '江河水网' : cityDef.terrain === 'coast' ? '沿海城池' : '平原城邑'}</span><button type="button" className="city-more" aria-label={`查看${cityDef.name}详情`} aria-haspopup="dialog" onClick={() => setCityDetails(true)}>城池详情<span aria-hidden="true">↗</span></button></div>
          </div>
          <div className="city-stats"><div><span>驻军</span><b>{currency(city.troops)}<small>人</small></b></div><div title="民心低于 60 会降低本城金钱与粮草产出"><span>民心</span><b>{Math.round(city.order)}<small>/100</small></b>{city.order < 60 && <small className="city-order-penalty">产出 −{Math.round((1 - getCityOrderEfficiency(city.order)) * 100)}%</small>}</div><div><span>城防</span><b>{city.fort}<small>级</small></b></div></div>
          <div className="city-progress"><div><span>城池繁荣</span><b>{Math.round(city.prosperity)}%</b></div><div className="progress-track"><i style={{ width: `${city.prosperity}%` }}/></div></div>
          <div className="governor-line"><span>太守</span>{city.owner === state.playerFaction ? <select value={city.governorId ?? ''} onChange={(event) => dispatch({ type: 'APPOINT_GOVERNOR', cityId: city.id, generalId: event.target.value || null })} disabled={!actionEnabled} aria-describedby={!actionEnabled ? 'city-action-status' : undefined} aria-label={`为${cityDef.name}任命太守`}><option value="">尚未任命</option>{state.factions[state.playerFaction].roster.map((id) => {
            const general = getGeneral(id);
            const officer = state.generals[id];
            if (!general || !officer?.alive || officer.capturedBy) return null;
            const assignedElsewhere = Boolean(officer.governorCityId && officer.governorCityId !== city.id);
            const assignedCity = assignedElsewhere ? CITY_BY_ID[officer.governorCityId!] : undefined;
            return <option key={id} value={id} disabled={assignedElsewhere}>
              {general.name} · 政 {general.stats.governance} / 忠 {officer.loyalty}{assignedElsewhere ? ` · 已任职：${assignedCity?.name ?? '其他城池'}` : ''}
            </option>;
          })}</select> : <b>{governor?.name ?? '暂无'}</b>}</div>
          <div className="building-mini-row">
            <span>设施</span>
            {Object.entries(BUILDING_COSTS).map(([id, building]) => {
              const buildingId = id as CityBuilding;
              const level = city.buildings[buildingId];
              const label = `${building.name} ${level}级`;
              return <span
                key={buildingId}
                className={level ? 'building-active' : ''}
                role="img"
                aria-label={label}
                title={label}
              >
                {BUILDING_GLYPHS[buildingId]}
                {level > 0 && <i>{level}</i>}
              </span>;
            })}
          </div>
          {city.specialty && <div className="city-specialty-badge" title={CITY_SPECIALTIES[city.specialty].description}>
            <span>{CITY_SPECIALTIES[city.specialty].glyph}</span>
            <b>督府 · {CITY_SPECIALTIES[city.specialty].name}</b>
          </div>}
          {city.owner === state.playerFaction ? <div className="city-actions">
            {!actionEnabled && <p className="city-action-status" id="city-action-status" role="status">{actionDisabledMessage}</p>}
            <div className="order-switch" role="group" aria-label="军令分类">
              {orderGroups.map((name) => <button type="button" key={name} aria-pressed={orderGroup === name} onClick={() => setOrderGroup(name)}>{name}</button>)}
            </div>
            {orderGroup === '常用' && <div className="common-orders" role="group" aria-label="常用军令">
              <div className="action-row">
                <button
                  className="button button-danger button-full"
                  disabled={Boolean(attackDescriptionId)}
                  aria-label={`从${cityDef.name}出征${attackTargetCount > 0 ? `，可进攻 ${attackTargetCount} 处城池` : ''}`}
                  aria-describedby={attackDescriptionId}
                  onClick={() => setModal('attack')}
                ><span aria-hidden="true">⚔</span> 出征{attackTargetCount > 0 && ` · 目标 ${attackTargetCount} 处`}</button>
                {actionEnabled && attackBlockedMessage && <p className="city-action-status" id="city-attack-status" role="status">{attackBlockedMessage}</p>}
              </div>
              <div className="troop-stepper" role="group" aria-label="调整募兵数量">
                <span>募兵数量</span>
                <button disabled={recruitAmount <= 100} onClick={() => setTroopAmount(Math.max(100, recruitAmount - 100))} aria-label="减少募兵">−</button>
                <output aria-label="当前募兵数量" aria-live="polite" aria-atomic="true">{recruitAmount}</output>
                <button disabled={recruitAmount === 0 || recruitAmount >= maximumRecruitmentAmount} onClick={() => setTroopAmount(Math.min(maximumRecruitmentAmount, recruitAmount + 100))} aria-label="增加募兵">＋</button>
                <small>一次行动</small>
              </div>
              <div className="action-row">
                <button
                  className="city-action"
                  aria-describedby={actionEnabled ? 'troop-recruitment-status' : 'city-action-status troop-recruitment-status'}
                  disabled={!actionEnabled || recruitAmount < 100 || !canAffordRecruitment}
                  onClick={() => dispatch({ type: 'RAISE_TROOPS', cityId: city.id, amount: recruitAmount })}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    setTroopAmount((value) => value >= 1500 ? 100 : value + 100);
                  }}
                >
                  <span>募</span><b>{recruitAmount > 0 ? `募兵 ${recruitAmount}` : '无法募兵'}</b>
                  <small id="troop-recruitment-status">{recruitmentStatus}</small>
                </button>
                <button className="city-action" disabled={!actionEnabled} aria-describedby={!actionEnabled ? 'city-action-status' : undefined} onClick={() => openModal('move')}>
                  <span>调</span><b>调兵转运</b><small>相邻城池互调</small>
                </button>
              </div>
              <div className="action-row">
                <button className="city-action primary" disabled={!actionEnabled} aria-describedby={!actionEnabled ? 'city-action-status' : undefined} onClick={() => setModal('recruit')}>
                  <span>招</span><b>招募武将</b><small>{recruitGenerals} 人可寻</small>
                </button>
                <button className="city-action" disabled={!actionEnabled} aria-describedby={!actionEnabled ? 'city-action-status' : undefined} onClick={() => setModal('build')}>
                  <span>建</span><b>城池建设</b><small>{Object.keys(BUILDING_COSTS).length} 类设施</small>
                </button>
              </div>
              <div className="action-row">
                <button
                  className="city-action"
                  disabled={!actionEnabled || (city.order >= 100 && city.morale >= 100) || playerFaction.gold < PATROL_COST.gold}
                  aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                  onClick={() => dispatch({ type: 'PATROL_CITY', cityId: city.id })}
                >
                  <span>巡</span><b>巡查安民</b>
                  <small>{city.order >= 100 && city.morale >= 100 ? '民心士气已满' : `${PATROL_COST.gold} 金 · 升民心士气`}</small>
                </button>
                <button
                  className="city-action"
                  disabled={!actionEnabled || attackTargetCount === 0}
                  aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                  onClick={() => setModal('stratagem')}
                >
                  <span>计</span><b>计略谋攻</b>
                  <small>{attackTargetCount > 0 ? '流言 · 火计 · 扰粮' : '暂无相邻目标'}</small>
                </button>
              </div>
            </div>}
            {orderGroup === '兵备' && <div className="action-row order-grid" role="group" aria-label="兵备军令">
              {musterReport
                ? <p className="scout-report" role="status">戒严在案：{cityDef.name}守城战力 +12%，至第 {musterReport.untilTurn} 回合。</p>
                : <button type="button" className="city-action city-action-wide" disabled={!actionEnabled || playerFaction.gold < MUSTER_GOLD_COST} aria-describedby={!actionEnabled ? 'city-action-status' : undefined} aria-label={`在${cityDef.name}戒严整备`} onClick={() => dispatch({ type: 'MUSTER_CITY', cityId: city.id })}><span>戒</span><b>戒严整备</b><small>{playerFaction.gold < MUSTER_GOLD_COST ? `需 ${MUSTER_GOLD_COST} 金` : `${MUSTER_GOLD_COST} 金 · 1 军令 · 三季守城 +12%`}</small></button>}
              <button
                type="button"
                className="city-action city-action-wide"
                disabled={!actionEnabled || city.troops + CONSCRIPT_COST.amount > MAX_CITY_RECRUITMENT_TROOPS || city.morale - CONSCRIPT_COST.moraleDrop < CONSCRIPT_COST.minMorale || city.order - CONSCRIPT_COST.orderDrop < CONSCRIPT_COST.minOrder || playerFaction.gold < CONSCRIPT_COST.gold || playerFaction.food < CONSCRIPT_COST.food}
                aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                aria-label={`在${cityDef.name}强征乡勇`}
                onClick={() => dispatch({ type: 'CONSCRIPT_CITY', cityId: city.id })}
              >
                <span>征</span><b>强征乡勇</b>
                <small>{city.morale - CONSCRIPT_COST.moraleDrop < CONSCRIPT_COST.minMorale ? '军心过低' : city.order - CONSCRIPT_COST.orderDrop < CONSCRIPT_COST.minOrder ? '民心过低' : `${CONSCRIPT_COST.gold} 金 · ${CONSCRIPT_COST.food} 粮 · +${CONSCRIPT_COST.amount} 人`}</small>
              </button>
              <button
                type="button"
                className="city-action city-action-wide"
                disabled={Boolean(mountBlockedMessage)}
                aria-describedby={mountBlockedMessage ? `${!actionEnabled ? 'city-action-status ' : ''}mount-order-status` : undefined}
                aria-label={`为${cityDef.name}购马`}
                onClick={() => dispatch({ type: 'BUY_MOUNTS', cityId: city.id })}
              >
                <span>马</span><b>购马</b>
                <small id="mount-order-status">{mountBlockedMessage ?? `${MOUNT_COST.gold} 金 · +${MOUNT_COST.troops} 人 · 军心 +${MOUNT_COST.moraleGain}`}</small>
              </button>
              <button
                type="button"
                className="city-action"
                disabled={!actionEnabled || !bordersForeign || playerFaction.gold < HARASS_COST.gold}
                aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                aria-label={`从${cityDef.name}袭扰邻境`}
                onClick={() => dispatch({ type: 'HARASS_BORDER', cityId: city.id })}
              >
                <span>扰</span><b>袭扰邻境</b>
                <small>{!bordersForeign ? '不临他境' : `${HARASS_COST.gold} 金 · 挫敌军心`}</small>
              </button>
              <button
                type="button"
                className="city-action city-action-wide"
                disabled={!actionEnabled || city.troops + DAREDEVIL_COST.troops > MAX_CITY_RECRUITMENT_TROOPS || city.morale - DAREDEVIL_COST.moraleDrop < DAREDEVIL_COST.minMorale || playerFaction.gold < DAREDEVIL_COST.gold || playerFaction.food < DAREDEVIL_COST.food}
                aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                aria-label={`在${cityDef.name}募死士`}
                onClick={() => dispatch({ type: 'RAISE_DAREDEVILS', cityId: city.id })}
              >
                <span>死</span><b>募死士</b>
                <small>{city.morale - DAREDEVIL_COST.moraleDrop < DAREDEVIL_COST.minMorale ? '军心过低' : `${DAREDEVIL_COST.gold} 金 · ${DAREDEVIL_COST.food} 粮 · +${DAREDEVIL_COST.troops} 人`}</small>
              </button>
              <button
                type="button"
                className="city-action city-action-wide"
                disabled={!actionEnabled || city.troops + VOLUNTEER_COST.troops > MAX_CITY_RECRUITMENT_TROOPS || city.order - VOLUNTEER_COST.orderDrop < VOLUNTEER_COST.minOrder || playerFaction.gold < VOLUNTEER_COST.gold}
                aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                aria-label={`在${cityDef.name}募义从`}
                onClick={() => dispatch({ type: 'RAISE_VOLUNTEERS', cityId: city.id })}
              >
                <span>义</span><b>募义从</b>
                <small>{city.order - VOLUNTEER_COST.orderDrop < VOLUNTEER_COST.minOrder ? '民心不足' : `${VOLUNTEER_COST.gold} 金 · 民心 −${VOLUNTEER_COST.orderDrop} · +${VOLUNTEER_COST.troops} 人`}</small>
              </button>
              <button
                type="button"
                className="city-action city-action-wide"
                disabled={!actionEnabled || city.fort >= FORT_CAP || playerFaction.gold < REPAIR_COST.gold}
                aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                aria-label={`修缮${cityDef.name}城防`}
                onClick={() => dispatch({ type: 'REPAIR_WALL', cityId: city.id })}
              >
                <span>垣</span><b>修缮城防</b>
                <small>{city.fort >= FORT_CAP ? '城防已满' : `${REPAIR_COST.gold} 金 · 城防 +1`}</small>
              </button>
              {cityDef.terrain === 'pass' && <div className="action-row">
                <button
                  type="button"
                  className="city-action city-action-wide"
                  disabled={!actionEnabled || city.troops < BEACON_COST.minTroops || (city.order >= 100 && city.morale >= 100) || playerFaction.gold < BEACON_COST.gold}
                  aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                  aria-label={`在${cityDef.name}设烽`}
                  onClick={() => dispatch({ type: 'LIGHT_BEACON', cityId: city.id })}
                >
                  <span>烽</span><b>设烽</b>
                  <small>{city.troops < BEACON_COST.minTroops ? '驻军不足' : city.order >= 100 && city.morale >= 100 ? '民心军心已满' : `${BEACON_COST.gold} 金 · 民心 +${BEACON_COST.orderGain} · 军心 +${BEACON_COST.moraleGain}`}</small>
                </button>
              </div>}
              <button
                type="button"
                className="city-action"
                disabled={!actionEnabled || city.troops < DISBAND_COST.minTroops}
                aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                aria-label={`遣散${cityDef.name}多余驻军`}
                onClick={() => dispatch({ type: 'DISBAND_TROOPS', cityId: city.id })}
              >
                <span>归</span><b>遣散归农</b>
                <small>{city.troops < DISBAND_COST.minTroops ? `需驻军 ${DISBAND_COST.minTroops}` : `−${DISBAND_COST.troops} 人 · 收回 ${DISBAND_COST.foodGain} 粮`}</small>
              </button>
            </div>}
            {orderGroup === '操练' && <div className="action-row order-grid" role="group" aria-label="操练军令">
              <button
                className="city-action"
                disabled={!actionEnabled || city.troops <= 0 || city.morale >= 100 || playerFaction.gold < TRAIN_TROOPS_COST.gold}
                aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                onClick={() => dispatch({ type: 'TRAIN_TROOPS', cityId: city.id })}
              >
                <span>练</span><b>练兵整训</b>
                <small>{city.morale >= 100 ? '军心士气已满' : `${TRAIN_TROOPS_COST.gold} 金 · 提升军心`}</small>
              </button>
              <button
                type="button"
                className="city-action"
                disabled={!actionEnabled || city.troops < DRILL_COST.minTroops || city.morale >= 100 || playerFaction.food < DRILL_COST.food}
                aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                aria-label={`在${cityDef.name}操练士卒`}
                onClick={() => dispatch({ type: 'DRILL_CITY', cityId: city.id })}
              >
                <span>操</span><b>操练士卒</b>
                <small>{city.morale >= 100 ? '军心已满' : city.troops < DRILL_COST.minTroops ? `需驻军 ${DRILL_COST.minTroops}` : `${DRILL_COST.food} 粮 · 军心 +${DRILL_COST.moraleGain}`}</small>
              </button>
              <button
                type="button"
                className="city-action"
                disabled={!actionEnabled || city.troops < REST_COST.minTroops || city.morale >= 100 || playerFaction.food < REST_COST.food}
                aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                aria-label={`在${cityDef.name}休整`}
                onClick={() => dispatch({ type: 'REST_CITY', cityId: city.id })}
              >
                <span>休</span><b>休整</b>
                <small>{city.morale >= 100 ? '军心已满' : `${REST_COST.food} 粮 · 军心 +${REST_COST.moraleGain}`}</small>
              </button>
              <button
                type="button"
                className="city-action city-action-wide"
                disabled={!actionEnabled || city.troops < ARCHERY_COST.minTroops || city.morale >= 100 || playerFaction.gold < ARCHERY_COST.gold || playerFaction.food < ARCHERY_COST.food}
                aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                aria-label={`在${cityDef.name}习射`}
                onClick={() => dispatch({ type: 'DRILL_ARCHERY', cityId: city.id })}
              >
                <span>射</span><b>习射</b>
                <small>{city.troops < ARCHERY_COST.minTroops ? '驻军不足' : city.morale >= 100 ? '军心已满' : `${ARCHERY_COST.gold} 金 · ${ARCHERY_COST.food} 粮 · 军心 +${ARCHERY_COST.moraleGain}`}</small>
              </button>
              <button
                type="button"
                className="city-action city-action-wide"
                disabled={!actionEnabled || city.troops < HUNT_COST.minTroops || (city.morale >= 100 && city.order >= 100) || playerFaction.food < HUNT_COST.food}
                aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                aria-label={`在${cityDef.name}校猎`}
                onClick={() => dispatch({ type: 'STAGE_HUNT', cityId: city.id })}
              >
                <span>猎</span><b>校猎</b>
                <small>{city.troops < HUNT_COST.minTroops ? '驻军不足' : city.morale >= 100 && city.order >= 100 ? '军心民心已满' : `${HUNT_COST.food} 粮 · 军心 +${HUNT_COST.moraleGain} · 民心 +${HUNT_COST.orderGain}`}</small>
              </button>
              <button
                type="button"
                className="city-action"
                disabled={!actionEnabled || city.troops < FEAST_COST.minTroops || city.morale >= 100 || playerFaction.gold < FEAST_COST.gold || playerFaction.food < FEAST_COST.food}
                aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                aria-label={`在${cityDef.name}犒赏三军`}
                onClick={() => dispatch({ type: 'FEAST_CITY', cityId: city.id })}
              >
                <span>犒</span><b>犒赏三军</b>
                <small>{city.morale >= 100 ? '军心已满' : city.troops < FEAST_COST.minTroops ? `需驻军 ${FEAST_COST.minTroops}` : `${FEAST_COST.gold} 金 · ${FEAST_COST.food} 粮 · 军心 +${FEAST_COST.moraleGain}`}</small>
              </button>
              <button
                type="button"
                className="city-action"
                disabled={!actionEnabled || city.troops < TRIAGE_COST.minTroops || city.morale >= TRIAGE_COST.maxMorale || playerFaction.gold < TRIAGE_COST.gold || playerFaction.food < TRIAGE_COST.food}
                aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                aria-label={`在${cityDef.name}抚恤伤兵`}
                onClick={() => dispatch({ type: 'TRIAGE_CITY', cityId: city.id })}
              >
                <span>恤</span><b>抚恤伤兵</b>
                <small>{city.morale >= TRIAGE_COST.maxMorale ? '军心尚可' : `${TRIAGE_COST.gold} 金 · ${TRIAGE_COST.food} 粮 · 军心 +${TRIAGE_COST.moraleGain}`}</small>
              </button>
            </div>}
            {orderGroup === '民政' && <div className="action-row order-grid" role="group" aria-label="民政军令">
              <button
                type="button"
                className="city-action"
                disabled={!actionEnabled || city.prosperity >= 100 || playerFaction.food < SETTLE_COST.food}
                aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                aria-label={`在${cityDef.name}安置流民`}
                onClick={() => dispatch({ type: 'SETTLE_REFUGEES', cityId: city.id })}
              >
                <span>民</span><b>安置流民</b>
                <small>{city.prosperity >= 100 ? '繁荣已满' : `${SETTLE_COST.food} 粮 · 繁荣 +${SETTLE_COST.prosperityGain}`}</small>
              </button>
              <button
                className="city-action"
                disabled={!actionEnabled || city.order >= 100 || playerFaction.food < RELIEF_COST.food}
                aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                onClick={() => dispatch({ type: 'RELIEVE_CITY', cityId: city.id })}
              >
                <span>赈</span><b>开仓赈济</b>
                <small>{city.order >= 100 ? '民心已满' : `${RELIEF_COST.food} 粮 · 提升民心`}</small>
              </button>
              <button
                type="button"
                className="city-action city-action-wide"
                disabled={!actionEnabled || city.prosperity >= 100 || playerFaction.gold < SURVEY_COST.gold}
                aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                aria-label={`清丈${cityDef.name}田亩`}
                onClick={() => dispatch({ type: 'SURVEY_FIELDS', cityId: city.id })}
              >
                <span>丈</span><b>清丈田亩</b>
                <small>{city.prosperity >= 100 ? '繁荣已满' : `${SURVEY_COST.gold} 金 · 繁荣 +${SURVEY_COST.prosperityGain}`}</small>
              </button>
              <button
                type="button"
                className="city-action"
                disabled={!actionEnabled || city.order >= 100 || playerFaction.gold < GOVERN_COST.gold}
                aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                aria-label={`在${cityDef.name}亲理民政`}
                onClick={() => dispatch({ type: 'GOVERN_CITY', cityId: city.id })}
              >
                <span>治</span><b>亲理民政</b>
                <small>{city.order >= 100 ? '民心已满' : `${GOVERN_COST.gold} 金 · 民心 +${GOVERN_COST.orderGain}`}</small>
              </button>
              <button
                type="button"
                className="city-action city-action-wide"
                disabled={!actionEnabled || city.prosperity >= 100 || playerFaction.gold < OXEN_COST.gold}
                aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                aria-label={`为${cityDef.name}买牛耕田`}
                onClick={() => dispatch({ type: 'BUY_OXEN', cityId: city.id })}
              >
                <span>牛</span><b>买牛耕田</b>
                <small>{city.prosperity >= 100 ? '繁荣已满' : `${OXEN_COST.gold} 金 · 繁荣 +${OXEN_COST.prosperityGain}`}</small>
              </button>
              <button
                type="button"
                className="city-action city-action-wide"
                disabled={!actionEnabled || city.development >= DEVELOP_CAP || playerFaction.gold < DEVELOP_COST.gold}
                aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                aria-label={`在${cityDef.name}兴修`}
                onClick={() => dispatch({ type: 'IMPROVE_WARDS', cityId: city.id })}
              >
                <span>修</span><b>兴修里巷</b>
                <small>{city.development >= DEVELOP_CAP ? '发展已满' : `${DEVELOP_COST.gold} 金 · 发展 ${city.development}/${DEVELOP_CAP}`}</small>
              </button>
              {(cityDef.terrain === 'river' || cityDef.terrain === 'coast') && <div className="action-row">
                <button
                  type="button"
                  className="city-action city-action-wide"
                  disabled={!actionEnabled || city.prosperity >= 100 || playerFaction.gold < DREDGE_COST.gold}
                  aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                  aria-label={`疏浚${cityDef.name}河渠`}
                  onClick={() => dispatch({ type: 'DREDGE_CITY', cityId: city.id })}
                >
                  <span>浚</span><b>疏浚河渠</b>
                  <small>{city.prosperity >= 100 ? '繁荣已满' : `${DREDGE_COST.gold} 金 · 繁荣 +${DREDGE_COST.prosperityGain}`}</small>
                </button>
              </div>}
              {governorState?.alive && governorState.faction === state.playerFaction && <div className="action-row">
                <button
                  type="button"
                  className="city-action city-action-wide"
                  disabled={!actionEnabled || governorState.loyalty >= 100 || playerFaction.gold < COURTESY_COST.gold}
                  aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                  aria-label={`礼遇${cityDef.name}太守${governor?.name ?? ''}`}
                  onClick={() => dispatch({ type: 'COURTESY_GOVERNOR', cityId: city.id })}
                >
                  <span>礼</span><b>礼遇太守</b>
                  <small>{governorState.loyalty >= 100 ? '忠诚已满' : `${COURTESY_COST.gold} 金 · 忠诚 +${COURTESY_COST.loyaltyGain}`}</small>
                </button>
              </div>}
              {governorState?.alive && governorState.faction === state.playerFaction && <div className="action-row">
                <button
                  type="button"
                  className="city-action city-action-wide"
                  disabled={!actionEnabled || governorState.loyalty >= 100 || playerFaction.food < BANQUET_COST.food}
                  aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                  aria-label={`宴请${cityDef.name}太守${governor?.name ?? ''}`}
                  onClick={() => dispatch({ type: 'HOST_BANQUET', cityId: city.id })}
                >
                  <span>宴</span><b>宴请太守</b>
                  <small>{governorState.loyalty >= 100 ? '忠诚已满' : `${BANQUET_COST.food} 粮 · 忠诚 +${BANQUET_COST.loyaltyGain}`}</small>
                </button>
              </div>}
              {cityDef.terrain === 'mountain' && <div className="action-row">
                <button
                  type="button"
                  className="city-action city-action-wide"
                  disabled={!actionEnabled || city.troops < HERB_COST.minTroops || city.morale >= 100 || playerFaction.gold < HERB_COST.gold}
                  aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                  aria-label={`在${cityDef.name}采药`}
                  onClick={() => dispatch({ type: 'GATHER_HERBS', cityId: city.id })}
                >
                  <span>药</span><b>采药</b>
                  <small>{city.troops < HERB_COST.minTroops ? '驻军不足' : city.morale >= 100 ? '军心已满' : `${HERB_COST.gold} 金 · 军心 +${HERB_COST.moraleGain}`}</small>
                </button>
              </div>}
            </div>}
            {orderGroup === '钱粮' && <div className="action-row order-grid" role="group" aria-label="钱粮军令">
              <button
                type="button"
                className="city-action city-action-wide"
                disabled={!actionEnabled || !bordersForeign || playerFaction.gold < BORDER_MARKET_COST.gold}
                aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                aria-label={`在${cityDef.name}边境互市`}
                onClick={() => dispatch({ type: 'BORDER_MARKET', cityId: city.id })}
              >
                <span>市</span><b>边境互市</b>
                <small>{!bordersForeign ? '不临他境' : `${BORDER_MARKET_COST.gold} 金 · 得粮`}</small>
              </button>
              <button
                type="button"
                className="city-action"
                disabled={!actionEnabled || city.troops < FORAGE_MIN_TROOPS || city.morale - FORAGE_MORALE_DROP < FORAGE_MIN_MORALE}
                aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                aria-label={`在${cityDef.name}就地征粮`}
                onClick={() => dispatch({ type: 'FORAGE_CITY', cityId: city.id })}
              >
                <span>粮</span><b>就地征粮</b>
                <small>{city.morale - FORAGE_MORALE_DROP < FORAGE_MIN_MORALE ? '军心过低' : `${SEASONS[state.season]}季 +${FORAGE_YIELD[state.season]} 粮 · 军心 −${FORAGE_MORALE_DROP}`}</small>
              </button>
              {cityDef.terrain === 'coast' && <div className="action-row">
                <button
                  type="button"
                  className="city-action city-action-wide"
                  disabled={!actionEnabled || playerFaction.gold < SALT_COST.gold}
                  aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                  aria-label={`在${cityDef.name}煮盐`}
                  onClick={() => dispatch({ type: 'BOIL_SALT', cityId: city.id })}
                >
                  <span>盐</span><b>煮盐</b>
                  <small>{`${SALT_COST.gold} 金 · 得 ${SALT_COST.foodGain} 粮`}</small>
                </button>
              </div>}
              {cityDef.terrain === 'plain' && <div className="action-row">
                <button
                  type="button"
                  className="city-action city-action-wide"
                  disabled={!actionEnabled || playerFaction.gold < FARM_COST.gold}
                  aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                  aria-label={`在${cityDef.name}屯田`}
                  onClick={() => dispatch({ type: 'FARM_FIELDS', cityId: city.id })}
                >
                  <span>屯</span><b>屯田</b>
                  <small>{`${FARM_COST.gold} 金 · 得 ${FARM_COST.foodGain} 粮`}</small>
                </button>
              </div>}
              {cityDef.terrain === 'river' && <div className="action-row">
                <button
                  type="button"
                  className="city-action city-action-wide"
                  disabled={!actionEnabled || playerFaction.gold < FISH_COST.gold}
                  aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                  aria-label={`在${cityDef.name}网鱼`}
                  onClick={() => dispatch({ type: 'CAST_NET', cityId: city.id })}
                >
                  <span>鱼</span><b>网鱼</b>
                  <small>{`${FISH_COST.gold} 金 · 得 ${FISH_COST.foodGain} 粮`}</small>
                </button>
              </div>}
              <button
                type="button"
                className="city-action city-action-wide"
                disabled={!actionEnabled || playerFaction.food < GRAIN_SALE.food}
                aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                aria-label={`在${cityDef.name}粜粮`}
                onClick={() => dispatch({ type: 'SELL_GRAIN', cityId: city.id })}
              >
                <span>粜</span><b>粜粮</b>
                <small>{playerFaction.food < GRAIN_SALE.food ? '粮草不足' : `${GRAIN_SALE.food} 粮 · 得 ${GRAIN_SALE.goldGain} 金`}</small>
              </button>
              <button
                type="button"
                className="city-action city-action-wide"
                disabled={!actionEnabled || city.prosperity < TARIFF_COST.minProsperity || city.order - TARIFF_COST.orderDrop < TARIFF_COST.minOrder}
                aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                aria-label={`在${cityDef.name}征商税`}
                onClick={() => dispatch({ type: 'COLLECT_TARIFF', cityId: city.id })}
              >
                <span>税</span><b>征商税</b>
                <small>{city.prosperity < TARIFF_COST.minProsperity ? '繁荣不足' : city.order - TARIFF_COST.orderDrop < TARIFF_COST.minOrder ? '民心不足' : `民心 −${TARIFF_COST.orderDrop} · 得 ${TARIFF_COST.goldGain} 金`}</small>
              </button>
              <button
                type="button"
                className="city-action city-action-wide"
                disabled={!actionEnabled || city.order - LEVY_COST.orderDrop < LEVY_COST.minOrder}
                aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                aria-label={`在${cityDef.name}征发徭役`}
                onClick={() => dispatch({ type: 'LEVY_LABOR', cityId: city.id })}
              >
                <span>役</span><b>征发徭役</b>
                <small>{city.order - LEVY_COST.orderDrop < LEVY_COST.minOrder ? '民心不足' : `民心 −${LEVY_COST.orderDrop} · 得 ${LEVY_COST.goldGain} 金`}</small>
              </button>
              <button
                type="button"
                className="city-action city-action-wide"
                disabled={!actionEnabled || city.prosperity - MINT_COST.prosperityDrop < MINT_COST.minProsperity}
                aria-describedby={!actionEnabled ? 'city-action-status' : undefined}
                aria-label={`在${cityDef.name}开炉铸钱`}
                onClick={() => dispatch({ type: 'MINT_COIN', cityId: city.id })}
              >
                <span>铸</span><b>开炉铸钱</b>
                <small>{city.prosperity - MINT_COST.prosperityDrop < MINT_COST.minProsperity ? '繁荣不足' : `繁荣 −${MINT_COST.prosperityDrop} · 得 ${MINT_COST.goldGain} 金`}</small>
              </button>
              <div className="granary-row">
                <button
                  type="button"
                  className="city-action"
                  disabled={!actionEnabled || (city.granary ?? 0) >= GRANARY_CAP || playerFaction.food < GRANARY_DEPOSIT + GRANARY_RESERVE}
                  aria-label={`为${cityDef.name}入仓`}
                  onClick={() => dispatch({ type: 'STOCK_GRANARY', cityId: city.id })}
                >
                  <span>入</span><b>入仓</b>
                  <small>{(city.granary ?? 0) >= GRANARY_CAP ? '义仓已满' : `${GRANARY_DEPOSIT} 粮 · 留 ${GRANARY_RESERVE}`}</small>
                </button>
                <button
                  type="button"
                  className="city-action"
                  disabled={(city.granary ?? 0) <= 0}
                  aria-label={`从${cityDef.name}出仓`}
                  onClick={() => dispatch({ type: 'WITHDRAW_GRANARY', cityId: city.id })}
                >
                  <span>出</span><b>出仓</b>
                  <small>{(city.granary ?? 0) > 0 ? `${city.granary} 粮 · 不耗军令` : '义仓是空的'}</small>
                </button>
              </div>
              {(city.granary ?? 0) > 0 && <p className="scout-report" role="status">{cityDef.name}义仓 {city.granary} 粮，缺粮时自动支用。</p>}
            </div>}
          </div> : <div className="foreign-city-note"><span>⌖</span><div><b>{city.owner ? '他方控制' : '无主之地'}</b><small>{city.owner ? `对方势力 · ${state.factions[state.playerFaction].relations[city.owner] ?? 0} 关系` : '可派兵攻取，守军不会主动扩张'}</small>{city.siege > 0 && <div className="siege-pressure" role="progressbar" aria-label={`${cityDef.name}围城压力`} aria-valuemin={0} aria-valuemax={3} aria-valuenow={city.siege}><b>围城压力 {city.siege}/3</b><small>下次攻城战我军战力 +{city.siege * 8}% · 满值可破坏城防</small><i><span style={{ width: `${city.siege / 3 * 100}%` }}/></i></div>}</div></div>}
          {city.owner !== state.playerFaction && (scoutReport
            ? <p className="scout-report" role="status">探报在案：攻取{cityDef.name}战力 +8%，至第 {scoutReport.untilTurn} 回合。</p>
            : scoutFromId
              ? <button type="button" className="city-action foreign-scout-action" disabled={!canScout} aria-label={`从${scoutFromName}遣斥候侦察${cityDef.name}`} onClick={() => dispatch({ type: 'SCOUT_CITY', fromId: scoutFromId, targetId: city.id })}><span>候</span><b>遣斥候</b><small>{canScout ? `${SCOUT_GOLD_COST} 金 · 1 军令 · 自${scoutFromName} · 三季攻城 +8%` : state.phase !== 'planning' ? '当前不能遣斥候' : playerFaction.actionPoints <= 0 ? '军令不足' : `需 ${SCOUT_GOLD_COST} 金`}</small></button>
              : <p className="scout-report">此城不与我方相邻，斥候无法抵达。</p>)}
          <div className="city-footer"><span>本季产出</span><b>{currency(cityIncome.gold)} 金</b><span>·</span><b>{currency(cityIncome.food)} 粮</b></div>
        </aside>
      </div>
      <div className="faction-overview"><div className="overview-head"><div><span className="eyebrow">诸侯势力 · 动态局势</span><h3>天下群雄</h3></div><button className="text-button" onClick={() => setModal('diplomacy')}>纵横外交 <span>→</span></button></div><div className="faction-table">{activeEnemies.slice(0, 8).map((other) => <button key={other.id} onClick={() => setModal('diplomacy')} className="faction-chip" style={{ '--faction-color': other.color } as CSSProperties}><i>{other.name.slice(0,1)}</i><span>{other.name}</span><b>{ownedCountByFaction[other.id] ?? 0}<small>城</small></b></button>)}</div></div>
    </main>
    <aside className="intel-sidebar" id="campaign-intel" tabIndex={-1}><div className="intel-heading"><div><span className="eyebrow">时局 · 战报</span><h2>军情简报</h2></div><span className="live-pulse"/></div><div className="intel-summary"><span className="summary-seal">报</span><div><b>{state.year} 年 · {['春耕','夏战','秋收','冬藏'][state.season]}</b><small>{owned.length} 城 · 其余 {activeEnemies.length} 方势力</small></div></div><CampaignEffects effects={activeCampaignEffects}/><div className="event-log">{visibleLog.map((entry, index) => <article key={entry.id} className={`log-entry log-${entry.kind} ${index === 0 ? 'latest' : ''}`}><span className="log-mark">{entry.kind === 'battle' ? '⚔' : entry.kind === 'economy' ? '粮' : entry.kind === 'diplomacy' ? '书' : entry.kind === 'event' ? '史' : '·'}</span><div><small>第 {entry.turn} 回合 · {entry.kind === 'event' ? '史事' : entry.kind === 'battle' ? '军报' : entry.kind === 'diplomacy' ? '外交' : entry.kind === 'economy' ? '内政' : '纪要'}</small><p>{entry.text}</p></div></article>)}</div><div className="intel-footer"><span className="save-dot"/>{saveStatus}<button onClick={onSave}>管理存档 →</button></div><div className="objective-card"><span className="eyebrow">本局目标</span><p>{scenario.objective}</p>{state.challengeGoal && <div className="challenge-goal-banner">战帖「{state.challengeGoal.title}」 · 尚余 {Math.max(0, state.challengeGoal.maxTurns - (state.turn - state.challengeGoal.startTurn))} 季</div>}<div className="objective-progress" role="progressbar" aria-label="剧本目标进度" aria-valuemin={0} aria-valuemax={objectiveProgress.requiredCityIds.length} aria-valuenow={objectiveProgress.controlledCityIds.length} aria-valuetext={`${objectiveProgress.controlledCityIds.length} / ${objectiveProgress.requiredCityIds.length} 关键城池已控制`}><i style={{ width: `${objectiveProgress.requiredCityIds.length ? objectiveProgress.controlledCityIds.length / objectiveProgress.requiredCityIds.length * 100 : 0}%` }}/></div><small>{objectiveProgress.controlledCityIds.length} / {objectiveProgress.requiredCityIds.length} 关键城池</small><ScenarioObjectiveCityList state={state} objective={objectiveProgress} onSelectCity={selectMapCity}/><small>或统一全境取胜</small></div></aside>
    {commandPaletteOpen && <CommandPalette
      state={state}
      close={() => setCommandPaletteOpen(false)}
      onSelectCity={selectMapCity}
      onOpenModal={(nextModal) => { setCommandPaletteOpen(false); openModal(nextModal); }}
      onOpenAutomation={() => { setCommandPaletteOpen(false); setAutomationOpen(true); }}
      onSave={() => { setCommandPaletteOpen(false); onSave(); }}
      onSettings={() => { setCommandPaletteOpen(false); onSettings(); }}
      canOpenCodex={Boolean(achievements)}
      canManageCustomHeroes={Boolean(onSaveCustomHeroes)}
    />}
    {modal === 'cities' && <CityOverviewModal state={state} close={() => setModal(null)} onSelect={selectMapCity} dispatch={dispatchAndClose} initialTab={cityOverviewTab}/>}
    {modal === 'attack' && <AttackModal state={state} initialTargetId={mapOrderTarget?.order === 'attack' ? mapOrderTarget.cityId : undefined} close={closeMapOrderModal} dispatch={dispatchAndClose}/>}
    {modal === 'move' && <MoveModal state={state} initialTargetId={mapOrderTarget?.order === 'move' ? mapOrderTarget.cityId : undefined} close={closeMapOrderModal} dispatch={dispatchAndClose}/>}
    {modal === 'stratagem' && <StratagemModal state={state} initialTargetId={mapOrderTarget?.order === 'stratagem' ? mapOrderTarget.cityId : undefined} close={closeMapOrderModal} dispatch={dispatchAndClose}/>}
    {modal === 'recruit' && <RecruitModal state={state} close={() => setModal(null)} dispatch={dispatchAndClose}/>}
    {modal === 'build' && <BuildModal state={state} close={() => setModal(null)} dispatch={dispatchAndClose}/>}
    {modal === 'diplomacy' && <DiplomacyModal state={state} close={() => setModal(null)} dispatch={dispatchAndClose}/>}
    {modal === 'technology' && <TechnologyModal state={state} close={() => setModal(null)} dispatch={dispatchAndClose}/>}
    {modal === 'generals' && <GeneralRosterModal state={state} close={() => setModal(null)} dispatch={dispatchAndClose}/>}
    {modal === 'chronicle' && <ChronicleModal state={state} ownedCount={owned.length} close={() => setModal(null)}/>}
    {modal === 'challenges' && <ChallengeModal state={state} ownedCount={owned.length} close={() => setModal(null)} onStartChallenge={onStartChallenge}/>}
    {modal === 'court' && <CourtModal state={state} dispatch={dispatchAndClose} onSelectCity={selectMapCity} onOpenTrade={() => openCityOverview('trade')} onOpenAttack={() => setModal('attack')} close={() => setModal(null)}/>}
    {modal === 'custom-heroes' && onSaveCustomHeroes && <CustomHeroModal state={state} heroes={customHeroes} onSaveHeroes={onSaveCustomHeroes} dispatch={dispatchAndClose} close={() => setModal(null)}/>}
    {modal === 'codex' && achievements && <CodexModal customHeroes={customHeroes} achievements={achievements} close={() => setModal(null)}/>}
    {modal === 'saves' && <SaveModal state={state} close={() => setModal(null)} saves={saves} saveListError={saveListError} onRefresh={onRefreshSaves} onSave={saveToSlot} onLoad={loadSlot} onExport={exportCurrent} onImport={importSaveFile}/>}
    {modal === 'settings' && <SettingsModal close={() => setModal(null)} settings={settings} setSettings={setSettings} systemReducedMotion={systemReducedMotion}/>}
    {cheatOpen && <CheatModal state={state} close={() => setCheatOpen(false)} dispatch={dispatch} onAchievementsChange={onRefreshAchievements}/>}
    {automationOpen && <AutomationModal state={state} close={() => setAutomationOpen(false)} onExecute={executeAutomation}/>}
    {state.pendingEvent && state.phase === 'planning' && modal === null && !cheatOpen && !automationOpen && <HistoricalEventModal key={state.pendingEvent.id} state={state} dispatch={dispatch}/>}
    {cityDetails && <CityDetails state={state} cityId={city.id} income={cityIncome} close={() => setCityDetails(false)} onSelectCity={selectMapCity}/>}
    {confirmEnd && <div id="end-turn-confirmation" className="confirm-banner" role="group" aria-label="结束回合确认"><span role="status">{economy.wouldStarve && '本季结算将缺粮，并触发军心、民心惩罚。'}{state.factions[state.playerFaction].actionPoints > 0 && `尚有 ${state.factions[state.playerFaction].actionPoints} 点军令未用。`}确定结束回合？</span><button ref={continueActionButtonRef} onClick={() => setConfirmEnd(false)}>继续行动</button><button onClick={() => { setConfirmEnd(false); dispatch({ type: 'END_TURN' }); }}>确定</button></div>}
    {state.phase === 'ended' && modal === null && !automationOpen && <EndgameDialog state={state} onNewGame={onNewGame} onSave={onSave}/>}
    {toast && !confirmEnd && <div className="toast-notice" role="status">{toast}<button aria-label="关闭提示" onClick={() => setToast('')}>×</button></div>}
    {isSaving && <div className="saving-mask" role="status">正在写入存档…</div>}
  </div>;
}, areGameScreenPropsEqual);

const orderGroups = ['常用', '兵备', '操练', '民政', '钱粮'] as const;

function Resource({ icon, label, value }: { icon: string; label: string; value: string }) {
  return <div className="resource-item"><span className="resource-icon">{icon}</span><span><small>{label}</small><b>{value}</b></span></div>;
}

function CityDetails({ state, cityId, income, close, onSelectCity }: {
  state: GameState;
  cityId: string;
  income: ReturnType<typeof getCityIncome>;
  close: () => void;
  onSelectCity: (cityId: string) => boolean;
}) {
  const city = state.cities[cityId];
  const definition = CITY_BY_ID[cityId];
  const owner = city.owner ? getFaction(city.owner) : undefined;
  const roadsId = useId();
  const roadHeadingId = `${roadsId}-heading`;
  const terrain: Record<(typeof CITIES)[number]['terrain'], string> = {
    plain: '平原 · 行军与屯田便利',
    mountain: '山地 · 守军占据地势',
    river: '江河 · 水路商贸与防线',
    coast: '沿海 · 贸易与海岸防守',
    pass: '关隘 · 易守难攻的要冲',
  };
  return <Frame title={definition.name} subtitle={`${definition.region} · 城池详情`} close={close}>
    <dl className="city-detail-stats">
      <div><dt>所属势力</dt><dd>{owner?.name ?? '中立'}</dd></div>
      <div><dt>驻军</dt><dd>{currency(city.troops)} 人</dd></div>
      <div><dt>民心与繁荣</dt><dd>{Math.round(city.order)} · {Math.round(city.prosperity)}%</dd></div>
      <div><dt>民心对产出</dt><dd>{city.order < 60 ? `金钱与粮草 −${Math.round((1 - getCityOrderEfficiency(city.order)) * 100)}%` : '当前没有减产'}</dd></div>
      <div><dt>城防与地势</dt><dd>{city.fort} 级 · {terrain[definition.terrain]}</dd></div>
      {CITY_LANDMARKS[cityId] && <div><dt>{CITY_LANDMARKS[cityId]!.seal}</dt><dd>{CITY_LANDMARKS[cityId]!.verse}</dd></div>}
      {city.specialty && <div><dt>威力督府</dt><dd>{CITY_SPECIALTIES[city.specialty].name} · {CITY_SPECIALTIES[city.specialty].description}</dd></div>}
      {city.siege > 0 && <div><dt>围城压力</dt><dd>{city.siege}/3 · 下次攻城战战力 +{city.siege * 8}%</dd></div>}
      <div><dt>守将</dt><dd>{city.governorId ? getGeneral(city.governorId)?.name ?? '暂无' : '暂无'}</dd></div>
    </dl>
    <div className="city-detail-income"><b>预计本季城池产出</b><span>{currency(income.gold)} 金 · {currency(income.food)} 粮</span></div>
    <div className="city-detail-buildings">
      <b>城建设施</b>
      {Object.entries(BUILDING_COSTS).map(([id, building]) => (
        <span key={id}>{building.name}<small>Lv. {city.buildings[id as CityBuilding]}/3</small></span>
      ))}
    </div>
    <section className="city-detail-roads" aria-labelledby={roadHeadingId}>
      <div className="city-detail-roads-heading">
        <h3 id={roadHeadingId}>陆路相接</h3>
        <span aria-hidden="true">地图定位</span>
      </div>
      <ul className="city-detail-road-list" role="list">
        {definition.neighbors.map((neighborId) => {
          const adjacent = CITY_BY_ID[neighborId];
          const neighbor = state.cities[neighborId];
          const neighborOwner = neighbor.owner ? getFaction(neighbor.owner)?.name : undefined;
          const intelId = `${roadsId}-${neighborId}`;
          return <li key={neighborId}>
            <button
              type="button"
              className="city-detail-road"
              aria-label={`在地图中定位${adjacent.name}`}
              aria-describedby={intelId}
              onClick={() => { if (onSelectCity(neighborId)) close(); }}
            >
              <span><strong>{adjacent.name}</strong><small id={intelId}>{neighborOwner ?? '中立'} · {currency(neighbor.troops)} 人</small></span>
              <span className="city-detail-road-arrow" aria-hidden="true">→</span>
            </button>
          </li>;
        })}
      </ul>
    </section>
    <div className="modal-actions"><button className="button button-ghost" onClick={close}>关闭</button></div>
  </Frame>;
}

function RailButton({ glyph, label, badge, active = false, onClick }: { glyph: string; label: string; badge?: number; active?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className={`rail-button ${active ? 'rail-active' : ''}`}
      onClick={onClick}
      aria-label={label}
      aria-haspopup="dialog"
    >
      <span>{glyph}</span>
      <small>{label}</small>
      {badge !== undefined && <i>{badge}</i>}
    </button>
  );
}
