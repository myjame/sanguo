import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AUTOMATION_PRESETS, AUTOMATION_TURN_CHOICES, AUTOMATION_TROOP_CAP_CHOICES, buildAutomationPlanAsync,
  DEFAULT_AUTOMATION_OPTIONS, supportsAutomationExpansion,
  type AutomationHistoricalEventPolicy,
  type AutomationOptions, type AutomationPlan, type AutomationPreset, type AutomationTroopCap,
  type AutomationExpansionAssessment,
} from '../engine/automation';
import { CITIES, CITY_BY_ID, FACTIONS } from '../data/content';
import { AUTOMATED_ALLIANCE_ACCEPTANCE_THRESHOLD } from '../engine/engine';
import type { GameCommand, GameState } from '../engine/types';
import { Frame } from './ModalFrame';
import { AutomationLibrary } from './AutomationLibrary';
import { readAutomationOptions, writeAutomationOptions } from '../engine/automation-preferences';

const PREVIEW_PAGE_SIZE = 6;
const AUTOMATION_TEMPLATES: ReadonlyArray<{
  id: string;
  name: string;
  summary: string;
  patch: Partial<AutomationOptions>;
}> = [
  {
    id: 'steward',
    name: '王佐内政流',
    summary: '12 季专注屯田、研科、巡查安民与外交结盟。',
    patch: {
      preset: 'stewardship', turns: 12, foodReserve: 900, troopCap: 30_000,
      governors: true, patrolLowOrder: true, research: true, recruitGenerals: true,
      construction: true, recruitTroops: true, reinforceFronts: true, diplomacy: true,
      useStratagems: false, expansion: false,
    },
  },
  {
    id: 'stratagem-siege',
    name: '火攻破城流',
    summary: '24 季先施火计流言削弱守军，再稳步攻城略地。',
    patch: {
      preset: 'balanced', turns: 24, foodReserve: 900, troopCap: 60_000,
      governors: true, patrolLowOrder: true, research: true, recruitGenerals: true,
      construction: true, recruitTroops: true, reinforceFronts: true, diplomacy: false,
      useStratagems: true, expansion: true, expansionRisk: 'balanced',
    },
  },
  {
    id: 'blitz',
    name: '闪电灭国流',
    summary: '48 季高兵力集结、积极出征与自动破城推演。',
    patch: {
      preset: 'unification', turns: 48, foodReserve: 300, troopCap: 120_000,
      governors: true, patrolLowOrder: true, research: true, recruitGenerals: true,
      construction: true, recruitTroops: true, reinforceFronts: true, diplomacy: false,
      useStratagems: true, expansion: true, expansionRisk: 'bold',
    },
  },
  {
    id: 'puk-hegemony',
    name: '威力加强霸业流',
    summary: '24 季优先合建督府、研习秘传特技，并用计略与平衡出征推进霸业。',
    patch: {
      preset: 'unification', turns: 24, foodReserve: 900, troopCap: 60_000,
      governors: true, patrolLowOrder: true, research: true, recruitGenerals: true,
      construction: true, recruitTroops: true, reinforceFronts: true, diplomacy: false,
      useStratagems: true, developSpecialties: true, expansion: true, expansionRisk: 'balanced',
    },
  },
];
const POLICY_LABELS = [
  ['governors', '安排太守', '优先任命能提高金钱产出的武将。'],
  ['patrolLowOrder', '低民心巡查', '己方城池民心低于 58 时优先巡查安民，保障产出与秩序。'],
  ['construction', '建设城池', '按所选方略发展农田、市场、城防与营地。'],
  ['research', '研究科技', '依据方略顺序提升可负担的科技。'],
  ['recruitGenerals', '延揽武将', '按治理、军略或战力权重招募合适人选。'],
  ['recruitTroops', '补充军队', '预留养兵粮草，优先补充前线，利用营地折扣募兵。'],
  ['reinforceFronts', '调兵支援', '留守后方守军，沿道路支援边防与出征集结。'],
  ['diplomacy', '经营外交', `先改善关系，预计接受率达到 ${AUTOMATED_ALLIANCE_ACCEPTANCE_THRESHOLD}% 后提议结盟。`],
  ['useStratagems', '计略辅助', '出征前对高防敌城施展火计或流言（预计成功率 ≥ 60%）。'],
  ['developSpecialties', '合建督府与研习秘传', '满 3 级设施城池自动吸收合并督府，并自动研习秘传特技。'],
  ['expansion', '自动扩张', '只进攻预计能取胜且战损可接受的相邻城池，战斗自动结算。'],
] as const;

