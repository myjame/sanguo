import type { CampaignEffect } from '../engine/types';

export function CampaignEffects({ effects }: { effects: CampaignEffect[] }) {
  if (!effects.length) return null;

  return <section className="campaign-effects" aria-label="持续战略效果">
    <span className="eyebrow">持续战略 · 季数</span>
    {effects.map((effect) => <article key={effect.id}>
      <div><b>{effect.title}</b><small>余 {effect.remainingSeasons} 季</small></div>
      <p>{effect.description}</p>
    </article>)}
  </section>;
}
