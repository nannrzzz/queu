#!/usr/bin/env node
/**
 * Smoke-test that the Queu Express server actually boots.
 *
 * Runs `npm run server` for a short window. If the process exits BEFORE the
 * window ends (i.e. crashes), exit non-zero so CI fails the PR. If the
 * process is still alive when the window ends, kill it and exit 0.
 *
 * Why this exists: on 2026-05-22 a duplicate `const meetingRow` declaration
 * in server/routes/meetings.ts shipped through Vercel CI (`npm run build`,
 * which only typechecks the client) and crashed Railway on boot, 502'ing
 * every API route until a hotfix landed. CI now boots the actual server
 * to catch that class of bug in ~12 seconds instead of in production.
 */

import { spawn } from 'node:child_process';

const BOOT_WINDOW_MS = 12_000;
const READY_NEEDLE = 'API server running';

// Random high port so this doesn't fight a dev server.
const PORT = String(40000 + Math.floor(Math.random() * 10000));

const child = spawn('npm', ['run', 'server'], {
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, PORT, NODE_ENV: 'test' },
});

let stdoutBuf = '';
let stderrBuf = '';
let bootDetected = false;
let exited = false;

child.stdout.on('data', (chunk) => {
  const text = chunk.toString();
  stdoutBuf += text;
  process.stdout.write(text);
  if (!bootDetected && text.includes(READY_NEEDLE)) {
    bootDetected = true;
  }
});
child.stderr.on('data', (chunk) => {
  const text = chunk.toString();
  stderrBuf += text;
  process.stderr.write(text);
});

child.on('exit', (code, signal) => {
  exited = true;
  // If we already detected ready and then kill it, that's success.
  if (bootDetected && signal === 'SIGTERM') {
    console.log('\n[smoke-server] boot OK; killed after window.');
    process.exit(0);
  }
  console.error(`\n[smoke-server] FAIL: server exited before boot (code=${code}, signal=${signal}).`);
  console.error('Last stderr tail:');
  console.error(stderrBuf.split('\n').slice(-20).join('\n'));
  process.exit(1);
});

setTimeout(() => {
  if (exited) return;
  if (!bootDetected) {
    console.error('\n[smoke-server] FAIL: server did not log "API server running" within window.');
    console.error('Last stdout tail:');
    console.error(stdoutBuf.split('\n').slice(-30).join('\n'));
    child.kill('SIGKILL');
    process.exit(1);
  }
  child.kill('SIGTERM');
}, BOOT_WINDOW_MS);
