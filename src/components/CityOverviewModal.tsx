import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { FACTIONS } from '../data/content';
import { filterCityOverview, getCityOverview, type CityOverviewFilter, type CityOverviewSort } from '../engine/city-overview';
import { getSeasonalGrainPrice, getTradeQuote, relationLabel } from '../engine/engine';
import { SEASONS, TRADE_AMOUNT_LIMIT, type GameCommand, type GameState } from '../engine/types';
import { Frame } from './ModalFrame';

export type CityOverviewTab = 'cities' | 'almanac' | 'trade';
const TRADE_AMOUNTS = [500, 1000, 2500, 5000] as const;

export function CityOverviewModal({ state, close, onSelect, dispatch, initialTab = 'cities' }: {
  state: GameState;
  close: () => void;
  onSelect: (cityId: string) => boolean;
  dispatch?: (command: GameCommand) => boolean;
  initialTab?: CityOverviewTab;
}) {
  const [tab, setTab] = useState<CityOverviewTab>(initialTab);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<CityOverviewFilter>('owned');
  const [sort, setSort] = useState<CityOverviewSort>('name');
  const [tradeAmount, setTradeAmount] = useState<number>(1000);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);
  const entries = useMemo(() => getCityOverview(state), [state]);
  const summary = useMemo(() => {
    let ownedCount = 0;
    let fronts = 0;
    let troubled = 0;
    let gold = 0;
    let food = 0;

    for (const city of entries) {
      if (!city.isOwned) continue;
      ownedCount += 1;
      if (city.isFrontier) fronts += 1;
      if (city.order < 60) troubled += 1;
      gold += city.goldIncome;
      food += city.foodIncome;
    }

    return { ownedCount, fronts, troubled, gold, food };
  }, [entries]);
  const filtered = useMemo(() => filterCityOverview(entries, { query, filter, sort }), [entries, query, filter, sort]);
  const almanac = useMemo(() => {
    if (tab !== 'almanac') return [];
    const stats = new Map(FACTIONS.map((faction) => [faction.id, { faction, cities: 0, troops: 0 }]));
    for (const city of Object.values(state.cities)) {
      if (!city.owner) continue;
      const row = stats.get(city.owner);
      if (!row) continue;
      row.cities += 1;
      row.troops += city.troops;
    }
    return [...stats.values()]
      .filter((entry) => entry.cities > 0 && state.factions[entry.faction.id]?.active)
      .sort((a, b) => b.troops - a.troops || b.cities - a.cities);
  }, [tab, state.cities, state.factions]);
  const maxFactionTroops = Math.max(1, ...almanac.map((entry) => entry.troops));
  const number = (value: number) => Math.floor(value).toLocaleString('zh-CN');
  const playerFaction = state.factions[state.playerFaction];
  const grainPrice = getSeasonalGrainPrice(state.season);
  const buyQuote = getTradeQuote(state.season, 'buy-food', tradeAmount);
  const sellQuote = getTradeQuote(state.season, 'sell-food', tradeAmount);
  const canTrade = state.phase === 'planning' && Boolean(dispatch);
  const canBuyFood = canTrade && playerFaction.gold >= buyQuote.goldCost;
  const canSellFood = canTrade && playerFaction.food >= sellQuote.foodCost;

  return <Frame title="城池 · 天下总览" subtitle="查阅城池经营、群雄实力对比与季节粮商贸易。" close={close} wide>
    <div className="overview-tabs" role="tablist" aria-label="总览分页">
      <button type="button" role="tab" aria-selected={tab === 'cities'} className={tab === 'cities' ? 'tab-active' : ''} onClick={() => setTab('cities')}>城池总览</button>
      <button type="button" role="tab" aria-selected={tab === 'almanac'} className={tab === 'almanac' ? 'tab-active' : ''} onClick={() => setTab('almanac')}>天下大势</button>
      {dispatch && <button type="button" role="tab" aria-selected={tab === 'trade'} className={tab === 'trade' ? 'tab-active' : ''} onClick={() => setTab('trade')}>粮商贸易</button>}
    </div>
    {tab === 'cities' && <>
      <dl className="cities-summary" aria-label="己方城池概况">
        <div><dt>控制城池</dt><dd>{summary.ownedCount} 座</dd></div>
        <div><dt>敌对前线</dt><dd>{summary.fronts} 座</dd></div>
        <div><dt>低民心</dt><dd>{summary.troubled} 座</dd></div>
        <div><dt>每季产出</dt><dd>{number(Math.round(summary.gold))} 金<br/>{number(Math.round(summary.food))} 粮</dd></div>
      </dl>
      <div className="cities-toolbar">
        <label className="form-field"><span>搜索城池、地区或势力</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="搜索城池、地区或势力" placeholder="例如：荆州、曹魏"/></label>
        <label className="form-field"><span>筛选范围</span><select aria-label="城池筛选范围" value={filter} onChange={(event) => setFilter(event.target.value as CityOverviewFilter)}>
          <option value="owned">己方城池</option><option value="frontier">己方敌对前线</option><option value="low-order">己方低民心</option><option value="foreign">其他势力与中立</option><option value="all">天下全部城池</option>
        </select></label>
        <label className="form-field"><span>排序方式</span><select aria-label="城池排序方式" value={sort} onChange={(event) => setSort(event.target.value as CityOverviewSort)}>
          <option value="name">舆图顺序</option><option value="troops-desc">驻军从多到少</option><option value="order-asc">民心从低到高</option><option value="gold-desc">金钱产出优先</option><option value="food-desc">粮草产出优先</option>
        </select></label>
      </div>
      <p className="cities-result-count" role="status">找到 {filtered.length} / {entries.length} 座城池</p>
      <p className="cities-explanation">前线指相邻有敌对势力的己方城池，盟约或停战边界不计入。民心低于 60 会降低产出。所列为城池产出，军队养兵与史事增益另行结算。</p>
      {filtered.length ? <div className="cities-list" role="region" aria-label="城池总览结果" tabIndex={0}>
        {filtered.map((city) => <article className={`cities-entry ${state.selectedCityId === city.id ? 'cities-entry-selected' : ''}`} key={city.id} data-city-id={city.id}>
          <header><div><h3>{city.name}<small>{city.region}</small></h3><p>{city.owner ? FACTIONS.find((faction) => faction.id === city.owner)?.name : '中立城池'}{city.isOwned ? ' · 我方' : ''}</p></div><button type="button" className="button button-ghost" aria-label={`在地图中定位${city.name}`} onClick={() => { if (onSelect(city.id)) close(); }}>定位地图</button></header>
          <div className="cities-badges">{city.isObjective && <span>剧本目标</span>}{city.isOwned && city.isFrontier && <span>前线 · {city.hostileNeighbors} 处敌邻</span>}{city.isOwned && city.order < 60 && <span className="cities-warning">民心待安抚</span>}{state.selectedCityId === city.id && <span>当前选中</span>}</div>
          <dl className="cities-stats"><div><dt>驻军</dt><dd>{number(city.troops)} 人</dd></div><div><dt>民心 / 城防</dt><dd>{number(city.order)} / {number(city.fort)} 级</dd></div><div><dt>每季金钱</dt><dd>{number(city.goldIncome)} 金</dd></div><div><dt>每季粮草</dt><dd>{number(city.foodIncome)} 粮</dd></div></dl>
        </article>)}
      </div> : <div className="cities-empty"><p>当前范围内没有匹配的城池。</p><button type="button" className="button button-ghost" onClick={() => { setQuery(''); setFilter('all'); }}>查看全部城池</button></div>}
    </>}
    {tab === 'almanac' && <section className="almanac-section" aria-label="天下群雄实力排行">
      <p className="cities-explanation">按各势力现役城池与总兵力对比格局，协助研判外交、奇袭与防线重点。</p>
      <div className="almanac-list">
        {almanac.map(({ faction, cities, troops }, index) => {
          const fState = state.factions[faction.id];
          const isPlayer = faction.id === state.playerFaction;
          const techTotal = fState.technology.logistics + fState.technology.warfare + fState.technology.administration;
          const relation = isPlayer ? null : playerFaction.relations[faction.id] ?? 0;
          return <article key={faction.id} className={`almanac-row ${isPlayer ? 'almanac-player' : ''}`} style={{ '--faction-color': faction.color } as CSSProperties}>
            <div className="almanac-rank">{index + 1}</div>
            <div className="almanac-head">
              <b>{faction.name}{isPlayer ? '（我方）' : ''}</b>
              <small>{cities} 城 · {fState.roster.length} 将 · 科技 {techTotal}/9 · 声望 {fState.renown}{relation !== null ? ` · ${relationLabel(relation)} ${relation}` : ''}</small>
              <div className="almanac-bar"><i style={{ width: `${Math.max(4, Math.round(troops / maxFactionTroops * 100))}%` }}/></div>
            </div>
            <strong className="almanac-troops">{number(troops)}<small> 兵力</small></strong>
          </article>;
        })}
      </div>
    </section>}
    {tab === 'trade' && dispatch && <section className="trade-panel" aria-label="季节粮商贸易">
      <div className="trade-header">
        <div>
          <b>{SEASONS[state.season]}季粮价指数 {grainPrice.toFixed(2)}</b>
          <small>不消耗军令 · 最多单次交易 {TRADE_AMOUNT_LIMIT.toLocaleString()} 粮草（秋收最廉、夏荒最贵）</small>
        </div>
        <span>库存 {number(playerFaction.gold)} 金 · {number(playerFaction.food)} 粮</span>
      </div>
      <div className="trade-amounts" role="group" aria-label="选择交易数量">
        {TRADE_AMOUNTS.map((value) => (
          <button key={value} type="button" className={`button button-small button-ghost ${tradeAmount === value ? 'preset-active' : ''}`} onClick={() => setTradeAmount(value)}>
            {value.toLocaleString()} 粮
          </button>
        ))}
      </div>
      <div className="trade-actions">
        <article className="trade-card">
          <b>购入粮草</b>
          <p>以 <strong>{buyQuote.goldCost.toLocaleString()} 金</strong> 买进 {tradeAmount.toLocaleString()} 粮草。</p>
          <button type="button" className="button button-gold" disabled={!canBuyFood} onClick={() => dispatch({ type: 'TRADE_SUPPLIES', action: 'buy-food', amount: tradeAmount })}>
            {canBuyFood ? '确认购粮' : state.phase !== 'planning' ? '战斗中不可交易' : '金钱不足'}
          </button>
        </article>
        <article className="trade-card">
          <b>出售粮草</b>
          <p>卖出 {tradeAmount.toLocaleString()} 粮草，换回 <strong>{sellQuote.goldGain.toLocaleString()} 金</strong>。</p>
          <button type="button" className="button button-ghost" disabled={!canSellFood} onClick={() => dispatch({ type: 'TRADE_SUPPLIES', action: 'sell-food', amount: tradeAmount })}>
            {canSellFood ? '确认售粮' : state.phase !== 'planning' ? '战斗中不可交易' : '粮草不足'}
          </button>
        </article>
      </div>
    </section>}
    <div className="modal-actions"><button type="button" className="button button-ghost" onClick={close}>返回战略图</button></div>
  </Frame>;
}
