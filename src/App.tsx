import { useCallback, useEffect, useRef, useState } from 'react';
import { FACTIONS, SCENARIOS, type FactionId } from './data/content';
import { createGameState, executeCommand } from './engine/engine';
import {
  exportSave, listSaves, loadGame, MAX_IMPORT_FILE_SIZE, parseImportedSave, saveGame,
  type SaveMetadata, type SaveSlot,
} from './engine/storage';
import { type GameCommand, type GameDifficulty, type GameState } from './engine/types';
import { BattleOverlay } from './components/BattleOverlay';
import type { ModalKind } from './components/StrategyModals';
import { GameScreen } from './components/GameScreen';
import { Landing } from './components/Landing';
import { executeAutomationCommands } from './engine/automation';
import { encodeChallengeCode, encodeVictorySeal } from './engine/challenge-code';
import {
  loadAchievementStore, syncAchievementsFromState, unlockAllAchievements, type AchievementStore,
} from './engine/achievements';
import { loadStoredCustomGenerals, registerRuntimeCustomGenerals, type CustomGeneralDefinition } from './engine/custom-generals';
import { encodeSaveShareCode } from './engine/share-code';
import { usePrefersReducedMotion } from './hooks/use-prefers-reduced-motion';
import type { Settings } from './app-types';
import './styles.css';

export { GameScreen };
export type { GameScreenProps } from './components/GameScreen';
export { DifficultyPicker } from './components/Landing';

const DEFAULT_SETTINGS: Settings = { sound: true, reducedMotion: false, highContrast: false, largeText: false };
function readSettings(): Settings {
  try {
    const stored = JSON.parse(localStorage.getItem('qunxiong-zhi:settings') ?? '{}') as Partial<Settings>;
    return {
      sound: typeof stored.sound === 'boolean' ? stored.sound : DEFAULT_SETTINGS.sound,
      reducedMotion: typeof stored.reducedMotion === 'boolean' ? stored.reducedMotion : DEFAULT_SETTINGS.reducedMotion,
      highContrast: typeof stored.highContrast === 'boolean' ? stored.highContrast : DEFAULT_SETTINGS.highContrast,
      largeText: typeof stored.largeText === 'boolean' ? stored.largeText : DEFAULT_SETTINGS.largeText,
    };
  }
  catch { return DEFAULT_SETTINGS; }
}
function factionOf(id: FactionId) { return FACTIONS.find((faction) => faction.id === id)!; }

