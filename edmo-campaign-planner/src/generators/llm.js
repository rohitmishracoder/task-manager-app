import { CHANNELS, LANDING_FIELDS, LANDING_BULLET_MAX } from '../channels.js';
import { templateGenerator } from './template.js';

const SYSTEM =
  'You write marketing copy for Connected University, a fictional US university. ' +
  'Never promise admission, jobs, salary or any outcome, and never use the word "guarantee". ' +
  'Respect every character limit exactly. Reply with a single JSON object and nothing else.';

const limits = (fields) => Object.fromEntries(Object.entries(fields).map(([k, s]) => [k, `max ${s.max} characters`]));

/** Optional LLM provider (Anthropic Messages API). Key comes from the environment, never from code. */
export function createLlmGenerator({ apiKey, model, fetchImpl = fetch }) {
  async function ask(prompt) {
    const res = await fetchImpl('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model, max_tokens: 900, system: SYSTEM, messages: [{ role: 'user', content: prompt }] }),
    });
    if (!res.ok) throw new Error(`LLM request failed with ${res.status}`);
    const data = await res.json();
    const raw = data.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    return JSON.parse(raw.replace(/```json|```/g, '').trim());
  }
  const brief = (b) => JSON.stringify({ event: b.eventType, program: b.program, title: b.title, date: b.date, time: b.time, audience: b.audience });

  return {
    name: `llm:${model}`,
    async adCopy(b, option, variant = 0) {
      const content = await ask(
        `Write ${CHANNELS[option.channel].label} ad copy for this event: ${brief(b)}. Variation #${variant}. ` +
          `Return JSON with exactly these keys and limits: ${JSON.stringify(limits(CHANNELS[option.channel].fields))}.`,
      );
      return { content, source: `llm:${model}` };
    },
    async landingPage(b, variant = 0) {
      const content = await ask(
        `Write a landing page for this event: ${brief(b)}. Variation #${variant}. Return JSON with keys ${JSON.stringify(limits(LANDING_FIELDS))} ` +
          `and "bullets" (array of 3 strings, max ${LANDING_BULLET_MAX} characters each).`,
      );
      return { content, source: `llm:${model}` };
    },
    // Form structure (especially the consent field) stays deterministic; the LLM only writes marketing copy.
    form: (b) => templateGenerator.form(b),
  };
}
