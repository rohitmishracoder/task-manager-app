// Channel catalogue: cost per registration (CPR), character limits, audience fit and copy for the "why".
export const AUDIENCES = ['Working professionals', 'Career changers', 'Recent graduates', 'Prospective undergraduates'];
export const EVENT_TYPES = ['Webinar', 'Open house', 'Info session', 'Workshop', 'Campus tour'];

export const LANDING_FIELDS = {
  headline: { label: 'Headline', max: 80 },
  subheadline: { label: 'Subheadline', max: 140 },
  body: { label: 'Body', max: 600, multiline: true },
  cta: { label: 'Button text', max: 30 },
};
export const LANDING_BULLET_MAX = 120;

// `share` = fixed slice of the paid budget (low-cost / capped channels). Others split the rest by audience fit.
export const CHANNELS = {
  meta: {
    label: 'Meta (Facebook & Instagram)',
    cpr: 18,
    fit: { 'Working professionals': 1, 'Career changers': 2, 'Recent graduates': 2, 'Prospective undergraduates': 3 },
    fields: { headline: { label: 'Headline', max: 40 }, primaryText: { label: 'Primary text', max: 125, multiline: true } },
    audience: (b) => `${b.audience}, interest-matched on Facebook and Instagram`,
    reason: (b) => `Broad reach and the lowest cost per lead among paid social for ${b.audience.toLowerCase()}.`,
  },
  linkedin: {
    label: 'LinkedIn',
    cpr: 42,
    fit: { 'Working professionals': 3, 'Career changers': 2, 'Recent graduates': 2, 'Prospective undergraduates': 0 },
    fields: { headline: { label: 'Headline', max: 70 }, text: { label: 'Intro text', max: 150, multiline: true } },
    audience: (b) => `${b.audience} targeted by job title, seniority and industry`,
    reason: (b) => `Highest-intent channel for ${b.program}; more expensive per registration but better qualified.`,
  },
  google_search: {
    label: 'Google Search',
    cpr: 30,
    fit: { 'Working professionals': 2, 'Career changers': 2, 'Recent graduates': 2, 'Prospective undergraduates': 2 },
    fields: { headline: { label: 'Headline', max: 30 }, description: { label: 'Description', max: 90, multiline: true } },
    audience: (b) => `People searching for "${b.program.toLowerCase()}" and similar programs`,
    reason: () => 'Captures people who are already looking for this program right now.',
  },
  retargeting: {
    label: 'Retargeting (display)',
    cpr: 12,
    share: 0.15,
    fit: { 'Working professionals': 2, 'Career changers': 2, 'Recent graduates': 2, 'Prospective undergraduates': 2 },
    fields: { headline: { label: 'Headline', max: 30 }, description: { label: 'Description', max: 90, multiline: true } },
    audience: () => 'Past website visitors and people who started but did not finish an inquiry form',
    reason: () => 'Cheapest paid registrations: warm audiences who already know Connected University.',
  },
  email: {
    label: 'Email',
    cpr: 3,
    share: 0.08,
    fit: { 'Working professionals': 3, 'Career changers': 3, 'Recent graduates': 3, 'Prospective undergraduates': 3 },
    fields: { subject: { label: 'Subject line', max: 60 }, body: { label: 'Email body', max: 500, multiline: true } },
    audience: (b) => `Existing inquiry list and past attendees interested in ${b.program}`,
    reason: () => 'Owned channel with near-zero media cost; budget covers list tools and sending.',
  },
  organic: {
    label: 'Organic social',
    cpr: 8,
    share: 0.04,
    fit: { 'Working professionals': 1, 'Career changers': 1, 'Recent graduates': 2, 'Prospective undergraduates': 2 },
    fields: { post: { label: 'Post', max: 280, multiline: true } },
    audience: () => 'Followers of Connected University accounts and student ambassadors',
    reason: () => 'Free reach from existing followers; small budget pays for post design and boosting.',
  },
};
