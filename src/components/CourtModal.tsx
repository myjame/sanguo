import { CITY_BY_ID } from '../data/content';
import {
  getChiefStrategist, getEffectiveGeneralStats, getFactionEconomy, getGeneral, getNextImperialRank, getOwnedCities,
} from '../engine/engine';
import {
  DECREE_COOLDOWN_TURNS, DECREE_DEFS, DECREE_GOLD_COST, IMPERIAL_RANKS, PATROL_COST, SEASONS,
  type DecreeKind, type GameCommand, type GameState,
} from '../engine/types';
import { Frame } from './ModalFrame';

export function CourtModal({
  state,
  dispatch,
  onSelectCity,
  onOpenTrade,
  onOpenAttack,
  close,
}: {
  state: GameState;
  dispatch: (command: GameCommand) => boolean;
  onSelectCity: (cityId: string) => boolean;
  onOpenTrade: () => void;
  onOpenAttack: () => void;
  close: () => void;
}) {
  const faction = state.factions[state.playerFaction];
  const strategist = getChiefStrategist(state);
  const economy = getFactionEconomy(state);
  const owned = getOwnedCities(state);
  const nextRank = getNextImperialRank(state, state.playerFaction, owned.length);

  const counsel: Array<{ id: string; tag: string; title: string; detail: string; actionLabel?: string; onAct?: () => void }> = [];

  if (economy.wouldStarve) {
    counsel.push({
      id: 'starve',
      tag: '急务',
      title: '军粮告急，季末恐致逃散',
      detail: `当前余粮 ${faction.food.toLocaleString()}，预计本季净收支 ${economy.netFood >= 0 ? `+${economy.netFood}` : economy.netFood}。建议立即赴市集购粮或颁布「屯田垦荒诏」。`,
      actionLabel: '前往市集购粮',
      onAct: () => { close(); onOpenTrade(); },
    });
  }

  if (nextRank && state.phase === 'planning') {
    counsel.push({
      id: 'rank',
      tag: '朝贺',
      title: `可晋封「${IMPERIAL_RANKS[nextRank].name}」（零军令）`,
      detail: `版图与声望已达爵位门槛，晋封后可立即提升岁俸（+${IMPERIAL_RANKS[nextRank].goldBonus} 金）${IMPERIAL_RANKS[nextRank].maxActions > 2 ? '并令每季军令升至 3 点' : ''}。`,
      actionLabel: `晋封${IMPERIAL_RANKS[nextRank].name}`,
      onAct: () => { dispatch({ type: 'PROMOTE_RANK' }); },
    });
  }

  const lowOrderCity = [...owned].sort((a, b) => a.order - b.order).find((city) => city.order < 65);
  if (lowOrderCity && state.phase === 'planning' && faction.actionPoints >= 1 && faction.gold >= PATROL_COST.gold) {
    const cityName = CITY_BY_ID[lowOrderCity.id]?.name ?? lowOrderCity.id;
    counsel.push({
      id: 'patrol',
      tag: '安民',
      title: `${cityName}民心跌至 ${Math.round(lowOrderCity.order)}，宜行巡抚`,
      detail: '民心低于 60 将削减本城钱粮产出，巡查安民可兼升民心与守军士气。',
      actionLabel: `巡查${cityName}`,
      onAct: () => { dispatch({ type: 'PATROL_CITY', cityId: lowOrderCity.id }); },
    });
  }

  const ungovernedCity = owned.find((city) => !city.governorId);
  const idleOfficer = ungovernedCity
    ? faction.roster.find((id) => {
      const officer = state.generals[id];
      return officer?.alive && !officer.capturedBy && !officer.governorCityId;
    })
    : undefined;
  if (ungovernedCity && idleOfficer && state.phase === 'planning' && faction.actionPoints >= 1) {
    const cityName = CITY_BY_ID[ungovernedCity.id]?.name ?? ungovernedCity.id;
    const bestGovId = [...faction.roster]
      .filter((id) => {
        const officer = state.generals[id];
        return officer?.alive && !officer.capturedBy && !officer.governorCityId;
      })
      .sort((a, b) => {
        const defA = getGeneral(a);
        const defB = getGeneral(b);
        const govA = defA ? getEffectiveGeneralStats(state, defA).governance : 0;
        const govB = defB ? getEffectiveGeneralStats(state, defB).governance : 0;
        return govB - govA;
      })[0] ?? idleOfficer;
    counsel.push({
      id: 'governor',
      tag: '任官',
      title: `${cityName}太守虚悬`,
      detail: '委任太守坐镇可稳定提升城池金粮产率与治安恢复。',
      actionLabel: `赴${cityName}任官`,
      onAct: () => { dispatch({ type: 'APPOINT_GOVERNOR', cityId: ungovernedCity.id, generalId: bestGovId }); },
    });
  }

  const weakFront = owned
    .filter((city) => city.troops >= 1600)
    .flatMap((source) => (CITY_BY_ID[source.id]?.neighbors ?? []).map((nid) => ({ source, target: state.cities[nid] })))
    .find(({ source, target }) => target && target.owner !== state.playerFaction && target.troops < source.troops * 0.55);
  if (weakFront && state.phase === 'planning' && faction.actionPoints >= 1) {
    const fromName = CITY_BY_ID[weakFront.source.id]?.name ?? weakFront.source.id;
    const toName = CITY_BY_ID[weakFront.target.id]?.name ?? weakFront.target.id;
    counsel.push({
      id: 'attack-chance',
      tag: '战机',
      title: `${fromName}兵盛而${toName}空虚`,
      detail: `${fromName}屯兵 ${weakFront.source.troops.toLocaleString()}，${toName}守军仅 ${weakFront.target.troops.toLocaleString()}，正宜兴兵攻取！`,
      actionLabel: `自${fromName}出征`,
      onAct: () => { onSelectCity(weakFront.source.id); close(); onOpenAttack(); },
    });
  }

  if (counsel.length === 0) {
    counsel.push({
      id: 'steady',
      tag: '方略',
      title: '四境清晏，宜整备内政或启自动推演',
      detail: `时值${state.year}年${SEASONS[state.season]}，城池秩序稳固、粮道充足，可从容研习科技、寻访名宝或蓄力待战。`,
    });
  }

  const turnsSinceDecree = state.lastDecreeTurn !== undefined ? state.turn - state.lastDecreeTurn : DECREE_COOLDOWN_TURNS;
  const cooldownRemaining = Math.max(0, DECREE_COOLDOWN_TURNS - turnsSinceDecree);

  return <Frame title="朝堂议政 · 军师奏议" subtitle="首席军师实局筹策，并可免军令颁布国家大诏（每 4 季可颁布一次）。" close={close} wide>
    <section className="court-strategist-banner" aria-label="首席军师">
      <div className="strategist-seal" aria-hidden="true">{strategist ? strategist.def.name.slice(0, 1) : '谋'}</div>
      <div>
        <b>{strategist ? `首席军师 · ${strategist.def.name}（智力 ${strategist.strategy}）` : '军机幕府 · 偏将代议'}</b>
        <p>「主公，目下统御 {owned.length} 城、岁金收入 {economy.goldIncome}、军令余 {faction.actionPoints} 点；臣已为幕府梳理当季要务如左。」</p>
      </div>
    </section>

    <section className="court-section" aria-label="当季军机三策">
      <h3>当季军机奏议</h3>
      <div className="court-counsel-list">
        {counsel.slice(0, 4).map((item) => (
          <article key={item.id} className="court-counsel-card">
            <div>
              <span className="court-tag">{item.tag}</span>
              <b>{item.title}</b>
              <p>{item.detail}</p>
            </div>
            {item.actionLabel && item.onAct && (
              <button type="button" className="button button-small button-gold" onClick={item.onAct}>{item.actionLabel}</button>
            )}
          </article>
        ))}
      </div>
    </section>

    <section className="court-section" aria-label="朝堂国策诏令">
      <div className="court-section-head">
        <h3>朝堂国策诏令</h3>
        <small>{cooldownRemaining > 0 ? `政令冷却中，还需 ${cooldownRemaining} 季` : `就绪可颁 · 每次消耗 ${DECREE_GOLD_COST} 金（免军令）`}</small>
      </div>
      <div className="court-decree-grid">
        {(Object.entries(DECREE_DEFS) as [DecreeKind, (typeof DECREE_DEFS)[DecreeKind]][]).map(([kind, def]) => {
          const disabled = state.phase !== 'planning' || cooldownRemaining > 0 || faction.gold < DECREE_GOLD_COST;
          return <article key={kind} className="court-decree-card">
            <div className="decree-head">
              <span className="decree-seal" aria-hidden="true">{def.seal}</span>
              <div>
                <b>{def.name}</b>
                <small>{DECREE_GOLD_COST} 金 · 0 军令</small>
              </div>
            </div>
            <p>{def.summary}</p>
            <button
              type="button"
              className="button button-small button-gold"
              disabled={disabled}
              onClick={() => dispatch({ type: 'ISSUE_DECREE', decree: kind })}
            >颁布此诏</button>
          </article>;
        })}
      </div>
    </section>
  </Frame>;
}
