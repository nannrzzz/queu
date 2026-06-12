import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import type { Request, Response } from 'express';
import { zoomWebhookHandler } from '../routes/zoom-webhook.ts';

type JsonRecord = Record<string, unknown>;

function createRequest(body: JsonRecord, headers: Record<string, string> = {}): Request {
  const normalizedHeaders: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    normalizedHeaders[key.toLowerCase()] = value;
  }

  return {
    body: Buffer.from(JSON.stringify(body), 'utf8'),
    header(name: string) {
      return normalizedHeaders[name.toLowerCase()];
    },
  } as unknown as Request;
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
  } as unknown as Response;

  return {
    res,
    result() {
      return { statusCode, payload };
    },
  };
}

async function runHandler(body: JsonRecord, headers: Record<string, string> = {}) {
  const req = createRequest(body, headers);
  const mockRes = createResponse();
  await zoomWebhookHandler(req, mockRes.res);
  return mockRes.result();
}

function withWebhookSecret(secret: string, fn: () => Promise<void>) {
  const previous = process.env.ZOOM_WEBHOOK_SECRET_TOKEN;
  process.env.ZOOM_WEBHOOK_SECRET_TOKEN = secret;

  return fn().finally(() => {
    if (previous === undefined) {
      delete process.env.ZOOM_WEBHOOK_SECRET_TOKEN;
      return;
    }
    process.env.ZOOM_WEBHOOK_SECRET_TOKEN = previous;
  });
}

test('URL validation succeeds for a normal UUID-style plainToken', async () => {
  await withWebhookSecret('test-secret', async () => {
    const plainToken = '123e4567-e89b-12d3-a456-426614174000';
    const response = await runHandler({
      event: 'endpoint.url_validation',
      payload: { plainToken },
    });

    assert.equal(response.statusCode, 200);

    const body = response.payload as { plainToken: string; encryptedToken: string };
    assert.equal(body.plainToken, plainToken);
    assert.equal(
      body.encryptedToken,
      createHmac('sha256', 'test-secret').update(plainToken).digest('hex')
    );
  });
});

test('URL validation rejects plainToken values starting with v0:', async () => {
  await withWebhookSecret('test-secret', async () => {
    const response = await runHandler({
      event: 'endpoint.url_validation',
      payload: { plainToken: 'v0:1718181818:{"event":"app_deauthorized"}' },
    });

    assert.equal(response.statusCode, 400);
  });
});

test('URL validation rejects plainToken values containing newlines', async () => {
  await withWebhookSecret('test-secret', async () => {
    const response = await runHandler({
      event: 'endpoint.url_validation',
      payload: { plainToken: 'abc\ndef' },
    });

    assert.equal(response.statusCode, 400);
  });
});

test('URL validation rejects plainToken values longer than 256 chars', async () => {
  await withWebhookSecret('test-secret', async () => {
    const response = await runHandler({
      event: 'endpoint.url_validation',
      payload: { plainToken: 'a'.repeat(257) },
    });

    assert.equal(response.statusCode, 400);
  });
});

test('exploit chain fails: oracle call is blocked and forged app_deauthorized is rejected', async () => {
  await withWebhookSecret('test-secret', async () => {
    const timestamp = '1718181818';
    const targetBody = {
      event: 'app_deauthorized',
      payload: { user_id: 'attacker-chosen-zoom-user' },
    };
    const attackerPlainToken = `v0:${timestamp}:${JSON.stringify(targetBody)}`;

    const oracleAttempt = await runHandler({
      event: 'endpoint.url_validation',
      payload: { plainToken: attackerPlainToken },
    });

    assert.equal(oracleAttempt.statusCode, 400);

    const oracleResponse = oracleAttempt.payload as { encryptedToken?: string } | undefined;
    const forgedSigFromOracle = oracleResponse?.encryptedToken
      ? `v0=${oracleResponse.encryptedToken}`
      : 'v0=forged-signature';

    const forgedEventAttempt = await runHandler(targetBody, {
      'x-zm-request-timestamp': timestamp,
      'x-zm-signature': forgedSigFromOracle,
    });

    assert.equal(forgedEventAttempt.statusCode, 401);
  });
});
