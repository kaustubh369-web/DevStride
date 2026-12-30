import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkFile, liveMatches, matchingRun } from './publish.mjs';

test('blocks private files and credentials without printing their contents', () => {
  for (const file of ['.env', 'backend/.env.prod', 'Personal/a.md', 'outbox/a.verify',
    'docs/media/private.png', 'plan.private.json', '.github/workflows/ci.yml', 'backup.sql']) {
    assert.throws(() => checkFile(file, 'test'), /protected/);
  }
  const fake = 'ghp_' + 'x'.repeat(32);
  assert.throws(() => checkFile('app.js', fake), e => !e.message.includes(fake));
  assert.throws(() => checkFile('settings.py', 'password = "' + 'x'.repeat(20) + '"'), /credential/);
  assert.doesNotThrow(() => checkFile('.env.example', 'MAIL_MODE=disabled'));
  assert.doesNotThrow(() => checkFile('frontend/src/Today.tsx', 'export default function Today() {}'));
});

test('never uses a green result for a different workflow, event, branch or commit', () => {
  const run = { head_branch: 'desktop-checks', event: 'push', head_sha: 'abc', path: '.github/workflows/ci.yml' };
  for (const field of Object.keys(run)) {
    assert.equal(matchingRun([{ ...run, [field]: 'other' }], 'abc'), undefined);
  }
  assert.equal(matchingRun([run], 'abc'), run);
});

test('stale deployments, gateway pages and unhealthy services cannot pass', async () => {
  const responses = ['abc\n', '<title>DevStride</title><script src="/assets/app.js">', {status:'ok'}, {status:'ok'}];
  const check = (...values) => liveMatches('abc', async () => values.shift());
  assert.equal(await check(...responses), true);
  for (const i of [0, 1, 2, 3]) {
    assert.equal(await check(...responses.with(i, i < 2 ? 'old' : {status:'failed'})), false);
  }
});
