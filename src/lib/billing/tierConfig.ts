export type Tier = 'free' | 'pro' | 'team';

export const TIER_CONFIG: Record<Tier, {
  label: string;
  priceLabel: string;
  workspaces: number | 'unlimited';
  ai: boolean;
  aiWorkspaces: number | 'unlimited';
  features: string[];
}> = {
  free: {
    label: 'Free',
    priceLabel: '$0',
    workspaces: 3,
    ai: false,
    aiWorkspaces: 0,
    features: [
      'Up to 3 workspaces',
      'MCP endpoint (bring your own AI)',
      '14-day Pro trial on signup',
    ],
  },
  pro: {
    label: 'Pro',
    priceLabel: '$19/mo',
    workspaces: 'unlimited',
    ai: true,
    aiWorkspaces: 1,
    features: [
      'Unlimited workspaces',
      'AI assistant on 1 workspace',
      'Auto-prep + auto-debrief',
      'Morning briefing',
      'Cross-meeting memory',
      'Higher MCP rate limits',
    ],
  },
  team: {
    label: 'Team',
    priceLabel: '$19/seat/mo (min 3)',
    workspaces: 'unlimited',
    ai: true,
    aiWorkspaces: 'unlimited',
    features: [
      'Everything in Pro per user',
      'Shared workspaces + team visibility',
      'Admin controls',
      'Pooled AI caps across team',
    ],
  },
};

export const TEAM_MIN_SEATS = 3;
export const EXTRA_AI_WORKSPACE_PRICE_LABEL = '+$5/mo each';
export const EXTRA_WORKSPACE_PACK_PRICE_LABEL = '+$19/mo for 5';
