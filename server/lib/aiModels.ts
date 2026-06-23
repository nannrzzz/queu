// Central model routing for in-app AI.
// basic = quick/cheap calls (interactive chat, short extraction)
// beefy = synthesis calls (summaries, briefs, debrief, agenda)
// Env-overridable so we can retune the exact model without a code deploy.
export const AI_MODELS = {
  basic: (process.env.OPENAI_MODEL_BASIC ?? '').trim() || 'gpt-5.4-mini',
  beefy: (process.env.OPENAI_MODEL_BEEFY ?? '').trim() || 'gpt-5.4',
} as const;
