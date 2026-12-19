import { randomUUID } from 'node:crypto';
import { CHANNELS } from './channels.js';

export const estimate = (budget, cpr) => (cpr > 0 ? Math.floor(budget / cpr) : 0);

/** Pick 4-6 channels by audience fit and split the budget (capped channels get a fixed share). */
export function recommend(brief) {
  const ranked = Object.keys(CHANNELS)
    .map((key) => ({ key, score: CHANNELS[key].fit[brief.audience] ?? 1 }))
    .sort((a, b) => b.score - a.score);
  const count = brief.budget < 1500 ? 4 : brief.budget < 5000 ? 5 : 6;
  const chosen = ranked.slice(0, count);

  const fixed = chosen.filter((c) => CHANNELS[c.key].share);
  const flex = chosen.filter((c) => !CHANNELS[c.key].share);
  const fixedShare = fixed.reduce((s, c) => s + CHANNELS[c.key].share, 0);
  const weightSum = flex.reduce((s, c) => s + Math.max(c.score, 1), 0);

  const budgets = {};
  for (const c of chosen) {
    const share = CHANNELS[c.key].share ?? ((1 - fixedShare) * Math.max(c.score, 1)) / weightSum;
    budgets[c.key] = Math.floor(brief.budget * share);
  }
  const leftover = brief.budget - Object.values(budgets).reduce((s, n) => s + n, 0);
  budgets[flex[0].key] += leftover; // rounding remainder goes to the top paid channel

  return chosen.map(({ key }) => {
    const ch = CHANNELS[key];
    return {
      id: randomUUID(),
      channel: key,
      label: ch.label,
      audience: ch.audience(brief),
      reason: ch.reason(brief),
      cpr: ch.cpr,
      budget: budgets[key],
      estRegistrations: estimate(budgets[key], ch.cpr),
      selected: true,
    };
  });
}
