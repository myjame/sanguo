import { memo, useEffect, useId, useMemo, useState } from 'react';
import { CITIES, CITY_BY_ID, FACTION_IDS, GENERAL_BY_ID, PUK_SECRET_TRAITS, TREASURES } from '../data/content';
import { getAvailableGenerals, getFaction, getFactionMaxActions, getOwnedCities, isCityAtDevelopmentLimit } from '../engine/engine';
import { unlockAllAchievements } from '../engine/achievements';
import { CHEAT_INCREMENT_LIMIT, CHEAT_STOCK_LIMIT, type GameCommand, type GameState } from '../engine/types';
import { Frame } from './ModalFrame';

interface CheatModalProps {
  state: GameState;
  close: () => void;
  dispatch: (command: GameCommand) => boolean;
  onAchievementsChange?: () => void;
}

function getAppliedAmount(current: number, requested: number) {
  return Math.max(0, Math.min(requested, CHEAT_STOCK_LIMIT - current));
}

const CheatCityOptions = memo(function CheatCityOptions({ cities }: {
  cities: ReturnType<typeof getOwnedCities>;
}) {
  return <>
    {cities.map((city) => <option key={city.id} value={city.id}>
      {CITY_BY_ID[city.id].name} · 驻军 {city.troops.toLocaleString()}
    </option>)}
  </>;
});

const CheatGeneralOptions = memo(function CheatGeneralOptions({ generals }: {
  generals: ReturnType<typeof getAvailableGenerals>;
}) {
  return <>
    {generals.map((general) => <option key={general.id} value={general.id}>
      {general.name} · 魅 {general.stats.charisma}
    </option>)}
  </>;
});

const CHEAT_PRESETS = [
  ['1000', '+1千'],
  ['10000', '+1万'],
  ['100000', '+10万'],
  [String(CHEAT_INCREMENT_LIMIT), '上限'],
] as const;

