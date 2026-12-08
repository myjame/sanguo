import type { CSSProperties } from 'react';
import { useId, useMemo, useState } from 'react';
import { CITIES, CITY_BY_ID, FACTIONS, GENERAL_TRAIT_DESCRIPTIONS, PUK_SECRET_TRAITS, TREASURE_BY_ID, type FactionId } from '../data/content';
import {
  estimatePersuadeSuccess, estimateStratagemSuccess, getAdjacentAttackTargets, getAvailableCommanders, getAvailableGenerals,
  getCapturedPrisoners, getDefenderFormation, getDiplomacyRelationCapReason, getEffectiveGeneralStats, getEffectiveGeneralTraits,
  getFaction, getFormationModifiers, getFormationOutfittingCost, getGeneral, getGeneralRecruitmentBlockReason, getOwnedCities, relationLabel,
} from '../engine/engine';
import {
  BUILDING_COSTS, CITY_SPECIALTIES, COALITION_CRUSADE_COST, DEBATE_CARDS, DIPLOMACY_EXCHANGE_COSTS, GENERAL_RECRUIT_COST, GENERAL_STAT_LABELS, GRANT_TRAIT_COST,
  PERSUADE_PRISONER_COST, REWARD_GENERAL_COST, SEARCH_TREASURE_COST, STRATAGEM_COSTS, SWORN_OATH_COST, TRAIN_GENERAL_COST, UNIT_FORMATIONS,
  type CityBuilding, type CitySpecialty, type DebateCard, type GameCommand, type GameState, type GeneralStatKey, type StratagemKind, type UnitFormation,
} from '../engine/types';
import { Frame } from './ModalFrame';
import { AttackPreviewPanel } from './AttackPreviewPanel';

export type ModalKind = 'cities' | 'attack' | 'move' | 'stratagem' | 'recruit' | 'build' | 'diplomacy' | 'technology' | 'generals' | 'chronicle' | 'challenges' | 'custom-heroes' | 'court' | 'codex' | 'saves' | 'settings' | null;
type Dispatch = (command: GameCommand) => boolean;
interface BaseModalProps { state: GameState; close: () => void; dispatch: Dispatch }
const BUILDING_GLYPHS: Record<CityBuilding, string> = {
  farm: '田',
  market: '市',
  barracks: '营',
  wall: '城',
  academy: '学',
};

