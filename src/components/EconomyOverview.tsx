import { getFactionEconomy } from '../engine/engine';
import { TAX_POLICIES, type TaxPolicy } from '../engine/types';

type Economy = ReturnType<typeof getFactionEconomy>;

const number = (value: number) => Math.round(value).toLocaleString('zh-CN');
const signed = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${number(Math.abs(value))}`;

export function EconomyOverview({ economy, onOpenCities, onOpenAutomation, onOpenTrade, taxPolicy = 'standard', canSetTax = false, onSetTax }: {
  economy: Economy;
  onOpenCities: () => void;
  onOpenAutomation: () => void;
  onOpenTrade?: () => void;
  taxPolicy?: TaxPolicy;
  canSetTax?: boolean;
  onSetTax?: (policy: TaxPolicy) => void;
}) {
  const status = economy.wouldStarve ? '本季将缺粮' : economy.netFood < 0 ? '正在消耗储粮' : '本季收支充足';
  return <section className={`economy-overview ${economy.wouldStarve ? 'economy-shortage' : economy.netFood < 0 ? 'economy-deficit' : ''}`} aria-label="本季收支预估">
    <header><h3>粮道与财计</h3><span className="economy-status">{status}</span></header>
    <p className="economy-stocks">现有库藏 <b>{number(economy.currentGold)} 金</b> · <b>{number(economy.currentFood)} 粮</b></p>
    {economy.wouldStarve ? <p className="economy-warning" role="status">现有储粮加本季收入仍不足以养兵，将触发军心 −12、民心 −7 的缺粮惩罚。可建设农田、研究后勤，或先调整军务。</p>
      : economy.foodSeasonsRemaining !== null && <p className="economy-warning">按当前固定收支，储粮可完整支付 {number(economy.foodSeasonsRemaining)} 季净支出；扩军前留足军粮。</p>}
    <details className="economy-ledger">
      <summary>
        <span>展开季末账目</span>
        <span className="economy-ledger-preview">
          <b className={economy.netFood < 0 ? 'economy-negative' : undefined}>净粮 {signed(economy.netFood)}</b>
          <span>预计余 {number(economy.projectedFood)} 粮</span>
        </span>
      </summary>
      <dl className="economy-metrics">
        <div><dt>金钱收入</dt><dd>{signed(economy.goldIncome)} <small>金</small></dd></div>
        <div><dt>粮草收入</dt><dd>{signed(economy.foodIncome)} <small>粮</small></dd></div>
        <div><dt>全军养兵</dt><dd>{number(economy.upkeep)} <small>粮 / 季</small></dd></div>
        <div><dt>粮草净余</dt><dd className={economy.netFood < 0 ? 'economy-negative' : ''}>{signed(economy.netFood)} <small>粮 / 季</small></dd></div>
      </dl>
      <p className="economy-projection">本次结算后预计余 <b>{number(economy.projectedGold)} 金</b> · <b>{number(economy.projectedFood)} 粮</b></p>
    </details>
    {onSetTax && <div className="tax-options" role="group" aria-label="赋税诏令">
      {(Object.keys(TAX_POLICIES) as TaxPolicy[]).map((policy) => <button
        key={policy}
        type="button"
        className={`button button-ghost${taxPolicy === policy ? ' tax-selected' : ''}`}
        aria-pressed={taxPolicy === policy}
        disabled={!canSetTax || taxPolicy === policy}
        onClick={() => onSetTax(policy)}
      >{TAX_POLICIES[policy].name}<small>{TAX_POLICIES[policy].summary}</small></button>)}
    </div>}
    <details className="economy-details"><summary>查看收支明细与估算口径</summary>
      <dl><div><dt>城池粮草产出</dt><dd>{number(economy.cityFoodIncome)} 粮</dd></div><div><dt>史事粮道增益</dt><dd>{number(economy.eventFoodIncome)} 粮</dd></div><div><dt>计入养兵</dt><dd>{number(economy.troops)} 人 · {economy.cityCount} 城</dd></div></dl>
      <p>按当前局势估算本次季末结算，后勤科技可降低养兵开支，有城势力每季至少消耗 20 粮。后续军令、史事抉择与 AI 战事会改变结果；粮储季数按固定收支估计，未计繁荣增长和史事增益到期。</p>
    </details>
    <div className="economy-actions"><button type="button" className="button button-ghost" onClick={onOpenCities}>查看城池产出</button><button type="button" className="button button-ghost" onClick={onOpenAutomation}>配置自动方案</button>{onOpenTrade && <button type="button" className="button button-ghost" onClick={onOpenTrade}>粮商贸易</button>}</div>
  </section>;
}
