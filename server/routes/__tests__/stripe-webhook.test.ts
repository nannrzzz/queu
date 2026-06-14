import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';

interface MockRequest {
  headers: Record<string, string | undefined>;
  body: Buffer;
}

function createRequest(
  headers: Record<string, string | undefined> = {},
  body: Buffer = Buffer.from('{}', 'utf8')
): MockRequest {
  return { headers, body };
}

function createResponse() {
  let statusCode = 200;
  let payload: unknown;

  const res = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(body: unknown) {
      payload = body;
      return this;
    },
  };

  return {
    res,
    result() {
      return { statusCode, payload };
    },
  };
}

async function runHandler(req: MockRequest) {
  vi.resetModules();
  const { stripeWebhookHandler } = await import('../stripe.ts');
  const mockRes = createResponse();
  await stripeWebhookHandler(req as never, mockRes.res as never);
  return mockRes.result();
}

describe('stripeWebhookHandler pre-database guards', () => {
  let previousStripeSecretKey: string | undefined;
  let previousStripeWebhookSecret: string | undefined;

  beforeEach(() => {
    previousStripeSecretKey = process.env.STRIPE_SECRET_KEY;
    previousStripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  });

  afterEach(() => {
    if (previousStripeSecretKey === undefined) {
      delete process.env.STRIPE_SECRET_KEY;
    } else {
      process.env.STRIPE_SECRET_KEY = previousStripeSecretKey;
    }

    if (previousStripeWebhookSecret === undefined) {
      delete process.env.STRIPE_WEBHOOK_SECRET;
    } else {
      process.env.STRIPE_WEBHOOK_SECRET = previousStripeWebhookSecret;
    }

    vi.resetModules();
  });

  test('returns 503 when STRIPE_SECRET_KEY is missing', async () => {
    delete process.env.STRIPE_SECRET_KEY;
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_dummy';

    const response = await runHandler(createRequest({}, Buffer.from('{}', 'utf8')));

    expect(response.statusCode).toBe(503);
    expect((response.payload as { error: string }).error).toBe('Stripe is not configured');
  });

  test('returns 503 when STRIPE_WEBHOOK_SECRET is missing', async () => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_dummy';
    delete process.env.STRIPE_WEBHOOK_SECRET;

    const response = await runHandler(createRequest({}, Buffer.from('{}', 'utf8')));

    expect(response.statusCode).toBe(503);
    expect((response.payload as { error: string }).error).toBe(
      'STRIPE_WEBHOOK_SECRET is not configured'
    );
  });

  test('returns 400 when stripe-signature header is missing', async () => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_dummy';
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_dummy';

    const response = await runHandler(createRequest({}, Buffer.from('{}', 'utf8')));

    expect(response.statusCode).toBe(400);
    expect((response.payload as { error: string }).error).toBe('Missing Stripe signature header');
  });

  test('returns 400 when stripe-signature is invalid', async () => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_dummy';
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_dummy';

    const response = await runHandler(
      createRequest({ 'stripe-signature': 't=1,v1=deadbeef' }, Buffer.from('{}', 'utf8'))
    );

    expect(response.statusCode).toBe(400);
    expect(typeof (response.payload as { error: string }).error).toBe('string');
  });
});