function GeneralTraits({ traits, skill }: { traits: string[]; skill: string }) {
  return <p className="general-traits">{traits.map((trait, index) => <span key={trait} title={GENERAL_TRAIT_DESCRIPTIONS[trait] ?? '将领特性'} aria-label={`${trait}，${GENERAL_TRAIT_DESCRIPTIONS[trait] ?? ''}`}>
    {index > 0 ? ' · ' : ''}{trait}
  </span>)} · {skill}</p>;
}
export function AttackModal({ state, close, dispatch, initialTargetId }: BaseModalProps & { initialTargetId?: string }) {
  const source = state.cities[state.selectedCityId];
  const { targets, hasProtectedNeighbors } = useMemo(
    () => getAdjacentAttackTargets(state, state.selectedCityId), [state],
  );
  const [targetId, setTargetId] = useState(() => targets.find((city) => city.id === initialTargetId)?.id ?? targets[0]?.id ?? '');
  const maxTroops = Math.max(0, Math.floor(source?.troops ?? 0) - 200);
  const [amount, setAmount] = useState(Math.min(1500, Math.max(300, Math.floor(maxTroops * .65))));
  const selectedAmount = maxTroops >= 300 ? Math.max(300, Math.min(Math.floor(amount), maxTroops)) : 0;
  const roster = getAvailableCommanders(state);
  const [commanderId, setCommanderId] = useState(roster[0]?.id ?? '');
  const [lieutenantId, setLieutenantId] = useState('');
  const [mode, setMode] = useState<'manual' | 'auto'>('manual');
  const [formation, setFormation] = useState<UnitFormation>('standard');
  const effectiveLieutenantId = lieutenantId && lieutenantId !== commanderId && roster.some((g) => g.id === lieutenantId)
    ? lieutenantId : '';
  const lieutenantOptions = roster.filter((g) => g.id !== commanderId);
  const target = targets.find((city) => city.id === targetId);
  const targetDef = target ? CITY_BY_ID[target.id] : undefined;
  const defenderCommanderId = target?.owner
    ? (target.governorId ?? state.factions[target.owner]?.roster[0] ?? '')
    : '';
  const defenderFormation = target ? getDefenderFormation(state, target.id, defenderCommanderId) : 'standard';
  const outfittingCost = source ? getFormationOutfittingCost(state, source.id, formation) : 0;
  const formationCounter = targetDef
    ? getFormationModifiers(formation, defenderFormation, targetDef.terrain, target!.fort >= 2)
    : null;
  const playerGold = state.factions[state.playerFaction]?.gold ?? 0;
  const insufficientAttackForce = maxTroops < 300;
  const attackForceBlockReason = '当前驻军不足 500 人，无法出征。';
  let attackUnavailableReason: string | undefined;
  if (!target) attackUnavailableReason = '请选择攻击目标。';
  else if (source?.owner !== state.playerFaction) attackUnavailableReason = '出征城池已不归我方。';
  else if (insufficientAttackForce) attackUnavailableReason = attackForceBlockReason;
  else if (state.phase === 'battle') attackUnavailableReason = '战斗进行中，暂不可出征。';
  else if (state.phase === 'ended') attackUnavailableReason = '本局战役已结束，无法出征。';
  else if (state.phase !== 'planning') attackUnavailableReason = '当前阶段无法出征。';
  else if (state.factions[state.playerFaction].actionPoints < 1) attackUnavailableReason = '本回合军令已用完。';
  else if (outfittingCost > 0 && playerGold < outfittingCost) {
    attackUnavailableReason = `金钱不足，整备${UNIT_FORMATIONS[formation].name}需 ${outfittingCost} 金。`;
  }
  const attackUnavailable = Boolean(attackUnavailableReason);
  const attackReasonId = attackUnavailableReason === attackForceBlockReason
    ? 'attack-force-note' : 'attack-unavailable-note';

  return <Frame title="出征 · 选择目标" subtitle={`自 ${CITIES.find((city) => city.id === source?.id)?.name ?? '城池'} 发兵，至少留 200 人守城。`} close={close}>
    {targets.length ? (
      <>
        <div className="target-list">
          {targets.map((city) => {
            const definition = CITIES.find((item) => item.id === city.id)!;
            const owner = city.owner ? getFaction(city.owner)?.name : '中立守军';
            return <button
              key={city.id}
              className={`target-option ${targetId === city.id ? 'chosen' : ''}`}
              aria-pressed={targetId === city.id}
              onClick={() => setTargetId(city.id)}
            >
              <span><b>{definition.name}</b><small>{owner} · 城防 {city.fort}</small></span>
              <strong>{city.troops.toLocaleString()}<small> 守军</small></strong>
            </button>;
          })}
        </div>
        <label className="form-field">
          <span>主将</span>
          <select value={commanderId} onChange={(event) => setCommanderId(event.target.value)}>
            {roster.length === 0 && <option value="">偏将代行</option>}
            {roster.map((general) => {
              const injury = state.generals[general.id]?.injury ?? 0;
              return <option key={general.id} value={general.id}>
                {general.name} · 武 {general.stats.warfare} / 智 {general.stats.strategy}
                {' / 忠 '}{state.generals[general.id]?.loyalty ?? 68}
                {injury > 0 ? ` / 伤 ${injury}%（战力 −${Math.round(injury * 0.3)}%）` : ''}
              </option>;
            })}
          </select>
        </label>
        {lieutenantOptions.length > 0 && (
          <label className="form-field">
            <span>副将（可选 · 同行金兰额外合击 +12%）</span>
            <select aria-label="随军副将" value={effectiveLieutenantId} onChange={(event) => setLieutenantId(event.target.value)}>
              <option value="">不设副将</option>
              {lieutenantOptions.map((general) => (
                <option key={general.id} value={general.id}>
                  {general.name} · 武 {getEffectiveGeneralStats(state, general).warfare} / 智 {getEffectiveGeneralStats(state, general).strategy}
                  {state.generals[commanderId]?.swornId === general.id ? ' · ★金兰' : ''}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="range-field">
          <span>出征兵力 <b>{selectedAmount.toLocaleString()}</b></span>
          <input
            type="range"
            aria-label="出征兵力"
            aria-describedby="attack-force-note"
            min={maxTroops >= 300 ? 300 : 0}
            max={maxTroops}
            step="1"
            value={selectedAmount}
            disabled={insufficientAttackForce}
            onChange={(event) => setAmount(Number(event.target.value))}
          />
          <small id="attack-force-note">
            {maxTroops >= 300
              ? `留守 ${Math.max(0, (source?.troops ?? 0) - selectedAmount).toLocaleString()} 人`
              : attackForceBlockReason}
          </small>
        </label>
        <div className="attack-force-presets" role="group" aria-label="可用出征兵力快捷配置">
          {([[30, '三成可用'], [50, '半数可用'], [70, '七成可用'], [100, '全部可用']] as const).map(([percent, label]) => {
            const force = Math.max(300, Math.floor(maxTroops * percent / 100));
            return <button
              type="button"
              key={percent}
              disabled={insufficientAttackForce}
              aria-describedby={insufficientAttackForce ? 'attack-force-note' : undefined}
              aria-pressed={selectedAmount === force}
              onClick={() => setAmount(force)}
            >{label}</button>;
          })}
        </div>
        <fieldset className="formation-choices">
          <legend>兵科整备 · 敌守军：{UNIT_FORMATIONS[defenderFormation].name}</legend>
          <div className="formation-grid">
            {(Object.entries(UNIT_FORMATIONS) as [UnitFormation, (typeof UNIT_FORMATIONS)[UnitFormation]][]).map(([id, info]) => {
              const cost = source ? getFormationOutfittingCost(state, source.id, id) : info.baseGold;
              const counter = targetDef
                ? getFormationModifiers(id, defenderFormation, targetDef.terrain, target!.fort >= 2).counterRelation
                : 'neutral';
              const selected = formation === id;
              return <button
                key={id}
                type="button"
                className={`formation-card ${selected ? 'formation-selected' : ''}`}
                aria-pressed={selected}
                title={info.summary}
                onClick={() => setFormation(id)}
              >
                <div><b>{info.glyph} · {info.name}</b><span>{cost > 0 ? `${cost} 金` : '无额外花费'}</span></div>
                <small>{info.summary}</small>
                {id !== 'standard' && counter !== 'neutral' && (
                  <em className={counter === 'advantage' ? 'counter-good' : 'counter-bad'}>
                    {counter === 'advantage' ? '克制守军 +18%' : '受守军克制 −8%'}
                  </em>
                )}
              </button>;
            })}
          </div>
          {formation !== 'standard' && formationCounter && (
            <small className="formation-status">
              已选{UNIT_FORMATIONS[formation].name}（整备费 {outfittingCost} 金 · 战力系数 ×{formationCounter.power.toFixed(2)}）。
            </small>
          )}
        </fieldset>
        <fieldset className="battle-mode-choices">
          <legend>战斗方式</legend>
          <button type="button" aria-pressed={mode === 'manual'} className={mode === 'manual' ? 'mode-selected' : ''} onClick={() => setMode('manual')}>
            手动指挥
          </button>
          <button type="button" aria-pressed={mode === 'auto'} className={mode === 'auto' ? 'mode-selected' : ''} onClick={() => setMode('auto')}>
            军师速决
          </button>
        </fieldset>
        <AttackPreviewPanel
          state={state}
          fromId={source.id}
          toId={targetId}
          amount={selectedAmount}
          commanderId={commanderId}
          lieutenantId={effectiveLieutenantId}
          formation={formation}
          disabled={attackUnavailable}
        />
        <div className="modal-note">
          主将、兵力与城防影响胜负。手动战斗中可发布阵令或随时结算。
          {roster.length === 0 && '当前没有可用武将，由偏将代行，无法发动主将技。'}
        </div>
        {attackUnavailableReason && attackUnavailableReason !== attackForceBlockReason &&
          <p className="modal-note" id="attack-unavailable-note">{attackUnavailableReason}</p>}
        <div className="modal-actions">
          <button className="button button-ghost" onClick={close}>取消</button>
          <button
            className="button button-danger"
            disabled={attackUnavailable}
            aria-describedby={attackUnavailable ? attackReasonId : undefined}
            onClick={() => {
              const accepted = dispatch({
                type: 'START_ATTACK', fromId: source.id, toId: targetId,
                amount: selectedAmount, commanderId, mode,
                ...(effectiveLieutenantId ? { lieutenantId: effectiveLieutenantId } : {}),
                ...(formation !== 'standard' ? { formation } : {}),
              });
              if (accepted) close();
            }}
          >{mode === 'manual' ? '出征迎敌' : '出征 · 自动结算'}</button>
        </div>
      </>
    ) : (
      <div className="empty-state">
        <span>◎</span>
        <b>没有可进攻的相邻城池</b>
        {hasProtectedNeighbors && <p>相邻势力受盟约或停战保护。</p>}
        <button className="button button-ghost" onClick={close}>返回地图</button>
      </div>
    )}
  </Frame>;
}

export function MoveModal({ state, close, dispatch, initialTargetId }: BaseModalProps & { initialTargetId?: string }) {
  const source = state.cities[state.selectedCityId];
  const targets = (CITIES.find((city) => city.id === source?.id)?.neighbors ?? []).map((id) => state.cities[id]).filter((city) => city?.owner === state.playerFaction);
  const [targetId, setTargetId] = useState(() => targets.find((city) => city.id === initialTargetId)?.id ?? targets[0]?.id ?? '');
  const target = targets.find((city) => city.id === targetId);
  const destinationCapacity = target ? Number.MAX_SAFE_INTEGER - target.troops : 0;
  const maxTroops = Math.max(0, Math.min(Math.floor(source?.troops ?? 0) - 100, destinationCapacity));
  const [amount, setAmount] = useState(Math.min(900, maxTroops));
  const selectedAmount = maxTroops >= 100 ? Math.max(100, Math.min(Math.floor(amount), maxTroops)) : 0;
  let transferUnavailableReason: string | undefined;
  if (!target) transferUnavailableReason = '请选择目标城池。';
  else if (source?.owner !== state.playerFaction) transferUnavailableReason = '出发城池已不归我方。';
  else if (destinationCapacity < 100) transferUnavailableReason = '目标城池可接收的兵力不足 100 人。';
  else if (maxTroops < 100) transferUnavailableReason = '当前驻军不足 200 人，无法调兵。';
  else if (state.phase === 'battle') transferUnavailableReason = '战斗进行中，暂不可调兵。';
  else if (state.phase === 'ended') transferUnavailableReason = '本局战役已结束，无法调兵。';
  else if (state.phase !== 'planning') transferUnavailableReason = '当前阶段无法调兵。';
  else if (state.factions[state.playerFaction].actionPoints < 1) transferUnavailableReason = '本回合军令已用完。';
  const transferUnavailable = Boolean(transferUnavailableReason);
  const transferNote = transferUnavailableReason
    ?? `留守 ${Math.max(0, (source?.troops ?? 0) - selectedAmount).toLocaleString()} 人，至少保留 100 人。`;
  return <Frame title="调度 · 移动军队" subtitle={`从 ${CITIES.find((city) => city.id === source?.id)?.name ?? '城池'} 调兵至相邻据点。`} close={close}>
    {targets.length ? (
      <>
        <div className="target-list">
          {targets.map((city) => {
            const definition = CITIES.find((item) => item.id === city.id);
            return <button
              key={city.id}
              className={`target-option ${city.id === targetId ? 'chosen' : ''}`}
              aria-pressed={city.id === targetId}
              onClick={() => {
                setTargetId(city.id);
                setAmount(Math.min(
                  900,
                  Math.max(0, (source?.troops ?? 0) - 100),
                  Number.MAX_SAFE_INTEGER - city.troops,
                ));
              }}
            >
              <span><b>{definition?.name ?? city.id}</b><small>当前驻军</small></span>
              <strong>{city.troops.toLocaleString()}<small> 人</small></strong>
            </button>;
          })}
        </div>
        <label className="range-field">
          <span>调动兵力 <b>{selectedAmount.toLocaleString()}</b></span>
          <input
            type="range"
            aria-label="调动兵力"
            aria-describedby="move-troops-note"
            min={maxTroops >= 100 ? 100 : 0}
            max={maxTroops}
            step="1"
            value={selectedAmount}
            disabled={maxTroops < 100}
            onChange={(event) => setAmount(Number(event.target.value))}
          />
          <small id="move-troops-note">{transferNote}</small>
        </label>
        <div className="modal-actions">
          <button className="button button-ghost" onClick={close}>取消</button>
          <button
            className="button button-gold"
            disabled={transferUnavailable}
            aria-describedby={transferUnavailable ? 'move-troops-note' : undefined}
            onClick={() => {
              if (dispatch({ type: 'MOVE_TROOPS', fromId: source.id, toId: targetId, amount: selectedAmount })) close();
            }}
          >下达调令</button>
        </div>
      </>
    ) : (
      <div className="empty-state">
        <span>⇢</span>
        <b>没有可调兵的相邻己方城池</b>
        <button className="button button-ghost" onClick={close}>返回</button>
      </div>
    )}
  </Frame>;
}

export function RecruitModal({ state, close, dispatch }: BaseModalProps) {
  const available = getAvailableGenerals(state).slice(0, 9);
  const prisoners = getCapturedPrisoners(state);
  const city = state.selectedCityId;
  const faction = state.factions[state.playerFaction];
  const goldCost = GENERAL_RECRUIT_COST.gold;
  const options = [...available, ...prisoners.filter((person) => !available.some((general) => general.id === person.id))];
  return <Frame title="招贤 · 延揽英才" subtitle={`在 ${CITIES.find((item) => item.id === city)?.name ?? '己方城池'} 访求良将，招募需要 ${goldCost} 金与 ${GENERAL_RECRUIT_COST.action} 点行动。`} close={close} wide>
    {options.length ? <div className="general-pool">{options.map((general) => {
      const person = state.generals[general.id];
      const captured = person.capturedBy === state.playerFaction;
      const recruitmentBlockReason = getGeneralRecruitmentBlockReason(state, general.id)
        ?? (faction.gold < goldCost ? `金钱不足，需要 ${goldCost} 金。` : undefined)
        ?? (faction.actionPoints < GENERAL_RECRUIT_COST.action ? '本回合军令已用完。' : undefined);
      const recruitBlockReasonId = `recruit-block-${general.id}`;
      const recruitDisabled = Boolean(recruitmentBlockReason);
      const releaseBlockReason = faction.actionPoints < GENERAL_RECRUIT_COST.action
        ? '本回合军令已用完。' : undefined;
      const releaseBlockReasonId = releaseBlockReason === recruitmentBlockReason
        ? recruitBlockReasonId : `release-block-${general.id}`;

      return <article className="general-card" key={general.id}>
        <div className={`general-seal archetype-${general.archetype}`}>
          <span>{general.name.slice(-1)}</span>
        </div>
        <div className="general-copy">
          <div className="general-name">
            <b>{general.name}</b>
            <span>{captured ? '俘虏' : general.archetype}</span>
          </div>
          <GeneralTraits traits={general.traits} skill={general.skill}/>
          <div className="stat-pips">
            <span>武 {general.stats.warfare}</span>
            <span>智 {general.stats.strategy}</span>
            <span>政 {general.stats.governance}</span>
            <span>魅 {general.stats.charisma}</span>
          </div>
        </div>
        {captured ? (
          <div className="prisoner-actions">
            <button
              className="button button-small button-gold"
              disabled={recruitDisabled}
              aria-describedby={recruitmentBlockReason ? recruitBlockReasonId : undefined}
              title={recruitmentBlockReason}
              onClick={() => {
                if (dispatch({ type: 'RECRUIT_GENERAL', generalId: general.id, cityId: city })) close();
              }}
            >招降 · {goldCost}金</button>
            <button
              className="button button-small button-ghost"
              disabled={Boolean(releaseBlockReason)}
              aria-describedby={releaseBlockReason ? releaseBlockReasonId : undefined}
              title={releaseBlockReason}
              onClick={() => {
                if (dispatch({ type: 'RELEASE_PRISONER', generalId: general.id })) close();
              }}
            >释放</button>
            {recruitmentBlockReason &&
              <small className="recruit-block-reason" id={recruitBlockReasonId}>{recruitmentBlockReason}</small>}
            {releaseBlockReason && releaseBlockReason !== recruitmentBlockReason &&
              <small className="recruit-block-reason" id={releaseBlockReasonId}>{releaseBlockReason}</small>}
          </div>
        ) : (
          <div className="recruit-actions">
            <button
              className="button button-small button-gold"
              disabled={recruitDisabled}
              aria-describedby={recruitmentBlockReason ? recruitBlockReasonId : undefined}
              title={recruitmentBlockReason}
              onClick={() => {
                if (dispatch({ type: 'RECRUIT_GENERAL', generalId: general.id, cityId: city })) close();
              }}
            >招募</button>
            {recruitmentBlockReason &&
              <small className="recruit-block-reason" id={recruitBlockReasonId}>{recruitmentBlockReason}</small>}
          </div>
        )}
      </article>;
    })}</div> : <div className="empty-state"><span>人</span><b>暂未发现可招募武将</b><p>名将按时代陆续登场；俘虏可在此释放。</p><button className="button button-ghost" onClick={close}>知道了</button></div>}
  </Frame>;
}

export function BuildModal({ state, close, dispatch }: BaseModalProps) {
  const reasonIdPrefix = useId();
  const city = state.cities[state.selectedCityId];
  const buildings = Object.entries(BUILDING_COSTS) as [CityBuilding, (typeof BUILDING_COSTS)[CityBuilding]][];
  const specialties = Object.entries(CITY_SPECIALTIES) as [CitySpecialty, (typeof CITY_SPECIALTIES)[CitySpecialty]][];
  const faction = state.factions[state.playerFaction];

  return <Frame title="城建 · 兴业固本" subtitle={`${CITIES.find((item) => item.id === city.id)?.name} · 建设消耗行动点，设施最多三级，满级后可吸收合并督府。`} close={close} wide>
    <div className="building-list">
      {buildings.map(([id, building]) => {
        const level = city.buildings[id];
        const gold = building.gold * (level + 1);
        const food = building.food * (level + 1);
        let disabledReason: string | undefined;
        if (level >= 3) disabledReason = '设施已达最高等级。';
        else if (faction.actionPoints < 1) disabledReason = '本回合军令已用完。';
        else if (faction.gold < gold) disabledReason = `金钱不足，需 ${gold} 金。`;
        else if (faction.food < food) disabledReason = `粮草不足，需 ${food} 粮。`;
        const disabledReasonId = `${reasonIdPrefix}-building-${id}`;

        return <article className="building-card" key={id}>
          <div className="building-symbol">{BUILDING_GLYPHS[id]}</div>
          <div className="building-copy">
            <div><b>{building.name}</b><span>Lv.{level}/3</span></div>
            <p>{building.description}</p>
            <small>花费 {gold} 金{food ? ` · ${food} 粮` : ''}</small>
            {disabledReason && <small className="building-block-reason" id={disabledReasonId}>{disabledReason}</small>}
          </div>
          <button
            className="button button-small button-ghost"
            disabled={Boolean(disabledReason)}
            aria-describedby={disabledReason ? disabledReasonId : undefined}
            title={disabledReason}
            onClick={() => {
              if (dispatch({ type: 'DEVELOP_CITY', cityId: city.id, building: id })) close();
            }}
          >{level >= 3 ? '已满级' : '建设'}</button>
        </article>;
      })}
    </div>
    <section className="specialty-section" aria-label="吸收合并督府">
      <div className="specialty-section-head">
        <h3>威力加强 · 吸收合并督府</h3>
        <small>{city.specialty ? `已建成：${CITY_SPECIALTIES[city.specialty].name}` : '每城限立一座特化督府'}</small>
      </div>
      <div className="specialty-list">
        {specialties.map(([id, spec]) => {
          const isBuilt = city.specialty === id;
          let disabledReason: string | undefined;
          if (city.specialty) disabledReason = isBuilt ? '本城已建成该督府。' : `已建有「${CITY_SPECIALTIES[city.specialty].name}」。`;
          else if (city.buildings[spec.building] < 3) disabledReason = `需${BUILDING_COSTS[spec.building].name}达 Lv.3。`;
          else if (faction.actionPoints < 1) disabledReason = '本回合军令已用完。';
          else if (faction.gold < spec.gold) disabledReason = `金钱不足，需 ${spec.gold} 金。`;
          else if (faction.food < spec.food) disabledReason = `粮草不足，需 ${spec.food} 粮。`;
          return <article className={`specialty-card ${isBuilt ? 'specialty-built' : ''}`} key={id}>
            <div className="specialty-glyph">{spec.glyph}</div>
            <div className="specialty-copy">
              <div><b>{spec.name}</b><span>{spec.gold} 金{spec.food ? ` · ${spec.food} 粮` : ''}</span></div>
              <p>{spec.description}</p>
              {disabledReason && <small className="specialty-block-reason">{disabledReason}</small>}
            </div>
            <button
              type="button"
              className="button button-small button-gold"
              disabled={Boolean(disabledReason)}
              title={disabledReason}
              onClick={() => {
                if (dispatch({ type: 'ABSORB_CITY_FACILITY', cityId: city.id, specialty: id })) close();
              }}
            >{isBuilt ? '已建成' : '合建督府'}</button>
          </article>;
        })}
      </div>
    </section>
  </Frame>;
}

export function DiplomacyModal({ state, close, dispatch }: BaseModalProps) {
  const capReasonIdPrefix = useId();
  const [activePanel, setActivePanel] = useState<{ factionId: FactionId; kind: 'exchange' | 'debate' } | null>(null);
  const [prisonerId, setPrisonerId] = useState('');
  const [swapPrisonerId, setSwapPrisonerId] = useState('');
  const [debateGoal, setDebateGoal] = useState<'ceasefire' | 'alliance'>('ceasefire');
  const [debateCards, setDebateCards] = useState<[DebateCard, DebateCard, DebateCard]>(['logic', 'passion', 'interest']);
  const commanders = useMemo(
    () => [...getAvailableCommanders(state)].sort((a, b) => {
      const aStats = getEffectiveGeneralStats(state, a);
      const bStats = getEffectiveGeneralStats(state, b);
      return (bStats.strategy + bStats.charisma) - (aStats.strategy + aStats.charisma);
    }),
    [state],
  );
  const [envoyId, setEnvoyId] = useState(() => commanders[0]?.id ?? '');
  const cityCounts = useMemo(() => {
    const counts = Object.fromEntries(FACTIONS.map((faction) => [faction.id, 0])) as Record<FactionId, number>;
    for (const city of Object.values(state.cities)) {
      if (city.owner) counts[city.owner] += 1;
    }
    return counts;
  }, [state.cities]);
  const otherFactions = FACTIONS.filter((faction) => faction.id !== state.playerFaction
    && state.factions[faction.id].active && cityCounts[faction.id] > 0);
  const activeEnvoyId = commanders.some((general) => general.id === envoyId) ? envoyId : commanders[0]?.id ?? '';
  return <Frame title="外交 · 合纵连横" subtitle="提案门槛看对方态度；可进行军资战俘交换或遣使舌战。" close={close} wide>
    <div className="diplomacy-list">
      {otherFactions.map((faction) => {
        const playerState = state.factions[state.playerFaction];
        const otherState = state.factions[faction.id];
        const playerRelation = playerState.relations[faction.id] ?? 0;
        const reception = otherState.relations[state.playerFaction] ?? -20;
        const relationName = relationLabel(playerRelation);
        const treaties = playerState.treaties[faction.id] ?? [];
        const otherCityCount = cityCounts[faction.id];
        const actionPointShortage = playerState.actionPoints < 1 ? '本回合军令已用完。' : undefined;
        const capReason = getDiplomacyRelationCapReason(playerState, otherState);
        const capReasonId = `${capReasonIdPrefix}-${faction.id}`;
        const improveDisabledReason = actionPointShortage ?? capReason ?? (playerState.gold < 120 ? '改善关系需 120 金。' : undefined);
        const allianceDisabledReason = actionPointShortage
          ?? (treaties.includes('alliance') ? '当前已有盟约。' : undefined)
          ?? (reception < 5 ? `对方态度为 ${reception}，提议结盟需达到 5。` : undefined)
          ?? (playerState.gold < 260 ? '提议结盟需 260 金。' : undefined);
        const ceasefireDisabledReason = actionPointShortage
          ?? (treaties.includes('ceasefire') ? '当前已有停战约定。' : undefined)
          ?? (reception < -35 ? `对方态度为 ${reception}，请求停战需达到 −35。` : undefined)
          ?? (playerState.gold < 150 ? '请求停战需 150 金。' : undefined);
        const breakTreatyDisabledReason = actionPointShortage;
        const exchangeOpen = activePanel?.factionId === faction.id && activePanel.kind === 'exchange';
        const debateOpen = activePanel?.factionId === faction.id && activePanel.kind === 'debate';
        const ourCapturedByThem = exchangeOpen
          ? Object.values(state.generals).filter((g) => g.alive && g.faction === state.playerFaction && g.capturedBy === faction.id)
          : [];
        const theirCapturedByUs = exchangeOpen
          ? Object.values(state.generals).filter((g) => g.alive && g.faction === faction.id && g.capturedBy === state.playerFaction)
          : [];
        const selectedPrisonerId = ourCapturedByThem.some((g) => g.id === prisonerId) ? prisonerId : ourCapturedByThem[0]?.id ?? '';
        const selectedSwapId = theirCapturedByUs.some((g) => g.id === swapPrisonerId) ? swapPrisonerId : '';
        const canRequestFood = !actionPointShortage && (treaties.includes('alliance') || reception >= 45)
          && otherCityCount >= 2 && otherState.food >= 1200;
        const debateThreshold = debateGoal === 'alliance' ? -10 : -60;
        const debateDisabledReason = actionPointShortage
          ?? (treaties.includes(debateGoal) ? '该约定已经生效。' : undefined)
          ?? (!activeEnvoyId ? '暂无可出使武将。' : undefined)
          ?? (reception < debateThreshold ? `对方态度低于 ${debateThreshold}，拒不接见使节。` : undefined)
          ?? (playerState.gold < DIPLOMACY_EXCHANGE_COSTS.debateGold ? `遣使舌战需 ${DIPLOMACY_EXCHANGE_COSTS.debateGold} 金。` : undefined);
        return <article className="diplomacy-card" key={faction.id}>
          <div className="faction-emblem" style={{ '--faction-color': faction.color } as CSSProperties}>{faction.name.slice(0,1)}</div>
          <div className="diplomacy-main">
            <div className="diplomacy-title">
              <b>{faction.name}</b>
              <span className={`relation-tag relation-${relationName}`}>我方{relationName} · {playerRelation}</span>
            </div>
            <small>对方态度 {reception} · {treaties.length ? treaties.map((treaty) => treaty === 'alliance' ? '盟约' : '停战').join(' / ') : `控制 ${otherCityCount} 城`}</small>
            {capReason && <small className="diplomacy-cap-reason" id={capReasonId}>{capReason}</small>}
            {exchangeOpen && <div className="diplomacy-subpanel" aria-label={`${faction.name}军资与战俘交换`}>
              <div className="diplomacy-exchange-row">
                <button type="button" className="button button-small button-ghost"
                  disabled={playerState.gold < DIPLOMACY_EXCHANGE_COSTS.giftGold}
                  onClick={() => dispatch({ type: 'DIPLOMACY_EXCHANGE', target: faction.id, action: 'gift-gold' })}
                >赠金 {DIPLOMACY_EXCHANGE_COSTS.giftGold}（免军令）</button>
                <button type="button" className="button button-small button-ghost"
                  disabled={playerState.food < DIPLOMACY_EXCHANGE_COSTS.giftFood}
                  onClick={() => dispatch({ type: 'DIPLOMACY_EXCHANGE', target: faction.id, action: 'gift-food' })}
                >赠粮 {DIPLOMACY_EXCHANGE_COSTS.giftFood}（免军令）</button>
                <button type="button" className="button button-small button-ghost"
                  disabled={!canRequestFood}
                  title="盟约或态度 ≥ 45 且对方城 ≥ 2、余粮 ≥ 1200 时可求援 900 粮"
                  onClick={() => dispatch({ type: 'DIPLOMACY_EXCHANGE', target: faction.id, action: 'request-food' })}
                >盟邦求援 900粮</button>
              </div>
              {ourCapturedByThem.length > 0 ? <div className="diplomacy-ransom-row">
                <select aria-label="被俘我方将领" value={selectedPrisonerId} onChange={(event) => setPrisonerId(event.target.value)}>
                  {ourCapturedByThem.map((g) => <option key={g.id} value={g.id}>赎换：{getGeneral(g.id)?.name ?? g.id}</option>)}
                </select>
                {theirCapturedByUs.length > 0 && <select aria-label="可用于交换的敌将" value={selectedSwapId} onChange={(event) => setSwapPrisonerId(event.target.value)}>
                  <option value="">出资赎回（{DIPLOMACY_EXCHANGE_COSTS.ransomGold} 金）</option>
                  {theirCapturedByUs.map((g) => <option key={g.id} value={g.id}>以俘换俘：{getGeneral(g.id)?.name ?? g.id}</option>)}
                </select>}
                <button
                  type="button"
                  className="button button-small button-gold"
                  disabled={!selectedPrisonerId || (!selectedSwapId && playerState.gold < DIPLOMACY_EXCHANGE_COSTS.ransomGold)}
                  onClick={() => dispatch({
                    type: 'DIPLOMACY_EXCHANGE',
                    target: faction.id,
                    action: 'ransom-prisoner',
                    prisonerId: selectedPrisonerId,
                    ...(selectedSwapId ? { swapPrisonerId: selectedSwapId } : {}),
                  })}
                >{selectedSwapId ? '阵前换俘' : `赎回 · ${DIPLOMACY_EXCHANGE_COSTS.ransomGold}金`}</button>
              </div> : <small className="diplomacy-subnote">我方暂无将领被{faction.name}扣押。</small>}
            </div>}
            {debateOpen && <div className="diplomacy-subpanel" aria-label={`${faction.name}遣使舌战`}>
              <div className="debate-setup-row">
                <select aria-label="舌战使节" value={activeEnvoyId} onChange={(event) => setEnvoyId(event.target.value)}>
                  {commanders.map((g) => {
                    const stats = getEffectiveGeneralStats(state, g);
                    return <option key={g.id} value={g.id}>{g.name} · 智 {stats.strategy} / 魅 {stats.charisma}</option>;
                  })}
                </select>
                <select aria-label="舌战目标" value={debateGoal} onChange={(event) => setDebateGoal(event.target.value as 'ceasefire' | 'alliance')}>
                  <option value="ceasefire">缔结停战</option>
                  <option value="alliance">缔结同盟</option>
                </select>
              </div>
              <div className="debate-cards-row">
                {([0, 1, 2] as const).map((round) => (
                  <label key={round} className="debate-card-field">
                    <span>第 {round + 1} 合</span>
                    <select
                      aria-label={`第 ${round + 1} 合话术`}
                      value={debateCards[round]}
                      onChange={(event) => {
                        const next = [...debateCards] as [DebateCard, DebateCard, DebateCard];
                        next[round] = event.target.value as DebateCard;
                        setDebateCards(next);
                      }}
                    >
                      {(Object.entries(DEBATE_CARDS) as [DebateCard, (typeof DEBATE_CARDS)[DebateCard]][]).map(([id, card]) => (
                        <option key={id} value={id}>{card.name}</option>
                      ))}
                    </select>
                  </label>
                ))}
                <button
                  type="button"
                  className="button button-small button-gold"
                  disabled={Boolean(debateDisabledReason)}
                  title={debateDisabledReason ?? '三局两胜，道理克情义、情义克利害、利害克道理'}
                  onClick={() => dispatch({
                    type: 'DIPLOMACY_DEBATE',
                    target: faction.id,
                    envoyId: activeEnvoyId,
                    goal: debateGoal,
                    cards: debateCards,
                  })}
                >舌战 · {DIPLOMACY_EXCHANGE_COSTS.debateGold}金</button>
              </div>
              {debateDisabledReason && <small className="diplomacy-subnote">{debateDisabledReason}</small>}
            </div>}
          </div>
          <div className="diplomacy-actions">
            <button
              disabled={Boolean(improveDisabledReason)}
              title={improveDisabledReason}
              aria-label={improveDisabledReason && improveDisabledReason !== capReason ? `改善关系，${improveDisabledReason}` : undefined}
              aria-describedby={capReason ? capReasonId : undefined}
              onClick={() => dispatch({ type: 'DIPLOMACY', target: faction.id, offer: 'improve' })}
            >改善关系</button>
            <button disabled={Boolean(allianceDisabledReason)} title={allianceDisabledReason} aria-label={allianceDisabledReason ? `提议结盟，${allianceDisabledReason}` : undefined} onClick={() => dispatch({ type: 'DIPLOMACY', target: faction.id, offer: 'alliance' })}>提议结盟</button>
            <button disabled={Boolean(ceasefireDisabledReason)} title={ceasefireDisabledReason} aria-label={ceasefireDisabledReason ? `请求停战，${ceasefireDisabledReason}` : undefined} onClick={() => dispatch({ type: 'DIPLOMACY', target: faction.id, offer: 'ceasefire' })}>请求停战</button>
            <button
              type="button"
              className={exchangeOpen ? 'diplomacy-toggle-active' : ''}
              aria-expanded={exchangeOpen}
              onClick={() => setActivePanel(exchangeOpen ? null : { factionId: faction.id, kind: 'exchange' })}
            >军资换俘</button>
            <button
              type="button"
              className={debateOpen ? 'diplomacy-toggle-active' : ''}
              aria-expanded={debateOpen}
              onClick={() => setActivePanel(debateOpen ? null : { factionId: faction.id, kind: 'debate' })}
            >遣使舌战</button>
            <button
              type="button"
              disabled={Boolean(actionPointShortage || treaties.length > 0 || playerState.gold < COALITION_CRUSADE_COST
                || (playerState.renown < 200 && (!playerState.imperialRank || playerState.imperialRank === 'prefect')))}
              title={`花费 ${COALITION_CRUSADE_COST} 金与 1 军令（需声望 ≥ 200 或州牧以上），传檄诸侯合纵讨伐并挫伤敌城士气`}
              onClick={() => dispatch({ type: 'DIPLOMACY_COALITION', target: faction.id })}
            >讨伐檄文</button>
            {treaties.length > 0 && <button className="diplomacy-break" disabled={Boolean(breakTreatyDisabledReason)} title={breakTreatyDisabledReason} aria-label={breakTreatyDisabledReason ? `毁约，${breakTreatyDisabledReason}` : undefined} onClick={() => dispatch({ type: 'DIPLOMACY', target: faction.id, offer: 'break' })}>毁约</button>}
          </div>
        </article>;
      })}
    </div>
  </Frame>;
}

export function TechnologyModal({ state, close, dispatch }: BaseModalProps) {
  const reasonIdPrefix = useId();
  const [tab, setTab] = useState<'tech' | 'traits' | 'treasures'>('tech');
  const faction = state.factions[state.playerFaction];
  const unlockedTraits = faction.unlockedTraits ?? [];
  const treasury = faction.treasury ?? [];
  const ownedCities = useMemo(() => getOwnedCities(state), [state]);
  const commanders = useMemo(() => getAvailableCommanders(state), [state]);
  const [searchCityId, setSearchCityId] = useState(() => ownedCities.find((city) => city.id === state.selectedCityId)?.id ?? ownedCities[0]?.id ?? '');
  const [searcherId, setSearcherId] = useState(() => commanders[0]?.id ?? '');
  const activeSearchCity = ownedCities.find((city) => city.id === searchCityId) ?? ownedCities[0];
  const activeSearcher = commanders.find((officer) => officer.id === searcherId) ?? commanders[0];
  const searchChance = activeSearchCity && activeSearcher
    ? Math.max(35, Math.min(95, Math.round(45 + getEffectiveGeneralStats(state, activeSearcher).charisma * 0.4 + activeSearchCity.prosperity * 0.15)))
    : 0;
  const maxTech = Math.max(faction.technology.logistics, faction.technology.warfare, faction.technology.administration);
  const tracks: { id: 'logistics' | 'warfare' | 'administration'; title: string; icon: string; desc: string[] }[] = [
    { id: 'logistics', title: '军需调度', icon: '粮', desc: ['单季军粮消耗率 −0.3 个百分点', '消耗率再降 0.3 个百分点', '消耗率再降 0.3 个百分点'] },
    { id: 'warfare', title: '阵法演练', icon: '阵', desc: ['交战双方的战力系数 +0.055', '战力系数再增 0.055', '战力系数再增 0.055'] },
    { id: 'administration', title: '政务制度', icon: '政', desc: ['城池金钱收入 +8%', '金钱收入再增 8%', '金钱收入再增 8%'] },
  ];
  return <Frame title="研习 · 经略天下" subtitle="军国科技、秘传特技与名宝寻访国库管理；寻得名宝可在名将录赏赐武将。" close={close} wide>
    <div className="overview-tabs" role="tablist" aria-label="研习分页">
      <button type="button" role="tab" aria-selected={tab === 'tech'} className={tab === 'tech' ? 'tab-active' : ''} onClick={() => setTab('tech')}>军国科技</button>
      <button type="button" role="tab" aria-selected={tab === 'traits'} className={tab === 'traits' ? 'tab-active' : ''} onClick={() => setTab('traits')}>秘传特技研究</button>
      <button type="button" role="tab" aria-selected={tab === 'treasures'} className={tab === 'treasures' ? 'tab-active' : ''} onClick={() => setTab('treasures')}>名宝寻访与国库 ({treasury.length})</button>
    </div>
    {tab === 'tech' ? <div className="tech-list">{tracks.map((track) => {
      const level = faction.technology[track.id];
      const cost = 480 + level * 360;
      let disabledReason: string | undefined;
      if (level >= 3) disabledReason = '科技已达最高等级。';
      else if (faction.actionPoints < 1) disabledReason = '本回合军令已用完。';
      else if (faction.gold < cost) disabledReason = `金钱不足，需 ${cost} 金。`;
      const disabledReasonId = `${reasonIdPrefix}-technology-${track.id}`;
      return <article className="tech-card" key={track.id}>
        <div className="tech-medallion">{track.icon}</div>
        <div className="tech-copy">
          <div><b>{track.title}</b><span>Lv.{level}/3</span></div>
          <p>{track.desc[level] ?? '已完成全部研习'}</p>
          <div className="tech-track">{[0,1,2].map((step) => <i className={step < level ? 'filled' : ''} key={step}/>)}</div>
          {disabledReason && <small className="tech-block-reason" id={disabledReasonId}>{disabledReason}</small>}
        </div>
        <button
          className="button button-small button-gold"
          disabled={Boolean(disabledReason)}
          aria-describedby={disabledReason ? disabledReasonId : undefined}
          title={disabledReason}
          onClick={() => dispatch({ type: 'RESEARCH_TECH', branch: track.id })}
        >{level >= 3 ? '已完成' : `研习 · ${cost}金`}</button>
      </article>;
    })}</div> : tab === 'traits' ? <div className="puk-trait-list">
      {PUK_SECRET_TRAITS.map((item) => {
        const unlocked = unlockedTraits.includes(item.id);
        let disabledReason: string | undefined;
        if (unlocked) disabledReason = '已解锁，可在武将名录授印。';
        else if (faction.renown < item.renownRequired && maxTech < 2) disabledReason = `需声望 ≥ ${item.renownRequired} 或任一科技达 2 级。`;
        else if (faction.actionPoints < 1) disabledReason = '本回合军令已用完。';
        else if (faction.gold < item.goldCost) disabledReason = `金钱不足，需 ${item.goldCost} 金。`;
        return <article className={`puk-trait-card ${unlocked ? 'trait-unlocked' : ''}`} key={item.id}>
          <div className="tech-medallion">{item.category.slice(0, 1)}</div>
          <div className="tech-copy">
            <div><b>{item.id}</b><span>{item.category}</span></div>
            <p>{GENERAL_TRAIT_DESCRIPTIONS[item.id] ?? item.summary}</p>
            {disabledReason && <small className="tech-block-reason">{disabledReason}</small>}
          </div>
          <button
            type="button"
            className="button button-small button-gold"
            disabled={Boolean(disabledReason)}
            title={disabledReason}
            onClick={() => dispatch({ type: 'RESEARCH_PUK_TRAIT', trait: item.id })}
          >{unlocked ? '已掌握' : `研习 · ${item.goldCost}金`}</button>
        </article>;
      })}
    </div> : <div className="treasure-panel">
      <div className="treasure-search-bar">
        <label className="form-field"><span>寻访城池</span><select aria-label="寻访城池" value={activeSearchCity?.id ?? ''} onChange={(event) => setSearchCityId(event.target.value)}>
          {ownedCities.map((c) => <option key={c.id} value={c.id}>{CITY_BY_ID[c.id].name} · 繁荣 {Math.round(c.prosperity)}%</option>)}
        </select></label>
        <label className="form-field"><span>寻访武将</span><select aria-label="寻访武将" value={activeSearcher?.id ?? ''} onChange={(event) => setSearcherId(event.target.value)}>
          {commanders.map((g) => <option key={g.id} value={g.id}>{g.name} · 魅 {getEffectiveGeneralStats(state, g).charisma}</option>)}
        </select></label>
        <button
          type="button"
          className="button button-small button-gold treasure-search-btn"
          disabled={!activeSearchCity || !activeSearcher || faction.actionPoints < 1 || faction.gold < SEARCH_TREASURE_COST}
          onClick={() => activeSearchCity && activeSearcher && dispatch({ type: 'SEARCH_TREASURE', cityId: activeSearchCity.id, searcherId: activeSearcher.id })}
        >派遣寻访 · {SEARCH_TREASURE_COST}金（约 {searchChance}%）</button>
      </div>
      <div className="treasure-vault-list">
        {treasury.length ? treasury.map((tid) => {
          const item = TREASURE_BY_ID[tid];
          if (!item) return null;
          return <article className="puk-trait-card trait-unlocked" key={tid}>
            <div className="tech-medallion">{item.glyph}</div>
            <div className="tech-copy">
              <div><b>{item.name}</b><span>{item.category}</span></div>
              <p>{item.summary}</p>
            </div>
            <small className="treasure-in-vault">库存待赏赐</small>
          </article>;
        }) : <p className="modal-note">国库暂无未分配名宝，可派高魅力将领前往名城寻访。</p>}
      </div>
    </div>}
  </Frame>;
}

export function StratagemModal({ state, close, dispatch, initialTargetId }: BaseModalProps & { initialTargetId?: string }) {
  const source = state.cities[state.selectedCityId];
  const { targets, hasProtectedNeighbors } = useMemo(
    () => getAdjacentAttackTargets(state, state.selectedCityId),
    [state],
  );
  const [targetId, setTargetId] = useState(() => targets.find((city) => city.id === initialTargetId)?.id ?? targets[0]?.id ?? '');
  const [kind, setKind] = useState<StratagemKind>('rumor');
  const roster = useMemo(
    () => [...getAvailableCommanders(state)].sort((a, b) => b.stats.strategy - a.stats.strategy),
    [state],
  );
  const [commanderId, setCommanderId] = useState(roster[0]?.id ?? '');
  const target = targets.find((city) => city.id === targetId);
  const faction = state.factions[state.playerFaction];
  const cost = STRATAGEM_COSTS[kind].gold;
  const activeCommanderId = roster.some((general) => general.id === commanderId) ? commanderId : roster[0]?.id ?? '';
  const successRate = target && activeCommanderId
    ? estimateStratagemSuccess(state, source.id, target.id, kind, activeCommanderId)
    : 0;

  let unavailableReason: string | undefined;
  if (!target) unavailableReason = '请选择计略目标。';
  else if (source?.owner !== state.playerFaction) unavailableReason = '出谋城池已不归我方。';
  else if (!activeCommanderId) unavailableReason = '当前没有可用武将执行计略。';
  else if (state.phase !== 'planning') unavailableReason = '当前阶段不可施计。';
  else if (faction.actionPoints < 1) unavailableReason = '本回合军令已用完。';
  else if (faction.gold < cost) unavailableReason = `金钱不足，${STRATAGEM_COSTS[kind].name}需 ${cost} 金。`;

  return <Frame title="计略 · 谋攻制敌" subtitle={`自 ${CITY_BY_ID[source?.id ?? '']?.name ?? '己方城池'} 派出谋士扰乱敌城，消耗 1 点军令。`} close={close}>
    {targets.length ? <>
      <div className="target-list">
        {targets.map((city) => {
          const definition = CITY_BY_ID[city.id];
          const owner = city.owner ? getFaction(city.owner)?.name : '中立守军';
          return <button
            key={city.id}
            className={`target-option ${targetId === city.id ? 'chosen' : ''}`}
            aria-pressed={targetId === city.id}
            onClick={() => setTargetId(city.id)}
          >
            <span><b>{definition.name}</b><small>{owner} · 民心 {Math.round(city.order)} · 城防 {city.fort}</small></span>
            <strong>{city.troops.toLocaleString()}<small> 守军</small></strong>
          </button>;
        })}
      </div>
      <label className="form-field">
        <span>执行武将</span>
        <select value={activeCommanderId} disabled={!roster.length} onChange={(event) => setCommanderId(event.target.value)} aria-label="执行计略武将">
          {!roster.length && <option value="">暂无可用武将</option>}
          {roster.map((general) => (
            <option key={general.id} value={general.id}>
              {general.name} · 智 {general.stats.strategy} / 政 {general.stats.governance}
            </option>
          ))}
        </select>
      </label>
      <div className="stratagem-list" role="radiogroup" aria-label="选择计略">
        {(Object.entries(STRATAGEM_COSTS) as [StratagemKind, (typeof STRATAGEM_COSTS)[StratagemKind]][]).map(([stratagemId, info]) => {
          const rate = target && activeCommanderId
            ? estimateStratagemSuccess(state, source.id, target.id, stratagemId, activeCommanderId)
            : 0;
          return <button
            key={stratagemId}
            type="button"
            className={`stratagem-card ${kind === stratagemId ? 'chosen' : ''}`}
            aria-pressed={kind === stratagemId}
            onClick={() => setKind(stratagemId)}
          >
            <div><b>{info.name}</b><span>{info.gold} 金</span></div>
            <p>{info.description}</p>
            <small>预计成功率 {rate}%</small>
          </button>;
        })}
      </div>
      <div className="modal-note">
        当前选中「{STRATAGEM_COSTS[kind].name}」，预计成功率 <b>{successRate}%</b>。{(state.season === 2 || state.season === 3) && kind === 'fire' ? '秋冬风干物燥，火计成功率提升。' : ''}
      </div>
      {unavailableReason && <p className="modal-note" id="stratagem-unavailable-note">{unavailableReason}</p>}
      <div className="modal-actions">
        <button className="button button-ghost" onClick={close}>取消</button>
        <button
          className="button button-gold"
          disabled={Boolean(unavailableReason)}
          aria-describedby={unavailableReason ? 'stratagem-unavailable-note' : undefined}
          onClick={() => {
            if (!target || !activeCommanderId) return;
            if (dispatch({ type: 'STRATAGEM', fromId: source.id, targetId: target.id, kind, commanderId: activeCommanderId })) close();
          }}
        >施展计略 · {cost}金</button>
      </div>
    </> : <div className="empty-state">
      <span>计</span>
      <b>没有可施计的相邻城池</b>
      {hasProtectedNeighbors && <p>相邻势力受盟约或停战保护。</p>}
      <button className="button button-ghost" onClick={close}>返回地图</button>
    </div>}
  </Frame>;
}

export function GeneralRosterModal({ state, close, dispatch }: Pick<BaseModalProps, 'state' | 'close'> & { dispatch?: Dispatch }) {
  const [query, setQuery] = useState('');
  const [statSelection, setStatSelection] = useState<Partial<Record<string, GeneralStatKey>>>({});
  const [traitSelection, setTraitSelection] = useState<Partial<Record<string, string>>>({});
  const [treasureSelection, setTreasureSelection] = useState<Partial<Record<string, string>>>({});
  const [swornSelection, setSwornSelection] = useState<Partial<Record<string, string>>>({});
  const faction = state.factions[state.playerFaction];
  const rosterIds = faction.roster;
  const unlockedTraits = faction.unlockedTraits ?? [];
  const treasury = faction.treasury ?? [];
  const roster = useMemo(
    () => rosterIds.map((id) => getGeneral(id)).filter((item) => item && item.name.includes(query)).sort((a, b) => b!.stats.warfare - a!.stats.warfare),
    [rosterIds, query],
  );
  const prisoners = useMemo(
    () => getCapturedPrisoners(state),
    [state.generals, state.playerFaction],
  );
  const visiblePrisoners = useMemo(
    () => prisoners.filter((general) => general.name.includes(query)),
    [prisoners, query],
  );
  const noMatches = roster.length === 0 && visiblePrisoners.length === 0;
  const isPlanning = state.phase === 'planning';
  return <Frame title="武将 · 名将录" subtitle={`${FACTIONS.find((item) => item.id === state.playerFaction)?.name}麾下 ${rosterIds.length} 位将领 · 支持褒奖、能力历练与秘传特技授印。`} close={close} wide>
    <label className="search-field"><span aria-hidden="true">⌕</span><input aria-label="搜索武将姓名" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索武将姓名" /></label>
    {noMatches && <p className="roster-empty-state" role="status">{query ? '没有找到符合条件的武将。' : '当前没有可查看的武将。'}</p>}
    {visiblePrisoners.length > 0 && <><h3 className="roster-group-heading">战俘</h3><div className="general-roster-list">{visiblePrisoners.map((general) => {
      const person = state.generals[general.id];
      const duplicateName = rosterIds.some((id) => getGeneral(id)?.name === general.name);
      const persuadeChance = estimatePersuadeSuccess(state, general.id);
      const persuadeDisabled = !dispatch || !isPlanning || faction.actionPoints < 1 || faction.gold < PERSUADE_PRISONER_COST || duplicateName;
      const releaseDisabled = !dispatch || !isPlanning || faction.actionPoints < 1;
      return <article className="roster-row prisoner-row" key={general.id}>
        <div className={`general-seal archetype-${general.archetype}`}><span>{general.name.slice(-1)}</span></div>
        <div className="general-copy">
          <div className="general-name"><b>{general.name}</b><span>俘虏 · 忠 {person?.loyalty ?? 0}</span></div>
          <GeneralTraits traits={general.traits} skill={general.skill}/>
        </div>
        {dispatch ? <div className="prisoner-actions">
          <button
            type="button"
            className="button button-small button-gold"
            disabled={persuadeDisabled}
            title={duplicateName ? '同名武将已在我方名册中' : `花费 ${PERSUADE_PRISONER_COST} 金与 1 点军令，预计成功率 ${persuadeChance}%`}
            onClick={() => dispatch({ type: 'PERSUADE_PRISONER', generalId: general.id })}
          >劝降 · {persuadeChance}%</button>
          <button
            type="button"
            className="button button-small button-ghost"
            disabled={releaseDisabled}
            onClick={() => dispatch({ type: 'RELEASE_PRISONER', generalId: general.id })}
          >释放</button>
        </div> : <span className="roster-status">在己方城池招贤面板处置</span>}
      </article>;
    })}</div></>}
    {roster.length > 0 && <div className="general-roster-list">{roster.map((general) => {
      const person = state.generals[general!.id];
      const injury = person?.injury ?? 0;
      const loyalty = person?.loyalty ?? 0;
      const effectiveStats = getEffectiveGeneralStats(state, general!);
      const effectiveTraits = getEffectiveGeneralTraits(state, general!);
      const needsReward = Boolean(person?.alive && !person.capturedBy && (loyalty < 100 || injury > 0));
      const rewardDisabled = !dispatch || !isPlanning || !needsReward || faction.gold < REWARD_GENERAL_COST;
      const selectedStat = statSelection[general!.id] ?? 'warfare';
      const trainDisabled = !dispatch || !isPlanning || faction.actionPoints < 1 || faction.gold < TRAIN_GENERAL_COST || effectiveStats[selectedStat] >= 100;
      const grantableTraits = unlockedTraits.filter((trait) => !general!.traits.includes(trait) && person?.customTrait !== trait);
      const selectedTrait = traitSelection[general!.id] && grantableTraits.includes(traitSelection[general!.id]!)
        ? traitSelection[general!.id]!
        : grantableTraits[0] ?? '';
      const grantDisabled = !dispatch || !isPlanning || !selectedTrait || faction.gold < GRANT_TRAIT_COST;
      const equippedTreasure = person?.treasureId ? TREASURE_BY_ID[person.treasureId] : undefined;
      const selectedTreasure = treasureSelection[general!.id] && treasury.includes(treasureSelection[general!.id]!)
        ? treasureSelection[general!.id]!
        : treasury[0] ?? '';
      const swornPartnerName = person?.swornId ? getGeneral(person.swornId)?.name : undefined;
      const swornCandidates = !person?.swornId
        ? rosterIds.filter((id) => {
          if (id === general!.id) return false;
          const candidate = state.generals[id];
          return Boolean(candidate?.alive && !candidate.capturedBy && !candidate.swornId);
        })
        : [];
      const selectedPartner = swornSelection[general!.id] && swornCandidates.includes(swornSelection[general!.id]!)
        ? swornSelection[general!.id]!
        : swornCandidates[0] ?? '';
      const swornDisabled = !dispatch || !isPlanning || !selectedPartner || faction.actionPoints < 1 || faction.gold < SWORN_OATH_COST;
      return <article className="roster-row" key={general!.id}>
        <div className={`general-seal archetype-${general!.archetype}`}><span>{general!.name.slice(-1)}</span></div>
        <div className="general-copy">
          <div className="general-name">
            <b>{general!.name}</b>
            <span>{person?.customTrait ? `秘传·${person.customTrait}` : general!.archetype}</span>
            {equippedTreasure && <em className="officer-treasure-pill" title={equippedTreasure.summary}>宝·{equippedTreasure.name}</em>}
            {swornPartnerName && <em className="officer-sworn-pill">义·{swornPartnerName}</em>}
          </div>
          <GeneralTraits traits={effectiveTraits} skill={general!.skill}/>
          {dispatch && isPlanning && person?.alive && !person.capturedBy && (
            <div className="roster-puk-actions">
              <div className="roster-puk-control">
                <select
                  aria-label={`${general!.name}历练属性`}
                  value={selectedStat}
                  onChange={(event) => setStatSelection((prev) => ({ ...prev, [general!.id]: event.target.value as GeneralStatKey }))}
                >
                  {(Object.entries(GENERAL_STAT_LABELS) as [GeneralStatKey, string][]).map(([key, label]) => (
                    <option key={key} value={key}>{label} {effectiveStats[key]}</option>
                  ))}
                </select>
                <button
                  type="button"
                  className="button button-small button-ghost roster-train-btn"
                  disabled={trainDisabled}
                  title={`花费 ${TRAIN_GENERAL_COST} 金与 1 点军令，${GENERAL_STAT_LABELS[selectedStat]} +3、忠诚 +4`}
                  onClick={() => dispatch({ type: 'TRAIN_GENERAL', generalId: general!.id, stat: selectedStat })}
                >历练 · {TRAIN_GENERAL_COST}金</button>
              </div>
              {grantableTraits.length > 0 && <div className="roster-puk-control">
                <select
                  aria-label={`${general!.name}授印特技`}
                  value={selectedTrait}
                  onChange={(event) => setTraitSelection((prev) => ({ ...prev, [general!.id]: event.target.value }))}
                >
                  {grantableTraits.map((trait) => <option key={trait} value={trait}>{trait}</option>)}
                </select>
                <button
                  type="button"
                  className="button button-small button-gold roster-grant-btn"
                  disabled={grantDisabled}
                  title={`花费 ${GRANT_TRAIT_COST} 金（免军令），授予秘传特技并升忠 5 点`}
                  onClick={() => dispatch({ type: 'GRANT_GENERAL_TRAIT', generalId: general!.id, trait: selectedTrait })}
                >授印 · {GRANT_TRAIT_COST}金</button>
              </div>}
              {treasury.length > 0 && <div className="roster-puk-control">
                <select
                  aria-label={`${general!.name}赏赐名宝`}
                  value={selectedTreasure}
                  onChange={(event) => setTreasureSelection((prev) => ({ ...prev, [general!.id]: event.target.value }))}
                >
                  {treasury.map((tid) => <option key={tid} value={tid}>{TREASURE_BY_ID[tid]?.name ?? tid}</option>)}
                </select>
                <button
                  type="button"
                  className="button button-small button-ghost roster-bestow-btn"
                  disabled={!selectedTreasure}
                  onClick={() => dispatch({ type: 'BESTOW_TREASURE', generalId: general!.id, treasureId: selectedTreasure })}
                >赐宝</button>
              </div>}
              {equippedTreasure && (
                <button
                  type="button"
                  className="button button-small button-ghost roster-unequip-btn"
                  onClick={() => dispatch({ type: 'BESTOW_TREASURE', generalId: general!.id, treasureId: null })}
                >收回{equippedTreasure.name}</button>
              )}
              {swornCandidates.length > 0 && <div className="roster-puk-control">
                <select
                  aria-label={`${general!.name}结义对象`}
                  value={selectedPartner}
                  onChange={(event) => setSwornSelection((prev) => ({ ...prev, [general!.id]: event.target.value }))}
                >
                  {swornCandidates.map((id) => <option key={id} value={id}>{getGeneral(id)?.name ?? id}</option>)}
                </select>
                <button
                  type="button"
                  className="button button-small button-ghost roster-sworn-btn"
                  disabled={swornDisabled}
                  title={`花费 ${SWORN_OATH_COST} 金与 1 点军令，结为异姓兄弟（战力/内政 +8%，防流言）`}
                  onClick={() => dispatch({ type: 'SWORN_BROTHERHOOD', generalId: general!.id, partnerId: selectedPartner })}
                >结义 · {SWORN_OATH_COST}金</button>
              </div>}
            </div>
          )}
        </div>
        <div className="roster-stats">
          <b>武 {effectiveStats.warfare}</b><span>智 {effectiveStats.strategy}</span>
          <span>政 {effectiveStats.governance}</span><span>忠 {loyalty}</span>
        </div>
        <small
          className="roster-status"
          title={injury > 0 ? '伤势每点降低 0.3% 战力，每季恢复 8 点' : undefined}
          aria-label={injury > 0 ? `${general!.name}，伤势 ${injury}%，战力降低约 ${Math.round(injury * 0.3)}%，每季恢复 8 点` : undefined}
        >
          {person?.capturedBy ? '被俘' : injury > 0 ? `伤 ${injury}% · 战力 −${Math.round(injury * 0.3)}%` : person?.governorCityId ? `太守 · ${CITY_BY_ID[person.governorCityId]?.name}` : '待命'}
        </small>
        {dispatch && needsReward && (
          <button
            type="button"
            className="button button-small button-ghost roster-reward-btn"
            disabled={rewardDisabled}
            title={`花费 ${REWARD_GENERAL_COST} 金，忠诚 +12、伤势 -12（不耗军令）`}
            onClick={() => dispatch({ type: 'REWARD_GENERAL', generalId: general!.id })}
          >褒奖 · {REWARD_GENERAL_COST}金</button>
        )}
      </article>;
    })}</div>}
  </Frame>;
}