export default function App() {
  const [game, setGame] = useState<GameState | null>(null);
  const gameRef = useRef<GameState | null>(null);
  const autoSaveQueue = useRef<Promise<void>>(Promise.resolve());
  const lastQueuedSave = useRef<GameState | null>(null);
  const autoSaveFailureNotified = useRef(false);
  const campaignRequest = useRef(0);
  const campaignGeneration = useRef(0);
  const saveListRequest = useRef(0);
  const audioRef = useRef<AudioContext | null>(null);
  const [resumeSave, setResumeSave] = useState<GameState | null>(null);
  const [saves, setSaves] = useState<SaveMetadata[]>([]);
  const [saveListError, setSaveListError] = useState('');
  const [screen, setScreen] = useState<'home' | 'setup'>('home');
  const [scenarioId, setScenarioId] = useState('three-kingdoms-214');
  const [factionId, setFactionId] = useState<FactionId>('cao-wei');
  const [difficultyId, setDifficultyId] = useState<GameDifficulty>('standard');
  const [eternalRoster, setEternalRoster] = useState(false);
  const [customHeroes, setCustomHeroes] = useState<CustomGeneralDefinition[]>(() => loadStoredCustomGenerals());
  const [includeCustomHeroes, setIncludeCustomHeroes] = useState(() => loadStoredCustomGenerals().length > 0);
  const [achievements, setAchievements] = useState<AchievementStore>(() => loadAchievementStore());
  const achievementsRef = useRef(achievements);
  achievementsRef.current = achievements;
  const [modal, setModal] = useState<ModalKind>(null);
  const [cheatOpen, setCheatOpen] = useState(false);
  const [automationOpen, setAutomationOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [saveStatus, setSaveStatus] = useState('自动存档已开启');
  const [settings, setSettings] = useState<Settings>(readSettings);
  const [booting, setBooting] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const undoStackRef = useRef<GameState[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  const systemReducedMotion = usePrefersReducedMotion();
  const reducedMotion = settings.reducedMotion || systemReducedMotion;
  const selectedScenario = SCENARIOS.find((scenario) => scenario.id === scenarioId) ?? SCENARIOS[0];
  const activeFactions = selectedScenario.activeFactions.map((id) => factionOf(id));

  const refreshSaves = useCallback(async () => {
    const requestId = ++saveListRequest.current;
    try {
      const latestSaves = await listSaves();
      if (saveListRequest.current !== requestId) return false;
      setSaves(latestSaves);
      setSaveListError('');
      return true;
    } catch {
      if (saveListRequest.current === requestId) setSaveListError('存档读取失败，请检查浏览器存储权限后重试。');
      return false;
    }
  }, []);
  const queueAutoSave = useCallback((state: GameState) => {
    if (lastQueuedSave.current === state) return;
    lastQueuedSave.current = state;
    autoSaveQueue.current = autoSaveQueue.current.then(async () => {
      if (lastQueuedSave.current !== state) return;
      try {
        await saveGame(state);
        if (lastQueuedSave.current !== state) return;
        autoSaveFailureNotified.current = false;
        setSaveStatus('自动存档已保存');
        void refreshSaves();
      } catch {
        if (lastQueuedSave.current !== state) return;
        lastQueuedSave.current = null;
        setSaveStatus('自动存档失败');
        if (!autoSaveFailureNotified.current) {
          autoSaveFailureNotified.current = true;
          setToast('自动存档失败，请检查浏览器存储空间。');
        }
      }
    });
  }, [refreshSaves]);
  const pushUndoSnapshot = useCallback((snapshot: GameState) => {
    const stack = undoStackRef.current;
    stack.push(snapshot);
    if (stack.length > 16) stack.shift();
    setUndoCount(stack.length);
  }, []);
  const clearUndoHistory = useCallback(() => {
    undoStackRef.current = [];
    setUndoCount(0);
  }, []);
  const syncCampaignAchievements = useCallback((state: GameState, customCount = customHeroes.length, notify = false) => {
    const { store, newlyUnlocked, changed } = syncAchievementsFromState(achievementsRef.current, state, customCount);
    if (!changed) return;
    achievementsRef.current = store;
    setAchievements(store);
    if (notify && newlyUnlocked.length > 0) {
      setToast(`✦ 解锁霸业功勋：${newlyUnlocked.map((item) => `「${item.title}」`).join(' ')}`);
    }
  }, [customHeroes.length]);
  const activateGame = useCallback((state: GameState) => {
    campaignRequest.current += 1;
    campaignGeneration.current += 1;
    registerRuntimeCustomGenerals(state.customGenerals);
    clearUndoHistory();
    gameRef.current = state;
    setGame(state);
    setResumeSave(state);
    setScreen('home');
    setModal(null);
    setCheatOpen(false);
    setAutomationOpen(false);
    queueAutoSave(state);
    syncCampaignAchievements(state);
  }, [clearUndoHistory, queueAutoSave, syncCampaignAchievements]);
  useEffect(() => () => {
    campaignRequest.current += 1;
    campaignGeneration.current += 1;
  }, []);
  useEffect(() => {
    let live = true;
    Promise.allSettled([loadGame('autosave'), listSaves()]).then(([saved, metadata]) => {
      if (!live) return;
      if (saved.status === 'fulfilled') setResumeSave(saved.value);
      if (metadata.status === 'fulfilled') setSaves(metadata.value);
      else setSaveListError('存档读取失败，请检查浏览器存储权限后重试。');
      setBooting(false);
    });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    const timer = window.setInterval(() => {
      const latest = gameRef.current;
      if (latest) queueAutoSave(latest);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [queueAutoSave]);
  useEffect(() => {
    try { localStorage.setItem('qunxiong-zhi:settings', JSON.stringify(settings)); } catch { /* Private browsing may disable storage. */ }
  }, [settings]);
  useEffect(() => {
    document.documentElement.classList.toggle('reduced-motion', reducedMotion);
    document.documentElement.classList.toggle('high-contrast', settings.highContrast);
    document.documentElement.classList.toggle('large-text', settings.largeText);
  }, [reducedMotion, settings.highContrast, settings.largeText]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 3400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const dispatch = useCallback((command: GameCommand): boolean => {
    const previous = gameRef.current;
    if (!previous) return false;
    if (previous.phase === 'planning'
      && command !== null
      && typeof command === 'object'
      && command.type === 'SELECT_CITY'
      && typeof command.cityId === 'string'
      && Object.hasOwn(previous.cities, command.cityId)) {
      if (previous.selectedCityId === command.cityId) return true;
      const selected = { ...previous, selectedCityId: command.cityId };
      gameRef.current = selected;
      setGame(selected);
      return true;
    }
    const result = executeCommand(previous, command);
    if (result.error) { setToast(result.error); return false; }
    if (result.state === previous) return true;
    if (command.type !== 'SELECT_CITY' && command.type !== 'BATTLE_TICK') {
      pushUndoSnapshot(previous);
    }
    gameRef.current = result.state;
    setGame(result.state);
    if (command.type !== 'SELECT_CITY' && command.type !== 'BATTLE_TICK') {
      if (settings.sound) {
        try {
          const audio = audioRef.current ??= new AudioContext();
          if (audio.state === 'suspended') void audio.resume().catch(() => undefined);
          const note = audio.createOscillator();
          const gain = audio.createGain();
          const start = audio.currentTime;
          note.type = 'sine';
          note.frequency.setValueAtTime(command.type === 'START_ATTACK' ? 330 : 540, start);
          note.frequency.exponentialRampToValueAtTime(220, start + .11);
          gain.gain.setValueAtTime(.055, start);
          gain.gain.exponentialRampToValueAtTime(.001, start + .13);
          note.connect(gain).connect(audio.destination);
          note.start(start);
          note.stop(start + .14);
        } catch { /* Audio capability varies by browser. */ }
      }
      queueAutoSave(result.state);
      syncCampaignAchievements(result.state, customHeroes.length, command.type !== 'CHEAT' && command.type !== 'BATTLE_CHEAT');
    } else if (previous.phase !== result.state.phase) {
      queueAutoSave(result.state);
      syncCampaignAchievements(result.state, customHeroes.length, false);
    }
    return true;
  }, [customHeroes.length, pushUndoSnapshot, queueAutoSave, settings.sound, syncCampaignAchievements]);
  const executeAutomation = useCallback(async (
    commands: GameCommand[],
    onProgress: (applied: number, total: number) => void,
    signal: AbortSignal,
  ) => {
    const initial = gameRef.current;
    if (!initial) return { applied: 0, error: '当前没有进行中的战役。' };
    const generation = campaignGeneration.current;
    let completedTurns = 0;
    const result = await executeAutomationCommands(initial, commands, signal, (checkpoint, applied, total) => {
      if (campaignGeneration.current !== generation) return;
      gameRef.current = checkpoint;
      setGame(checkpoint);
      onProgress(applied, total);
      if (commands[applied - 1]?.type === 'END_TURN') {
        completedTurns += 1;
        if (completedTurns % 4 === 0) queueAutoSave(checkpoint);
      }
    }, () => new Promise<void>((resolve) => window.setTimeout(resolve, 0)));
    if (campaignGeneration.current !== generation) return { applied: 0, error: '战局已切换，方案已停止。' };
    const { state: current, applied, error } = result;
    if (applied > 0) {
      pushUndoSnapshot(initial);
      gameRef.current = current;
      setGame(current);
      queueAutoSave(current);
      syncCampaignAchievements(current);
    }
    return { applied, error };
  }, [pushUndoSnapshot, queueAutoSave, syncCampaignAchievements]);
  const beginCampaign = () => {
    const chosen = SCENARIOS.find((item) => item.id === scenarioId) ?? SCENARIOS[0];
    if (!chosen.activeFactions.includes(factionId)) { setFactionId(chosen.activeFactions[0]); return; }
    if (resumeSave && !window.confirm('新战役将覆盖自动存档；手动存档不会受影响。仍要开始吗？')) return;
    try {
      const options = eternalRoster || (includeCustomHeroes && customHeroes.length > 0)
        ? {
          ...(eternalRoster ? { eternalRoster: true } : {}),
          ...(includeCustomHeroes && customHeroes.length > 0 ? { customGenerals: customHeroes } : {}),
        }
        : undefined;
      const initial = createGameState(chosen, factionId, Date.now(), difficultyId, options);
      activateGame(initial);
      setToast(`${chosen.name} · ${factionOf(factionId).name}，战局已开。`);
    } catch (error) { setToast(error instanceof Error ? error.message : '无法创建战役。'); }
  };
  const saveToSlot = useCallback(async (slot: SaveSlot) => {
    const current = gameRef.current;
    if (!current) return;
    setIsSaving(true);
    try {
      const operation = autoSaveQueue.current.then(() => saveGame(current, slot));
      autoSaveQueue.current = operation.catch(() => undefined);
      await operation;
      setSaveStatus(`${slot === 'autosave' ? '自动存档' : '手动存档'}已写入`);
      await refreshSaves();
      setToast('战局已保存。');
    }
    catch {
      setSaveStatus('存档写入失败');
      setToast('存档写入失败，请检查浏览器存储空间后重试。');
    }
    finally { setIsSaving(false); }
  }, [refreshSaves]);
  const loadSlot = useCallback(async (slot: SaveSlot) => {
    if (gameRef.current && !window.confirm('载入存档将结束当前未另存的进度，确定继续吗？')) return;
    const requestId = ++campaignRequest.current;
    try {
      await autoSaveQueue.current;
      if (campaignRequest.current !== requestId) return;
      const saved = await loadGame(slot);
      if (campaignRequest.current !== requestId) return;
      if (!saved) throw new Error('存档无法读取，可能已损坏或版本不兼容。');
      activateGame(saved);
    } catch (error) {
      if (campaignRequest.current === requestId) setToast(error instanceof Error ? error.message : '存档读取失败。');
    }
  }, [activateGame]);
  const exportCurrent = useCallback(() => {
    const current = gameRef.current;
    if (!current) return;
    const blob = new Blob([exportSave(current)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = `群雄志-${current.scenarioId}-${current.year}-回合${current.turn}.json`; anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
  }, []);
  const importSaveFile = useCallback(async (file: File) => {
    const requestId = ++campaignRequest.current;
    try {
      if (file.size > MAX_IMPORT_FILE_SIZE) throw new Error('存档文件过大，不能超过 8 MB。');
      const text = await file.text();
      if (campaignRequest.current !== requestId) return;
      const imported = parseImportedSave(text);
      if (gameRef.current && !window.confirm('导入的存档将替换当前战局，确定继续吗？')) return;
      activateGame(imported);
      setToast('存档已导入。');
    } catch (error) {
      if (campaignRequest.current === requestId) setToast(error instanceof Error ? error.message : '导入失败。');
    }
  }, [activateGame]);
  const leaveCampaign = useCallback((nextScreen: 'home' | 'setup') => {
    campaignRequest.current += 1;
    campaignGeneration.current += 1;
    clearUndoHistory();
    const current = gameRef.current;
    if (current) {
      queueAutoSave(current);
      setResumeSave(current);
    }
    gameRef.current = null;
    setGame(null);
    setModal(null);
    setCheatOpen(false);
    setAutomationOpen(false);
    setScreen(nextScreen);
    const nextScenario = SCENARIOS.find((scenario) => scenario.id === scenarioId) ?? SCENARIOS[0];
    if (!nextScenario.activeFactions.includes(factionId)) setFactionId(nextScenario.activeFactions[0]);
  }, [clearUndoHistory, queueAutoSave, scenarioId, factionId]);
  const undoLastAction = useCallback((): boolean => {
    const current = gameRef.current;
    if (!current || current.phase === 'battle' || undoStackRef.current.length === 0) return false;
    const restored = undoStackRef.current.pop()!;
    setUndoCount(undoStackRef.current.length);
    gameRef.current = restored;
    setGame(restored);
    setResumeSave(restored);
    queueAutoSave(restored);
    setToast(`已悔棋回溯至 ${restored.year} 年第 ${restored.turn} 回合。`);
    return true;
  }, [queueAutoSave]);
  const quickSave = useCallback(() => {
    void saveToSlot('slot-1');
  }, [saveToSlot]);
  const quickLoad = useCallback(async () => {
    const current = gameRef.current;
    const requestId = ++campaignRequest.current;
    try {
      await autoSaveQueue.current;
      if (campaignRequest.current !== requestId) return;
      const saved = await loadGame('slot-1');
      if (campaignRequest.current !== requestId) return;
      if (saved) registerRuntimeCustomGenerals(saved.customGenerals);
      if (!saved) {
        setToast('手动存档 1 尚无记录，请先按 F5 快速存档。');
        return;
      }
      if (current) pushUndoSnapshot(current);
      gameRef.current = saved;
      setGame(saved);
      setResumeSave(saved);
      setModal(null);
      setCheatOpen(false);
      setAutomationOpen(false);
      queueAutoSave(saved);
      setToast('已快速载入手动存档 1（可按 Z 悔棋恢复）。');
    } catch {
      if (campaignRequest.current === requestId) setToast('快速读档失败。');
    }
  }, [pushUndoSnapshot, queueAutoSave]);
  const onHome = useCallback(() => leaveCampaign('home'), [leaveCampaign]);
  const onNewGame = useCallback(() => leaveCampaign('setup'), [leaveCampaign]);
  const onQuickLoad = useCallback(() => {
    void quickLoad();
  }, [quickLoad]);
  const handleSaveCustomHeroes = useCallback((next: CustomGeneralDefinition[]) => {
    setCustomHeroes((prev) => {
      if (prev.length === 0 && next.length > 0) setIncludeCustomHeroes(true);
      if (next.length === 0) setIncludeCustomHeroes(false);
      return next;
    });
    if (next.length > 0 && gameRef.current) syncCampaignAchievements(gameRef.current, next.length);
  }, [syncCampaignAchievements]);
  const refreshAchievements = useCallback(() => {
    const loaded = loadAchievementStore();
    achievementsRef.current = loaded;
    setAchievements(loaded);
  }, []);
  const changeModal = useCallback((nextModal: ModalKind) => {
    if (nextModal !== 'saves') campaignRequest.current += 1;
    setModal(nextModal);
  }, []);
  const onSave = useCallback(() => setModal('saves'), []);
  const onSettings = useCallback(() => setModal('settings'), []);
  useEffect(() => {
    window.__SANGUO_CHEAT__ = {
      help: () => [
        'open()', 'state()', 'undo()', 'quickSave()', 'gold(amount)', 'food(amount)', 'troops(amount, cityId)', 'renown(amount)', 'ap()',
        'buffGeneral(generalId)', 'unlockPuk()', 'treasures()', 'promote()', 'swear()', 'spawnHero(name)', 'decree(kind)', 'scout()', 'tax(policy)', 'relief()', 'muster()', 'conscript()', 'feast()', 'granary()', 'comfort()', 'drill()', 'rest()', 'forage()', 'repair()', 'market()', 'settle()', 'tribute()', 'mounts()', 'harass()', 'dredge()', 'levy()', 'disband()', 'survey()', 'govern()', 'daredevils()', 'mint()', 'oxen()', 'salt()', 'farm()', 'herbs()', 'beacon()', 'grain()', 'archery()', 'courtesy()', 'develop()', 'tariff()', 'hunt()', 'volunteers()', 'nets()', 'banquet()', 'pacify()', 'capture(cityId)',
        'battleMorale()', 'battleReinforce()', 'battleDemoralize()', 'battleWin()', 'win()', 'eternal()', 'unlockAchievements()',
        'challengeCode(title, maxTurns)', 'victorySeal()', 'shareCode()',
      ],
      open: () => {
        if (!gameRef.current) return false;
        setCheatOpen(true);
        return true;
      },
      state: () => gameRef.current,
      undo: () => undoLastAction(),
      quickSave: () => {
        quickSave();
        return true;
      },
      gold: (amount = 50000) => dispatch({ type: 'CHEAT', effect: 'supplies', resource: 'gold', amount }),
      food: (amount = 50000) => dispatch({ type: 'CHEAT', effect: 'supplies', resource: 'food', amount }),
      troops: (amount = 10000, cityId) => {
        const current = gameRef.current;
        if (!current) return false;
        const ownedCityId = cityId ?? (current.cities[current.selectedCityId]?.owner === current.playerFaction
          ? current.selectedCityId
          : Object.values(current.cities).find((city) => city.owner === current.playerFaction)?.id);
        return ownedCityId ? dispatch({ type: 'CHEAT', effect: 'troops', cityId: ownedCityId, amount }) : false;
      },
      renown: (amount = 500) => dispatch({ type: 'CHEAT', effect: 'add-renown', amount }),
      ap: () => dispatch({ type: 'CHEAT', effect: 'restore-actions' }),
      buffGeneral: (generalId) => {
        const current = gameRef.current;
        if (!current) return false;
        const targetId = generalId ?? current.factions[current.playerFaction]?.roster[0];
        return targetId ? dispatch({ type: 'CHEAT', effect: 'buff-general', generalId: targetId }) : false;
      },
      unlockPuk: () => dispatch({ type: 'CHEAT', effect: 'unlock-all-puk' }),
      treasures: () => dispatch({ type: 'CHEAT', effect: 'grant-all-treasures' }),
      promote: () => dispatch({ type: 'PROMOTE_RANK' }),
      swear: () => dispatch({ type: 'CHEAT', effect: 'swear-top-generals' }),
      spawnHero: (name) => dispatch({ type: 'CHEAT', effect: 'spawn-custom-god', ...(name ? { name } : {}) }),
      decree: (kind) => dispatch({ type: 'CHEAT', effect: 'free-decree', ...(kind ? { decree: kind } : {}) }),
      scout: () => dispatch({ type: 'CHEAT', effect: 'scout-all' }),
      tax: (policy = 'heavy') => dispatch({ type: 'CHEAT', effect: 'set-tax', policy }),
      relief: () => dispatch({ type: 'CHEAT', effect: 'relieve-all' }),
      muster: () => dispatch({ type: 'CHEAT', effect: 'muster-all' }),
      conscript: () => dispatch({ type: 'CHEAT', effect: 'conscript-fill' }),
      feast: () => dispatch({ type: 'CHEAT', effect: 'feast-all' }),
      granary: () => dispatch({ type: 'CHEAT', effect: 'fill-granary' }),
      comfort: () => dispatch({ type: 'CHEAT', effect: 'comfort-all' }),
      drill: () => dispatch({ type: 'CHEAT', effect: 'drill-all' }),
      rest: () => dispatch({ type: 'CHEAT', effect: 'rest-all' }),
      forage: () => dispatch({ type: 'CHEAT', effect: 'forage-all' }),
      repair: () => dispatch({ type: 'CHEAT', effect: 'repair-all' }),
      market: () => dispatch({ type: 'CHEAT', effect: 'border-market' }),
      settle: () => dispatch({ type: 'CHEAT', effect: 'settle-all' }),
      tribute: () => dispatch({ type: 'CHEAT', effect: 'tribute' }),
      mounts: () => dispatch({ type: 'CHEAT', effect: 'buy-mounts' }),
      harass: () => dispatch({ type: 'CHEAT', effect: 'harass-borders' }),
      dredge: () => dispatch({ type: 'CHEAT', effect: 'dredge-all' }),
      levy: () => dispatch({ type: 'CHEAT', effect: 'levy-labor' }),
      disband: () => dispatch({ type: 'CHEAT', effect: 'disband-troops' }),
      survey: () => dispatch({ type: 'CHEAT', effect: 'survey-fields' }),
      govern: () => dispatch({ type: 'CHEAT', effect: 'govern-all' }),
      daredevils: () => dispatch({ type: 'CHEAT', effect: 'raise-daredevils' }),
      mint: () => dispatch({ type: 'CHEAT', effect: 'mint-coin' }),
      oxen: () => dispatch({ type: 'CHEAT', effect: 'buy-oxen' }),
      salt: () => dispatch({ type: 'CHEAT', effect: 'boil-salt' }),
      farm: () => dispatch({ type: 'CHEAT', effect: 'farm-fields' }),
      herbs: () => dispatch({ type: 'CHEAT', effect: 'gather-herbs' }),
      beacon: () => dispatch({ type: 'CHEAT', effect: 'light-beacons' }),
      grain: () => dispatch({ type: 'CHEAT', effect: 'sell-grain' }),
      archery: () => dispatch({ type: 'CHEAT', effect: 'drill-archery' }),
      courtesy: () => dispatch({ type: 'CHEAT', effect: 'courtesy-governors' }),
      develop: () => dispatch({ type: 'CHEAT', effect: 'develop-cities' }),
      tariff: () => dispatch({ type: 'CHEAT', effect: 'collect-tariffs' }),
      hunt: () => dispatch({ type: 'CHEAT', effect: 'stage-hunts' }),
      volunteers: () => dispatch({ type: 'CHEAT', effect: 'raise-volunteers' }),
      nets: () => dispatch({ type: 'CHEAT', effect: 'cast-nets' }),
      banquet: () => dispatch({ type: 'CHEAT', effect: 'host-banquets' }),
      pacify: () => dispatch({ type: 'CHEAT', effect: 'pacify-all' }),
      capture: (cityId) => {
        const current = gameRef.current;
        if (!current) return false;
        const targetId = cityId ?? Object.values(current.cities).find((city) => city.owner !== current.playerFaction)?.id;
        return targetId ? dispatch({ type: 'CHEAT', effect: 'capture-city', cityId: targetId }) : false;
      },
      battleMorale: () => dispatch({ type: 'BATTLE_CHEAT', effect: 'morale-max' }),
      battleReinforce: () => dispatch({ type: 'BATTLE_CHEAT', effect: 'reinforce' }),
      battleDemoralize: () => dispatch({ type: 'BATTLE_CHEAT', effect: 'demoralize-enemy' }),
      battleWin: () => dispatch({ type: 'BATTLE_CHEAT', effect: 'instant-win' }),
      win: () => dispatch({ type: 'CHEAT', effect: 'instant-victory' }),
      eternal: () => dispatch({ type: 'CHEAT', effect: 'toggle-eternal' }),
      unlockAchievements: () => {
        const store = unlockAllAchievements();
        achievementsRef.current = store;
        setAchievements(store);
        setToast('已点亮全部 12 枚单机霸业功勋勋章！');
        return true;
      },
      challengeCode: (title = '群雄限时战帖', maxTurns = 12) => (gameRef.current ? encodeChallengeCode(gameRef.current, title, maxTurns) : null),
      victorySeal: () => (gameRef.current ? encodeVictorySeal(gameRef.current) : null),
      shareCode: () => (gameRef.current ? encodeSaveShareCode(gameRef.current) : null),
    };
    return () => {
      delete window.__SANGUO_CHEAT__;
    };
  }, [dispatch, quickSave, undoLastAction]);

  if (booting) return <div className="boot-screen"><div className="boot-seal">群</div><b>正在点检军务与存档…</b><span className="boot-line" /></div>;
  if (game) return <>
    <GameScreen
    state={game} dispatch={dispatch} openModal={changeModal} setModal={changeModal} toast={toast} saveStatus={saveStatus} saveListError={saveListError} onRefreshSaves={refreshSaves}
    onHome={onHome} onNewGame={onNewGame} onSave={onSave} onSettings={onSettings}
    cheatOpen={cheatOpen} setCheatOpen={setCheatOpen}
    automationOpen={automationOpen} setAutomationOpen={setAutomationOpen} executeAutomation={executeAutomation}
    modal={modal} saves={saves} saveToSlot={saveToSlot} loadSlot={loadSlot}
    exportCurrent={exportCurrent} importSaveFile={importSaveFile} isSaving={isSaving}
    settings={settings} setSettings={setSettings} systemReducedMotion={systemReducedMotion} setToast={setToast}
    onStartChallenge={activateGame}
    canUndo={undoCount > 0} onUndo={undoLastAction} onQuickSave={quickSave} onQuickLoad={onQuickLoad}
    customHeroes={customHeroes} onSaveCustomHeroes={handleSaveCustomHeroes}
    achievements={achievements} onRefreshAchievements={refreshAchievements}
    />
    {game.phase === 'battle' && <BattleOverlay state={game} dispatch={dispatch} reducedMotion={reducedMotion} />}
  </>;
  return <Landing
    screen={screen} setScreen={setScreen} scenarioId={scenarioId} setScenarioId={setScenarioId}
    factionId={factionId} setFactionId={setFactionId} difficultyId={difficultyId} setDifficultyId={setDifficultyId} activeFactions={activeFactions}
    selectedScenario={selectedScenario} resumeSave={resumeSave} onContinue={() => resumeSave && activateGame(resumeSave)}
    onBegin={beginCampaign} onManageSaves={() => setModal('saves')} onImport={importSaveFile}
    modal={modal} closeModal={() => changeModal(null)} onSettings={() => changeModal('settings')} saves={saves} refreshSaves={refreshSaves}
    saveListError={saveListError}
    onLoadSave={loadSlot}
    settings={settings} setSettings={setSettings} systemReducedMotion={systemReducedMotion} toast={toast} setToast={setToast}
    eternalRoster={eternalRoster} setEternalRoster={setEternalRoster}
    customHeroes={customHeroes} onSaveCustomHeroes={handleSaveCustomHeroes}
    includeCustomHeroes={includeCustomHeroes} setIncludeCustomHeroes={setIncludeCustomHeroes}
    onCustomHeroes={() => changeModal('custom-heroes')}
    achievements={achievements} onCodex={() => changeModal('codex')}
    onChallenges={() => changeModal('challenges')}
    onStartChallenge={activateGame}
  />;
}