export function CheatModal({ state, close, dispatch, onAchievementsChange }: CheatModalProps) {
  const ownedCities = useMemo(() => getOwnedCities(state), [state]);
  const [cityId, setCityId] = useState(() => ownedCities.find((city) => city.id === state.selectedCityId)?.id ?? ownedCities[0]?.id ?? '');
  const [amountInput, setAmountInput] = useState('10000');
  const [feedback, setFeedback] = useState({ message: '', version: 0 });
  const [generalId, setGeneralId] = useState('');
  const [buffGeneralId, setBuffGeneralId] = useState('');
  const [captureCityId, setCaptureCityId] = useState('');
  const helpId = useId();
  const recruitable = useMemo(() => getAvailableGenerals(state), [state]);
  const general = recruitable.find((candidate) => candidate.id === generalId) ?? recruitable[0];
  useEffect(() => {
    const availableId = general?.id ?? '';
    if (generalId !== availableId) setGeneralId(availableId);
  }, [generalId, general?.id]);
  const unownedCities = useMemo(
    () => CITIES.filter((definition) => state.cities[definition.id]?.owner !== state.playerFaction),
    [state],
  );
  const captureTarget = unownedCities.find((definition) => definition.id === captureCityId) ?? unownedCities[0];
  const rosterGenerals = useMemo(() => state.factions[state.playerFaction].roster
    .map((id) => ({ person: state.generals[id], def: GENERAL_BY_ID[id] }))
    .filter((entry) => Boolean(entry.person?.alive && !entry.person.capturedBy && entry.def)),
  [state]);
  const buffTarget = rosterGenerals.find((entry) => entry.def.id === buffGeneralId) ?? rosterGenerals[0];
  const pukAlreadyUnlocked = (state.factions[state.playerFaction].unlockedTraits?.length ?? 0) >= PUK_SECRET_TRAITS.length
    && ownedCities.every((owned) => Boolean(owned.specialty));
  const playerTreasuries = new Set(state.factions[state.playerFaction].treasury ?? []);
  for (const id of state.factions[state.playerFaction].roster) {
    const equipped = state.generals[id]?.treasureId;
    if (equipped) playerTreasuries.add(equipped);
  }
  const treasuresAlreadyGranted = playerTreasuries.size >= TREASURES.length
    && state.factions[state.playerFaction].imperialRank === 'emperor';
  const targetCity = ownedCities.find((city) => city.id === cityId);
  const cityName = targetCity ? CITY_BY_ID[targetCity.id].name : '城池';
  const amount = Number(amountInput);
  const validAmount = Number.isSafeInteger(amount) && amount >= 1 && amount <= CHEAT_INCREMENT_LIMIT;
  const goldAdded = validAmount ? getAppliedAmount(state.factions[state.playerFaction].gold, amount) : 0;
  const foodAdded = validAmount ? getAppliedAmount(state.factions[state.playerFaction].food, amount) : 0;
  const troopsAdded = validAmount && targetCity ? getAppliedAmount(targetCity.troops, amount) : 0;
  const actionsAreFull = state.factions[state.playerFaction].actionPoints >= getFactionMaxActions(state.factions[state.playerFaction]);
  const technologyIsFull = Object.values(state.factions[state.playerFaction].technology).every((level) => level >= 3);
  const cityIsFullyDeveloped = targetCity ? isCityAtDevelopmentLimit(targetCity) : false;
  const allCitiesFullyDeveloped = ownedCities.every(isCityAtDevelopmentLimit);
  const rosterNeedsHeal = state.factions[state.playerFaction].roster.some((id) => {
    const person = state.generals[id];
    return person?.alive && !person.capturedBy && (person.loyalty < 100 || person.injury > 0);
  });
  const relationsAreMaxed = !FACTION_IDS.some((otherId) => {
    if (otherId === state.playerFaction || !state.factions[otherId]?.active) return false;
    return (state.factions[state.playerFaction].relations[otherId] ?? 0) < 100
      || (state.factions[otherId].relations[state.playerFaction] ?? 0) < 100;
  });
  const captureCityState = captureTarget ? state.cities[captureTarget.id] : undefined;
  const captureAlreadyWeak = !captureCityState
    || (captureCityState.troops <= 100 && captureCityState.fort === 0 && captureCityState.morale <= 30 && captureCityState.siege === 3);
  const amountHelpId = `${helpId}-amount`;
  const amountErrorId = validAmount ? undefined : amountHelpId;
  const cityHint = targetCity ? undefined : `${helpId}-city`;
  const generalHint = general ? undefined : `${helpId}-general`;
  const goldLimitHint = validAmount && goldAdded === 0 ? `${helpId}-gold` : undefined;
  const foodLimitHint = validAmount && foodAdded === 0 ? `${helpId}-food` : undefined;
  const troopLimitHint = validAmount && targetCity && troopsAdded === 0 ? `${helpId}-troops` : undefined;
  const developmentLimitHint = cityIsFullyDeveloped ? `${helpId}-development` : undefined;
  const actionsLimitHint = actionsAreFull ? `${helpId}-actions` : undefined;
  const technologyLimitHint = technologyIsFull ? `${helpId}-technology` : undefined;
  const allCitiesLimitHint = allCitiesFullyDeveloped ? `${helpId}-all-cities` : undefined;
  const healLimitHint = !rosterNeedsHeal ? `${helpId}-heal` : undefined;
  const relationLimitHint = relationsAreMaxed ? `${helpId}-relations` : undefined;
  const captureHint = !captureTarget ? `${helpId}-capture` : undefined;
  const goldHint = amountErrorId ?? goldLimitHint;
  const foodHint = amountErrorId ?? foodLimitHint;
  const troopsHint = cityHint ?? amountErrorId ?? troopLimitHint;

  const apply = (command: GameCommand, result: string) => {
    if (!dispatch(command)) return;
    setFeedback((previous) => ({ message: result, version: previous.version + 1 }));
  };

  return <Frame title="秘籍工具" subtitle="改动将写入当前单机存档。" close={close} wide className="cheat-modal">
    <div className="cheat-content">
      <div className="cheat-intro" role="note">
        <span>即时生效，无需行动点，操作会写入战报。</span>
        <span className="cheat-hotkey"><kbd>F2</kbd><i>/</i><kbd>`</kbd> 再按一次关闭</span>
      </div>
      <div className="cheat-fields">
        <label className="form-field cheat-city-select">
          <span>目标城池</span>
          <select value={targetCity?.id ?? ''} disabled={!ownedCities.length} onChange={(event) => setCityId(event.target.value)}
            aria-label="秘籍工具目标城池" aria-describedby={cityHint}>
            {!targetCity && <option value="" disabled>选择己方城池</option>}
            <CheatCityOptions cities={ownedCities}/>
          </select>
          {cityHint && <small id={cityHint} className="cheat-block-reason">{ownedCities.length ? '请重选一座己方城池。' : '当前没有己方城池。'}</small>}
        </label>
        <label className="form-field cheat-amount">
          <span>增量</span>
          <input
            type="number"
            min="1"
            max={CHEAT_INCREMENT_LIMIT}
            step="1"
            value={amountInput}
            onChange={(event) => setAmountInput(event.target.value)}
            aria-label="秘籍增量"
            aria-describedby={amountHelpId}
            aria-invalid={!validAmount}
          />
          <small className={validAmount ? undefined : 'cheat-amount-error'} id={amountHelpId}>
            {validAmount ? `资源或兵力，最多 ${CHEAT_INCREMENT_LIMIT.toLocaleString()}` : `请输入 1 至 ${CHEAT_INCREMENT_LIMIT.toLocaleString()} 的整数。`}
          </small>
          <div className="cheat-presets" role="group" aria-label="快捷设定增量">
            {CHEAT_PRESETS.map(([presetValue, label]) => (
              <button
                key={presetValue}
                type="button"
                className={`button button-small button-ghost ${amountInput === presetValue ? 'preset-active' : ''}`}
                onClick={() => setAmountInput(presetValue)}
              >{label}</button>
            ))}
          </div>
        </label>
      </div>
      <div className="cheat-tool-grid">
        <section className="cheat-tool-card">
          <h3>扩充国库</h3>
          <p>按设定增量增加金钱或粮草。</p>
          <div className="cheat-action-row">
            <button
              className="button button-ghost"
              disabled={Boolean(goldHint)}
              aria-describedby={goldHint}
              onClick={() => apply(
                { type: 'CHEAT', effect: 'supplies', resource: 'gold', amount },
                `增加 ${goldAdded.toLocaleString()} 金。`,
              )}
            >增加金钱</button>
            <button
              className="button button-ghost"
              disabled={Boolean(foodHint)}
              aria-describedby={foodHint}
              onClick={() => apply(
                { type: 'CHEAT', effect: 'supplies', resource: 'food', amount },
                `增加 ${foodAdded.toLocaleString()} 粮草。`,
              )}
            >增加粮草</button>
          </div>
          {goldLimitHint && <small id={goldLimitHint} className="cheat-block-reason">金钱已达秘籍上限。</small>}
          {foodLimitHint && <small id={foodLimitHint} className="cheat-block-reason">粮草已达秘籍上限。</small>}
        </section>
        <section className="cheat-tool-card">
          <h3>城池强化{targetCity ? ` · ${cityName}` : ''}</h3>
          <p>增加驻军，或将设施、城防、民心、士气、繁荣度和发展值升至上限。</p>
          <div className="cheat-action-row">
            <button
              className="button button-ghost"
              disabled={Boolean(troopsHint)}
              aria-describedby={troopsHint}
              onClick={() => apply(
                { type: 'CHEAT', effect: 'troops', cityId, amount },
                `为${cityName}添加 ${troopsAdded.toLocaleString()} 名士卒。`,
              )}
            >添加兵力</button>
            <button
              className="button button-ghost"
              disabled={!targetCity || cityIsFullyDeveloped}
              aria-describedby={cityHint ?? developmentLimitHint}
              onClick={() => apply(
                { type: 'CHEAT', effect: 'develop-city', cityId },
                `已将${cityName}的设施、城防、民心、士气、繁荣度和发展值升至上限。`,
              )}
            >强化此城</button>
          </div>
          {developmentLimitHint && <small id={developmentLimitHint} className="cheat-block-reason">此城各项已达秘籍上限。</small>}
          {troopLimitHint && <small id={troopLimitHint} className="cheat-block-reason">{cityName}驻军已达秘籍上限。</small>}
        </section>
        <section className="cheat-tool-card">
          <h3>招募武将</h3>
          <p>可选一名已登场的在野武将。</p>
          <label className="form-field">
            <span>武将</span>
            <select value={general?.id ?? ''} onChange={(event) => setGeneralId(event.target.value)} disabled={!general}
              aria-label="秘籍招募武将" aria-describedby={generalHint}>
              {!general && <option value="">选择武将</option>}
              <CheatGeneralOptions generals={recruitable}/>
            </select>
            {generalHint && <small id={generalHint} className="cheat-block-reason">暂无可招募武将。</small>}
          </label>
          <button className="button button-ghost" disabled={!targetCity || !general} aria-describedby={cityHint ?? generalHint} onClick={() => {
            if (!targetCity || !general) return;
            apply({ type: 'CHEAT', effect: 'recruit-general', cityId: targetCity.id, generalId: general.id }, `${general.name}已加入麾下。`);
          }}>立即招募</button>
        </section>
        <section className="cheat-tool-card">
          <h3>即时战备</h3>
          <p>恢复本回合行动点、升满全部科技或提升声望。</p>
          <div className="cheat-action-row">
            <button className="button button-ghost" disabled={actionsAreFull} aria-describedby={actionsLimitHint} onClick={() => apply({ type: 'CHEAT', effect: 'restore-actions' }, '本回合行动点已恢复。')}>恢复行动点</button>
            <button className="button button-ghost" disabled={technologyIsFull} aria-describedby={technologyLimitHint} onClick={() => apply({ type: 'CHEAT', effect: 'technology' }, '全部科技已提升至最高等级。')}>全科技满级</button>
            <button className="button button-ghost" onClick={() => apply({ type: 'CHEAT', effect: 'add-renown', amount: 100 }, '势力声望提升 100 点。')}>声望 +100</button>
          </div>
          {actionsLimitHint && <small id={actionsLimitHint} className="cheat-block-reason">本回合军令已满。</small>}
          {technologyLimitHint && <small id={technologyLimitHint} className="cheat-block-reason">全部科技已达秘籍上限。</small>}
        </section>
        <section className="cheat-tool-card">
          <h3>全境强化</h3>
          <p>一键满级所有己方城池，或使全军武将忠诚满值并痊愈。</p>
          <div className="cheat-action-row">
            <button
              className="button button-ghost"
              disabled={allCitiesFullyDeveloped}
              aria-describedby={allCitiesLimitHint}
              onClick={() => apply({ type: 'CHEAT', effect: 'develop-all-cities' }, '已将全部己方城池升至上限。')}
            >全部城池满级</button>
            <button
              className="button button-ghost"
              disabled={!rosterNeedsHeal}
              aria-describedby={healLimitHint}
              onClick={() => apply({ type: 'CHEAT', effect: 'heal-roster' }, '全军武将已恢复满忠诚并痊愈。')}
            >武将满忠痊愈</button>
          </div>
          {allCitiesLimitHint && <small id={allCitiesLimitHint} className="cheat-block-reason">己方城池均已达秘籍上限。</small>}
          {healLimitHint && <small id={healLimitHint} className="cheat-block-reason">在阵武将均已满忠诚且无伤势。</small>}
        </section>
        <section className="cheat-tool-card">
          <h3>外交与版图</h3>
          <p>一键改善诸侯关系至亲善上限，或直接接管指定城池。</p>
          <label className="form-field">
            <span>目标城池</span>
            <select
              value={captureTarget?.id ?? ''}
              disabled={!captureTarget}
              aria-label="秘籍夺取目标城池"
              aria-describedby={captureHint}
              onChange={(event) => setCaptureCityId(event.target.value)}
            >
              {!captureTarget && <option value="">已统一全境</option>}
              {unownedCities.map((definition) => {
                const owner = state.cities[definition.id]?.owner;
                const factionName = owner ? getFaction(owner)?.name : '中立';
                return <option key={definition.id} value={definition.id}>{definition.name} · {factionName}</option>;
              })}
            </select>
            {captureHint && <small id={captureHint} className="cheat-block-reason">已掌控全部城池。</small>}
          </label>
          <div className="cheat-action-row">
            <button
              className="button button-ghost"
              disabled={relationsAreMaxed}
              aria-describedby={relationLimitHint}
              onClick={() => apply({ type: 'CHEAT', effect: 'max-relations' }, '诸侯关系已提升至亲善上限。')}
            >诸侯好感拉满</button>
            <button
              className="button button-ghost"
              disabled={!captureTarget || captureAlreadyWeak}
              aria-describedby={captureHint}
              onClick={() => {
                if (!captureTarget) return;
                apply({ type: 'CHEAT', effect: 'weaken-city', cityId: captureTarget.id }, `已削弱${captureTarget.name}守军与城防。`);
              }}
            >削弱此城</button>
            <button
              className="button button-ghost"
              disabled={!captureTarget}
              aria-describedby={captureHint}
              onClick={() => {
                if (!captureTarget) return;
                apply({ type: 'CHEAT', effect: 'capture-city', cityId: captureTarget.id }, `已立即掌控${captureTarget.name}。`);
              }}
            >立即占领</button>
          </div>
          {relationLimitHint && <small id={relationLimitHint} className="cheat-block-reason">与在世诸侯关系已达上限。</small>}
        </section>
        <section className="cheat-tool-card">
          <h3>威力加强 · 神将秘传</h3>
          <p>一键将指定我方武将锻造为四维满值无双神将，或解锁全套秘传特技与督府建制。</p>
          <label className="form-field">
            <span>培养对象</span>
            <select
              value={buffTarget?.def.id ?? ''}
              disabled={!buffTarget}
              aria-label="秘籍强化武将"
              onChange={(event) => setBuffGeneralId(event.target.value)}
            >
              {!buffTarget && <option value="">暂无在阵武将</option>}
              {rosterGenerals.map(({ def }) => (
                <option key={def.id} value={def.id}>{def.name} · 武 {def.stats.warfare} / 智 {def.stats.strategy}</option>
              ))}
            </select>
          </label>
          <div className="cheat-action-row">
            <button
              className="button button-ghost"
              disabled={!buffTarget}
              onClick={() => {
                if (!buffTarget) return;
                apply({ type: 'CHEAT', effect: 'buff-general', generalId: buffTarget.def.id }, `已将${buffTarget.def.name}锻造为无双神将。`);
              }}
            >神将锻造</button>
            <button
              className="button button-ghost"
              disabled={pukAlreadyUnlocked}
              onClick={() => apply({ type: 'CHEAT', effect: 'unlock-all-puk' }, '已解锁全套秘传特技与城池督府。')}
            >秘传督府全开</button>
            <button
              className="button button-ghost"
              disabled={treasuresAlreadyGranted}
              onClick={() => apply({ type: 'CHEAT', effect: 'grant-all-treasures' }, '十二传世名宝尽入国库，尊位晋升九五至尊！')}
            >名宝帝爵全开</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'swear-top-generals' }, '已为前排两位未结义名将缔结桃园金兰！')}
            >桃园结义配对</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'spawn-custom-god' }, '天降四维全 100 绝代神将已投效麾下！')}
            >天降本命神将</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'free-decree' }, '已连降四道天子诏令，全境军屯坚壁、大阅安民！')}
            >颁布天子诏令</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'scout-all' }, '斥候已遍布天下，八季内攻取他城战力 +8%。')}
            >斥候遍布</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'set-tax', policy: 'heavy' }, '已改为重赋充帑，不耗军令。')}
            >重赋充帑</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'relieve-all' }, '已开仓遍赈，己方城池民心升至 100。')}
            >全境赈济</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'muster-all' }, '已全境戒严，八季内守城战力 +12%。')}
            >全境戒严</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'conscript-fill' }, '已强征增兵，军心民心不变。')}
            >强征补兵</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'feast-all' }, '已遍设酒宴，有兵城池军心升至 100。')}
            >遍设酒宴</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'fill-granary' }, '各城义仓已满储 3,000 粮。')}
            >义仓满储</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'comfort-all' }, '已抚恤全军，军心与民心升至 100。')}
            >抚恤全军</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'drill-all' }, '已全军操练，达标驻军军心升至 100。')}
            >全军操练</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'rest-all' }, '已全军休整，达标驻军军心各升 6。')}
            >全军休整</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'forage-all' }, '已就地征粮，军心不低于 30。')}
            >就地征粮</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'repair-all' }, '已全境修缮，己方城防升至 7 级。')}
            >全境修缮</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'border-market' }, '边境互市已开，按友善行情得粮。')}
            >边境互市</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'settle-all' }, '已安置流民，未满城池繁荣各升 4。')}
            >安置流民</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'tribute' }, '已献捷请封，声望 +300。')}
            >献捷请封</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'buy-mounts' }, '已购马补军，不耗金钱。')}
            >购马补军</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'harass-borders' }, '已袭扰邻境敌军，不耗金钱。')}
            >袭扰邻境</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'dredge-all' }, '已疏浚江河城，繁荣各升 3。')}
            >疏浚河渠</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'levy-labor' }, '已征发徭役，不耗军令。')}
            >征发徭役</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'disband-troops' }, '已遣散归农，收回军粮。')}
            >遣散归农</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'survey-fields' }, '已清丈田亩，未满城池繁荣各升 2。')}
            >清丈田亩</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'govern-all' }, '已亲理民政，未满城池民心各升 6。')}
            >亲理民政</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'raise-daredevils' }, '已募死士，不耗钱粮。')}
            >募死士</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'mint-coin' }, '已开炉铸钱，不耗军令。')}
            >开炉铸钱</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'buy-oxen' }, '已买牛耕田，未满城池繁荣各升 3。')}
            >买牛耕田</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'boil-salt' }, '已沿海煮盐，不耗金钱。')}
            >沿海煮盐</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'farm-fields' }, '已平原屯田，不耗金钱。')}
            >平原屯田</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'gather-herbs' }, '已山地采药，不耗金钱。')}
            >山地采药</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'light-beacons' }, '已关隘设烽，不耗金钱。')}
            >关隘设烽</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'sell-grain' }, '已开市粜粮，不耗粮草。')}
            >开市粜粮</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'drill-archery' }, '已全军习射，不耗钱粮。')}
            >全军习射</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'courtesy-governors' }, '已礼遇太守，不耗金钱。')}
            >礼遇太守</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'develop-cities' }, '已兴修里巷，不耗金钱。')}
            >兴修里巷</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'collect-tariffs' }, '已征商税，不耗军令。')}
            >征商税</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'stage-hunts' }, '已校猎讲武，不耗粮草。')}
            >校猎讲武</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'raise-volunteers' }, '已募义从，不耗金钱。')}
            >募义从</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'cast-nets' }, '已江河网鱼，不耗金钱。')}
            >江河网鱼</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'host-banquets' }, '已宴请太守，不耗粮草。')}
            >宴请太守</button>
          </div>
        </section>
        <section className="cheat-tool-card">
          <h3>天命霸业 · 全局终局</h3>
          <p>促成在世诸侯全境同盟停战并解除围城，或直接天命一统天下完成通关。</p>
          <div className="cheat-action-row">
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'pacify-all' }, '已与在世诸侯缔结盟好并解除围城。')}
            >四海盟好</button>
            <button
              className="button button-ghost"
              onClick={() => apply({ type: 'CHEAT', effect: 'toggle-eternal' }, state.eternalRoster ? '已恢复历史年寿流转。' : '已开启跨时空英杰集结，名将长生！')}
            >{state.eternalRoster ? '关闭跨时空英杰' : '开启跨时空英杰'}</button>
            <button
              className="button button-ghost"
              onClick={() => {
                unlockAllAchievements();
                onAchievementsChange?.();
                setFeedback((previous) => ({ message: '已点亮全部 12 枚单机霸业功勋勋章！', version: previous.version + 1 }));
              }}
            >点亮全霸业功勋</button>
            <button
              className="button button-ghost"
              onClick={() => {
                if (dispatch({ type: 'CHEAT', effect: 'instant-victory' })) close();
              }}
            >一键一统天下</button>
          </div>
        </section>
      </div>
    </div>
    <footer className="cheat-footer">
      <p className="modal-note cheat-feedback" role="status" aria-live="polite" aria-atomic="true">
        {feedback.message && <span key={feedback.version}>{feedback.message}</span>}
      </p>
      <button className="button button-ghost" onClick={close}>关闭秘籍工具</button>
    </footer>
  </Frame>;
}
