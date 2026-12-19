import { normalizeContent } from '../content.js';
import { templateGenerator } from './template.js';
import { createLlmGenerator } from './llm.js';

/** If the primary generator throws or returns malformed content, fall back to the template generator. */
export function withFallback(primary, fallback = templateGenerator) {
  const guarded = (method, type) => async (brief, ...args) => {
    try {
      const result = await primary[method](brief, ...args);
      const channel = method === 'adCopy' ? args[0].channel : undefined;
      return { ...result, content: normalizeContent(type, channel, result.content) };
    } catch {
      const result = await fallback[method](brief, ...args);
      return { ...result, source: `${result.source} (fallback)` };
    }
  };
  return {
    name: primary.name,
    adCopy: guarded('adCopy', 'ad_copy'),
    landingPage: guarded('landingPage', 'landing_page'),
    form: guarded('form', 'form'),
  };
}

/** GENERATOR=llm plus ANTHROPIC_API_KEY switches providers; anything else uses the offline template. */
export function createGenerator(env = process.env) {
  if (env.GENERATOR === 'llm' && env.ANTHROPIC_API_KEY) {
    const llm = createLlmGenerator({ apiKey: env.ANTHROPIC_API_KEY, model: env.LLM_MODEL || 'claude-sonnet-5-5' });
    return withFallback(llm);
  }
  return templateGenerator;
}