type Progress = { applied: number; total: number; announcedAt: number };
type ExecuteBatch = (commands: GameCommand[], onProgress: (applied: number, total: number) => void, signal: AbortSignal) => Promise<{ applied: number; error?: string }>;

function describeProgress(applied: number, total: number, unit: '季' | '步') {
  return `已${unit === '季' ? '模拟' : '执行'} ${applied} ${unit}，共 ${total} ${unit}`;
}

function formatSeason(year: number, season: GameState['season']) {
  return `${year} 年${['春', '夏', '秋', '冬'][season]}`;
}

function describeAssessment(item: AutomationExpansionAssessment) {
  if (item.reason === 'treaty') return '目标受盟约或停战保护，保留外交约定。';
  if (item.reason === 'troop-cap') return `按当时士气与城防，方略筛选约需源城 ${item.requiredGarrison!.toLocaleString()} 人，超过所选集结上限；可调整上限或另选路线。`;
  if (item.reason === 'strength') return `当时可派 ${item.committedTroops.toLocaleString()} 人，未达方略兵力优势要求；约需源城 ${item.requiredGarrison!.toLocaleString()} 人，可继续募兵、支援或恢复士气。`;
  if (item.reason === 'defeat') return `模拟派出 ${item.committedTroops.toLocaleString()} 人后未能攻克，已跳过该战局。`;
  if (item.reason === 'losses') return `虽预计攻克，战损约 ${item.expectedLossPercent}% 超过当前风险容许的 ${item.riskLimitPercent}%，已保留军队。`;
  if (item.reason === 'ready') return `已通过胜负与战损模拟，方案安排 ${item.committedTroops.toLocaleString()} 人出征。`;
  return '当时出征条件不满足，已跳过该路线。';
}

