// Template generator: deterministic, offline. `variant` rotates phrasing so "Regenerate" gives something new.
const MONTHS = { month: 'short', day: 'numeric', timeZone: 'UTC' };

function when(brief) {
  const date = new Date(`${brief.date}T00:00:00Z`).toLocaleDateString('en-US', MONTHS);
  const [h, m] = brief.time.split(':').map(Number);
  return { date, time: `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` };
}

function truncate(s, max) {
  if (s.length <= max) return s;
  return s.slice(0, max).replace(/\s+\S*$/, '') || s.slice(0, max);
}

/** First candidate that fits `max` (starting at `variant`); the last candidate is the hard fallback. */
function firstFit(max, list, variant = 0) {
  const rotated = list.map((_, i) => list[(i + variant) % list.length]);
  return rotated.find((s) => s.length <= max) ?? truncate(list[list.length - 1], max);
}

function adCopy(brief, option, variant = 0) {
  const { date, time } = when(brief);
  const ev = brief.eventType.toLowerCase();
  const { program, title } = brief;
  const fit = (max, list) => firstFit(max, list, variant);

  const copy = {
    google_search: () => ({
      headline: fit(30, [`${program} ${brief.eventType}`, `Free ${brief.eventType}: ${program}`, `Explore ${program}`, 'Connected University']),
      description: fit(90, [
        `Join our free ${ev} on ${date}. Meet faculty, ask questions and save your seat.`,
        `Explore the ${program}. Free ${ev} on ${date}. Register in a minute.`,
        `Free ${ev} on ${date}. Save your seat.`,
      ]),
    }),
    retargeting: () => ({
      headline: fit(30, ['Still curious? Save your seat', `${brief.eventType} on ${date}`, 'Join our free event']),
      description: fit(90, [
        `Our ${ev} is on ${date}. Register free and bring your questions.`,
        `Pick up where you left off: free ${ev} on ${date}.`,
        `Free ${ev} on ${date}.`,
      ]),
    }),
    meta: () => ({
      headline: fit(40, [`${program}: ${brief.eventType} on ${date}`, `Free ${brief.eventType} on ${date}`, 'Join our free event']),
      primaryText: fit(125, [
        `Thinking about the ${program}? Join our free ${ev} on ${date} at ${time} and get your questions answered.`,
        `Curious about the ${program}? Our free ${ev} is on ${date} at ${time}. Come with questions.`,
        `Free ${ev} on ${date} at ${time}. Come with questions.`,
      ]),
    }),
    linkedin: () => ({
      headline: fit(70, [`${title} | Connected University`, `${program} ${brief.eventType} on ${date}`, `Free ${brief.eventType} on ${date}`]),
      text: fit(150, [
        `Considering the ${program}? Join Connected University's ${ev} on ${date} at ${time}. Hear from faculty and ask your questions.`,
        `Weighing your next step? Our free ${ev} for the ${program} is on ${date} at ${time}.`,
        `Free ${ev} on ${date} at ${time}.`,
      ]),
    }),
    email: () => ({
      subject: fit(60, [`You're invited: ${title}`, `Save your seat: ${brief.eventType} on ${date}`, `Join us on ${date}`]),
      body: truncate(
        [
          'Hi {{first_name}},',
          '',
          `Connected University is hosting a free ${ev} for the ${program} on ${date} at ${time}.`,
          '',
          'You will hear from our faculty and admissions team about how the program works, and you can ask your questions live.',
          '',
          'Save your seat: {{registration_link}}',
          '',
          'Connected University Admissions',
          'To stop receiving these emails, use the unsubscribe link below.',
        ].join('\n'),
        500,
      ),
    }),
    organic: () => ({
      post: fit(280, [
        `Join us on ${date} at ${time} for our free ${ev}: ${title}. Meet the team and get your questions answered. Link in bio. #ConnectedUniversity`,
        `Save the date: ${date}, ${time}. ${title}. Free to attend, questions welcome. #ConnectedUniversity`,
        `Free ${ev} on ${date} at ${time}. #ConnectedUniversity`,
      ]),
    }),
  };
  return copy[option.channel]();
}

function landingPage(brief, variant = 0) {
  const { date, time } = when(brief);
  const ev = brief.eventType.toLowerCase();
  const { program, title } = brief;
  const ctas = ['Reserve my spot', 'Save my seat', 'Register now'];
  return {
    headline: firstFit(80, [title, `${program} ${brief.eventType}`, 'Join our free event']),
    subheadline: firstFit(140, [
      `A free ${ev} for ${brief.audience.toLowerCase()} on ${date} at ${time}`,
      `${date} at ${time}. Free to attend.`,
    ], variant),
    body: truncate(
      `Connected University invites you to a free ${ev} for the ${program}. Join us on ${date} at ${time} to learn about the curriculum, the application process and student support. Registration takes about a minute.`,
      600,
    ),
    cta: ctas[variant % ctas.length],
    bullets: [
      firstFit(120, [`Hear how the ${program} is structured`, 'Hear how the program is structured']),
      'Meet faculty and admissions staff',
      'Ask your questions live',
    ],
  };
}

function form() {
  return {
    fields: [
      { name: 'first_name', label: 'First name', type: 'text', required: true },
      { name: 'last_name', label: 'Last name', type: 'text', required: true },
      { name: 'email', label: 'Email address', type: 'email', required: true },
      { name: 'phone', label: 'Phone (optional)', type: 'tel', required: false },
      { name: 'email_consent', label: 'Email me about this event and related programs', type: 'checkbox', required: false },
    ],
    consentText:
      'I agree to receive emails from Connected University about this event and related programs. I can unsubscribe at any time.',
  };
}

export const templateGenerator = {
  name: 'template',
  async adCopy(brief, option, variant = 0) {
    return { content: adCopy(brief, option, variant), source: 'template' };
  },
  async landingPage(brief, variant = 0) {
    return { content: landingPage(brief, variant), source: 'template' };
  },
  async form(brief) {
    return { content: form(brief), source: 'template' };
  },
};