export function AutomationModal({ state, close, onExecute }: {
  state: GameState;
  close: () => void;
  onExecute: ExecuteBatch;
}) {
  const [options, setOptions] = useState(readAutomationOptions);
  const [preview, setPreview] = useState<{ state: GameState; optionsSignature: string; plan: AutomationPlan; year: number; season: GameState['season'] } | null>(null);
  const [message, setMessage] = useState('');
  const [running, setRunning] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [progress, setProgress] = useState<Progress>({ applied: 0, total: 0, announcedAt: 0 });
  const [previewPage, setPreviewPage] = useState(0);
  const previewListId = useId();
  const targetHelpId = useId();
  const previewListRef = useRef<HTMLDivElement>(null);
  const previewActionRef = useRef<HTMLButtonElement>(null);
  const restorePreviewFocus = useRef(false);
  const abortController = useRef<AbortController | null>(null);
  const planningController = useRef<AbortController | null>(null);
  const updateProgress = (applied: number, total: number) => {
    setProgress(({ announcedAt }) => ({
      applied,
      total,
      announcedAt: total > 0 && Math.floor(applied * 4 / total) > Math.floor(announcedAt * 4 / total)
        ? applied : announcedAt,
    }));
  };
  useEffect(() => () => {
    planningController.current?.abort();
    abortController.current?.abort();
  }, []);
  useEffect(() => {
    writeAutomationOptions(options);
  }, [options]);

  const optionsSignature = useMemo(() => JSON.stringify(options), [options]);
  useEffect(() => {
    planningController.current?.abort();
  }, [state]);
  const isCurrentPreview = Boolean(preview)
    && preview!.optionsSignature === optionsSignature
    && (running || preview!.state === state);
  const plan = isCurrentPreview ? preview!.plan : null;
  useEffect(() => {
    if (planning || !restorePreviewFocus.current) return;
    previewActionRef.current?.focus({ preventScroll: true });
    restorePreviewFocus.current = false;
  }, [planning, plan]);
  const groupedSteps = useMemo(() => {
    if (!plan) return [];
    const turns = new Map<number, typeof plan.steps>();
    for (const step of plan.steps) {
      const turnSteps = turns.get(step.turn);
      if (turnSteps) turnSteps.push(step);
      else turns.set(step.turn, [step]);
    }
    return [...turns.entries()];
  }, [plan]);
  const previewPageCount = Math.ceil(groupedSteps.length / PREVIEW_PAGE_SIZE);
  const currentPreviewPage = Math.min(previewPage, Math.max(0, previewPageCount - 1));
  const visibleTurns = groupedSteps.slice(currentPreviewPage * PREVIEW_PAGE_SIZE, (currentPreviewPage + 1) * PREVIEW_PAGE_SIZE);
  const previewPageLabel = (page: number) => {
    const firstTurn = groupedSteps[page * PREVIEW_PAGE_SIZE]?.[0];
    const lastTurn = groupedSteps[Math.min((page + 1) * PREVIEW_PAGE_SIZE, groupedSteps.length) - 1]?.[0];
    return firstTurn === lastTurn ? `第 ${firstTurn} 回合` : `第 ${firstTurn}–${lastTurn} 回合`;
  };
  useEffect(() => {
    if (previewListRef.current) previewListRef.current.scrollTop = 0;
  }, [currentPreviewPage, plan]);
  const { attackCount, reinforcementCount, plannedActionCount } = useMemo(() => {
    if (!plan) return { attackCount: 0, reinforcementCount: 0, plannedActionCount: 0 };

    let attackCount = 0;
    let reinforcementCount = 0;
    let plannedActionCount = 0;
    for (const command of plan.commands) {
      if (command.type === 'START_ATTACK') attackCount += 1;
      if (command.type === 'MOVE_TROOPS') reinforcementCount += 1;
      if (command.type !== 'END_TURN') plannedActionCount += 1;
    }
    return { attackCount, reinforcementCount, plannedActionCount };
  }, [plan]);
  const busy = running || planning;
  const progressUnit = planning ? '季' : '步';
  let status = message;
  if (busy && !status) {
    status = progress.announcedAt > 0
      ? `${describeProgress(progress.announcedAt, progress.total, progressUnit)}。`
      : planning ? '正在模拟方案。' : '正在执行方案。';
  }
  const presetSupportsExpansion = supportsAutomationExpansion(options.preset);
  const expansionEnabled = presetSupportsExpansion && options.expansion;
  const targetCity = options.expansionTargetCityId ? CITY_BY_ID[options.expansionTargetCityId] : undefined;
  let targetHelp = '沿最短道路调兵进攻，攻取后结束方案。';
  if (!presetSupportsExpansion) {
    targetHelp = `「${AUTOMATION_PRESETS[options.preset].name}」暂缓出征，出征设置会保留。`;
  } else if (!expansionEnabled) {
    targetHelp = '自动扩张已关闭，出征设置会保留。';
  } else if (targetCity && state.cities[targetCity.id].owner === state.playerFaction) {
    targetHelp = `「${targetCity.name}」已占领。改选目标或按方略择城后可继续。`;
  }

  const updateOption = <K extends keyof AutomationOptions>(key: K, value: AutomationOptions[K]) => {
    setOptions((current) => ({ ...current, [key]: value }));
    setMessage('');
  };

  const makePreview = async () => {
    if (state.phase !== 'planning') {
      setMessage('战斗进行中无法运行回合方案。');
      return;
    }
    setPlanning(true);
    setProgress({ applied: 0, total: options.turns, announcedAt: 0 });
    setPreview(null);
    setPreviewPage(0);
    setMessage('');
    const controller = new AbortController();
    planningController.current = controller;
    try {
      const result = await buildAutomationPlanAsync(state, options, controller.signal, (checkpoint) => {
        updateProgress(checkpoint.completedTurns, checkpoint.totalTurns);
      }, () => new Promise<void>((resolve) => window.setTimeout(resolve, 0)));
      if (!result) {
        setMessage('方案预览已取消。');
        return;
      }
      setPreview({ state, optionsSignature, plan: result, year: state.year, season: state.season });
      setMessage(result.commands.length ? '预览已生成，可逐季检查。' : '预览已生成，暂无可执行步骤。');
    } catch (error) {
      setMessage(error instanceof Error ? `方案预览失败：${error.message}` : '方案预览失败。');
    } finally {
      planningController.current = null;
      setPlanning(false);
    }
  };

  const runPlan = async () => {
    if (!plan || !isCurrentPreview) {
      setMessage('战局或方案设置已变化，请重新生成预览。');
      return;
    }
    setRunning(true);
    setProgress({ applied: 0, total: plan.commands.length, announcedAt: 0 });
    setMessage('');
    const controller = new AbortController();
    abortController.current = controller;
    try {
      const result = await onExecute(plan.commands, updateProgress, controller.signal);
      if (result.applied < plan.commands.length) {
        setMessage(`${describeProgress(result.applied, plan.commands.length, '步')}。${result.error ?? '推演已停止，进度已保留。'}`);
        return;
      }
      close();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '方案执行失败。');
    } finally {
      abortController.current = null;
      setRunning(false);
    }
  };

  const cancelPreview = () => planningController.current?.abort();
  const requestClose = () => {
    if (running) {
      abortController.current?.abort();
      setMessage('正在停止。已完成的步骤会保留。');
      return;
    }
    cancelPreview();
    close();
  };

  return <Frame title="方略 · 自动推演" subtitle="预设多个战略回合的内政、外交与军务，先预览再执行。" close={requestClose} wide>
    <AutomationLibrary options={options} disabled={busy} onApply={(savedOptions) => {
      setOptions(savedOptions);
      setPreview(null);
      setPreviewPage(0);
      setMessage('');
    }}/>
    <section className="automation-templates" aria-label="一键经典流派">
      <span>经典流派预设</span>
      <div>
        {AUTOMATION_TEMPLATES.map((template) => (
          <button
            key={template.id}
            type="button"
            className="button button-small button-ghost"
            disabled={busy}
            title={template.summary}
            onClick={() => {
              setOptions((current) => ({ ...DEFAULT_AUTOMATION_OPTIONS, expansionTargetCityId: current.expansionTargetCityId, ...template.patch }));
              setPreview(null);
              setPreviewPage(0);
              setMessage(`已套用「${template.name}」，可生成预览检查详情。`);
            }}
          >{template.name}</button>
        ))}
      </div>
    </section>
    <div className="automation-toolbar">
      <label className="form-field"><span>推演时长</span><select value={options.turns} disabled={busy} onChange={(event) => updateOption('turns', Number(event.target.value) as AutomationOptions['turns'])}>
        {AUTOMATION_TURN_CHOICES.map((turns) => <option key={turns} value={turns}>{turns === 1 ? '1 季' : `${turns} 季 · ${turns / 4} 年`}</option>)}
      </select></label>
      <div className="automation-current"><small>当前局势</small><b>{formatSeason(state.year, state.season)} · 第 {state.turn} 回合</b></div>
      <label className="form-field"><span>年度史事方略</span><select value={options.historicalEventPolicy} disabled={busy} onChange={(event) => updateOption('historicalEventPolicy', event.target.value as AutomationHistoricalEventPolicy)} aria-label="自动推演的年度史事处理方式">
        <option value="automatic">按当前方略自动选择</option><option value="relief">优先稳固粮储</option><option value="mobilize">优先增援城池</option><option value="diplomacy">优先改善关系</option><option value="pause">遇史事时暂停</option>
      </select></label>
    </div>
    <label className="form-field automation-target"><span>攻城目标</span><select value={options.expansionTargetCityId ?? ''} disabled={busy || !expansionEnabled} aria-label="自动扩张的指定目标城池" aria-describedby={targetHelpId} onChange={(event) => updateOption('expansionTargetCityId', event.target.value || null)}>
      <option value="">按当前方略择城</option>
      {CITIES.map((city) => {
        const owner = state.cities[city.id].owner;
        const faction = owner ? FACTIONS.find((item) => item.id === owner) : undefined;
        return <option key={city.id} value={city.id} disabled={owner === state.playerFaction}>
          {city.name}{faction ? ` · ${faction.name}` : ' · 中立'}{owner === state.playerFaction ? ' · 已占领' : ''}
        </option>;
      })}
    </select><small id={targetHelpId}>{targetHelp}</small></label>
    <label className="form-field automation-troop-cap"><span>单城集结上限</span><select value={options.troopCap} disabled={busy} aria-label="自动方案单城集结上限" onChange={(event) => updateOption('troopCap', Number(event.target.value) as AutomationTroopCap)}>
      {AUTOMATION_TROOP_CAP_CHOICES.map((cap) => <option key={cap} value={cap}>{cap.toLocaleString()} 人</option>)}
    </select><small>募兵与前线支援按守军、城防和风险准备兵力，最高达到所选人数。更大军团会增加养兵开支。</small></label>
    <fieldset className="automation-presets"><legend>选择方略</legend>
      {(Object.entries(AUTOMATION_PRESETS) as [AutomationPreset, (typeof AUTOMATION_PRESETS)[AutomationPreset]][]).map(([id, preset]) => (
        <label key={id} className={options.preset === id ? 'automation-preset selected' : 'automation-preset'}>
          <input type="radio" name="automation-preset" value={id} checked={options.preset === id} disabled={busy} onChange={() => updateOption('preset', id)} />
          <span><b>{preset.name}</b><small>{preset.description}</small></span>
        </label>
      ))}
    </fieldset>
    <fieldset className="automation-presets"><legend>军粮储备</legend>
      {([
        [300, '快速补充', '募兵后保留较少粮草，优先及时补足驻军。'],
        [900, '均衡储粮', '为募兵与建设保留适中粮草。'],
        [1800, '充足储粮', '保留更多军粮，粮草宽裕时才扩充军队。'],
      ] as const).map(([amount, label, detail]) => (
        <label key={amount} className={options.foodReserve === amount ? 'automation-preset selected' : 'automation-preset'}>
          <input type="radio" name="automation-food-reserve" value={amount} checked={options.foodReserve === amount} disabled={busy} onChange={() => updateOption('foodReserve', amount)} />
          <span><b>{label}</b><small>{detail}</small></span>
        </label>
      ))}
    </fieldset>
    <fieldset className="automation-presets" disabled={busy || !expansionEnabled} aria-describedby={expansionEnabled ? undefined : targetHelpId}><legend>扩张风险{!expansionEnabled && '（暂不生效）'}</legend>
      {([
        ['cautious', '谨慎出征', '要求明显兵力优势后才进攻。'],
        ['balanced', '均衡出征', '在预计兵力占优时发动进攻。'],
        ['bold', '积极出征', '接受较小的兵力优势，扩大进攻机会。'],
      ] as const).map(([risk, label, detail]) => (
        <label key={risk} className={options.expansionRisk === risk ? 'automation-preset selected' : 'automation-preset'}>
          <input type="radio" name="automation-expansion-risk" value={risk} checked={options.expansionRisk === risk} onChange={() => updateOption('expansionRisk', risk)} />
          <span><b>{label}</b><small>{detail}</small></span>
        </label>
      ))}
    </fieldset>
    <fieldset className="automation-policies"><legend>可执行事项</legend>
      {POLICY_LABELS.map(([key, label, detail]) => {
        const needsExpansionPreset = key === 'expansion' || key === 'useStratagems';
        return <label key={key} className="automation-policy">
          <input type="checkbox" checked={options[key]} disabled={busy || (needsExpansionPreset && !presetSupportsExpansion)} onChange={(event) => updateOption(key, event.target.checked)} />
          <span><b>{label}</b><small>{needsExpansionPreset && !presetSupportsExpansion ? '切换到可出征的方略后生效。' : detail}</small></span>
        </label>;
      })}
      <label className="automation-policy">
        <input type="checkbox" checked={options.breakTreatiesForObjectives} disabled={busy || !expansionEnabled} onChange={(event) => updateOption('breakTreatiesForObjectives', event.target.checked)} />
        <span><b>为关键城池解约</b><small>{expansionEnabled ? '仅在能安全攻下相邻目标时解约出征，双方关系各降 35 点。' : '启用自动扩张后生效。'}</small></span>
      </label>
    </fieldset>
    {plan && <section className="automation-preview">
      <div className="automation-preview-head"><div><b>执行预览</b><small>{formatSeason(preview!.year, preview!.season)} 起 · 推进 {plan.completedTurns} 季 · {plannedActionCount} 项行动</small></div><div className="automation-metrics"><span><b>{plan.commands.length}</b> 条执行步骤</span><span><b>{plan.ownedCitiesBefore} → {plan.ownedCitiesAfter}</b> 座城</span>{reinforcementCount > 0 && <span><b>{reinforcementCount}</b> 次调兵支援</span>}{attackCount > 0 && <span><b>{attackCount}</b> 场自动战斗</span>}</div></div>
      <p className="automation-preview-end">预计抵达 {formatSeason(plan.finalState.year, plan.finalState.season)}</p>
      <section className="automation-report" aria-label="方案影响与军师研判">
        <h3>方略影响</h3><p className="automation-report-caption">执行前 → 预计结束</p>
        <dl className="automation-impact" aria-label="方案资源与目标变化">
          {([
            ['gold', '金钱'], ['food', '粮草'], ['troops', '总兵力'], ['objectiveCities', '关键城池'],
          ] as const).map(([key, label]) => {
            const before = Math.floor(plan.report.before[key]);
            const after = Math.floor(plan.report.after[key]);
            const delta = after - before;
            return <div key={key}><dt>{label}</dt><dd><span>{before.toLocaleString()} → <b>{after.toLocaleString()}</b></span><small className={delta < 0 ? 'impact-decrease' : 'impact-increase'}>变化 {delta > 0 ? '+' : ''}{delta.toLocaleString()}</small></dd></div>;
          })}
        </dl>
        <h3>军师研判</h3>
        {plan.report.notes.length > 0 && <ul className="automation-advice">{plan.report.notes.map((note) => <li key={note}>{note}</li>)}</ul>}
        {plan.report.assessments.length > 0 && <>
          <p className="automation-report-caption">推演期间的最近路线检查，按所标回合局势记录。</p>
          <ol className="automation-assessments">{plan.report.assessments.map((item) => <li key={`${item.sourceCityId}:${item.targetCityId}`}>
            <b>{CITY_BY_ID[item.sourceCityId].name} → {CITY_BY_ID[item.targetCityId].name}</b><small>第 {item.turn} 回合检查</small><p>{describeAssessment(item)}</p>
          </li>)}</ol>
        </>}
      </section>
      {groupedSteps.length > 0 && <>
        {previewPageCount > 1 && <nav className="automation-pagination" aria-label="方案预览分页">
          <button type="button" className="button button-ghost" aria-label="上一页预览" aria-controls={previewListId} disabled={currentPreviewPage === 0} onClick={() => setPreviewPage(currentPreviewPage - 1)}>上一页</button>
          <label><span>查看回合</span><select aria-label="选择预览回合范围" aria-controls={previewListId} value={currentPreviewPage} onChange={(event) => setPreviewPage(Number(event.target.value))}>
            {Array.from({ length: previewPageCount }, (_, page) => <option key={page} value={page}>{previewPageLabel(page)}</option>)}
          </select></label>
          <button type="button" className="button button-ghost" aria-label="下一页预览" aria-controls={previewListId} disabled={currentPreviewPage === previewPageCount - 1} onClick={() => setPreviewPage(currentPreviewPage + 1)}>下一页</button>
          <small role="status">第 {currentPreviewPage + 1} / {previewPageCount} 页 · {previewPageLabel(currentPreviewPage)}</small>
        </nav>}
        <div ref={previewListRef} id={previewListId} className="automation-turn-list" role="region" aria-label="逐季行动预览" tabIndex={0}>{visibleTurns.map(([turn, steps]) => <article key={turn} className="automation-turn"><b>第 {turn} 回合</b><ul>{steps.map((step, index) => <li key={`${turn}-${index}`} className={step.command.type === 'START_ATTACK' ? 'automation-attack' : step.command.type === 'HISTORICAL_EVENT_CHOICE' ? 'automation-event' : ''}>{step.label}</li>)}</ul></article>)}</div>
      </>}
      {plan.finalState.phase === 'ended' && <p className="modal-note">预计方案会在 {plan.finalState.year} 年结束战役。</p>}
      {plan.finalState.pendingEvent && <p className="modal-note">方案将在「{plan.finalState.pendingEvent.title}」处暂停，等待你选择应对方略。</p>}
    </section>}
    <div className="automation-footer">
      {busy && <div className="automation-progress" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.applied} aria-valuetext={describeProgress(progress.applied, progress.total, progressUnit)} aria-label={planning ? '方案预览进度' : '自动推演进度'}>
        <div className="automation-progress-copy"><span>{planning ? '正在模拟方案' : '正在执行方案'}</span><b>{progress.applied} / {progress.total} {progressUnit}</b></div>
        <div className="automation-progress-track"><i style={{ width: `${progress.total ? progress.applied / progress.total * 100 : 0}%` }}/></div>
      </div>}
      <p className={`automation-status ${message ? 'modal-note' : 'visually-hidden'}`} role="status" aria-atomic="true">{status}</p>
      <div className="modal-actions automation-actions">
        <button className="button button-ghost" onClick={planning ? cancelPreview : requestClose}>{planning ? '取消预览' : running ? '停止推演' : '取消'}</button>
        {!plan ? <button ref={previewActionRef} className="button button-gold" onClick={() => { restorePreviewFocus.current = true; void makePreview(); }} disabled={state.phase !== 'planning' || busy}>{planning ? '正在生成预览…' : '生成执行预览'}</button> : <>
          <button className="button button-ghost" onClick={() => { restorePreviewFocus.current = true; void makePreview(); }} disabled={busy}>重新预览</button>
          <button ref={previewActionRef} className="button button-gold" onClick={() => void runPlan()} disabled={!isCurrentPreview || plan.commands.length === 0 || running}>{running ? '正在推进局势…' : plan.completedTurns ? `执行 ${plan.completedTurns} 季方案` : '执行本季方案'}</button>
        </>}
      </div>
    </div>
  </Frame>;
}
