// Windows publisher. Uses Git Credential Manager and public read-only HTTP checks.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { setTimeout as sleep } from 'node:timers/promises';

const repo = 'kaustubh369-web/DevStride';
const remote = 'https://github.com/' + repo + '.git';
const site = 'https://devstride.hostless.app';
const branch = 'desktop-checks';
const marker = 'frontend/public/devstride-release.txt';
const head = () => git('rev-parse', 'HEAD');
const cleanIndex = () => git('diff', '--cached', '--name-only') === '';

function runGit(args, env = process.env) {
  return execFileSync('git', args, {
    env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 16 * 1024 * 1024,
  }).trimEnd();
}
const git = (...args) => runGit(args);
function requireSafe(ok, message) {
  if (!ok) throw new Error(message);
}

export function checkFile(name, content) {
  const privatePath = /(^|\/)(\.env[^/]*|\.local|Personal|outbox|\.github|\.gitmodules|\.npmrc|\.netrc|id_rsa|id_ed25519|credentials[^/]*|secrets?[^/]*|docs\/media|START-HERE\.txt)(\/|$)|\.private\.|\.(pem|key|p12|pfx|sql|dump|bak|zip|db|sqlite\d*|log|csv|xlsx?)$/i;
  requireSafe(name === '.env.example' || !privatePath.test(name), 'Review protected path separately: ' + name);
  requireSafe(!/[\x00-\x1f]/.test(name) && content.length <= 2_000_000, 'Review unusual or large file: ' + name);
  if (content.includes('\0')) {
    requireSafe(/\.(png|webp|jpg|jpeg|ico|woff2)$/i.test(name), 'Review binary separately: ' + name);
  }
  const secret = /-----BEGIN (?:\w+ )*PRIVATE KEY-----|(?:gh[pousr]_|github_pat_|xkeysib-|sk-proj-)[a-zA-Z0-9_-]{16,}|postgres(?:ql)?(?:\+psycopg)?:\/\/[^\s:/]+:[^$\s{<@]+@|(?:api_key|secret_key|password|auth_token)\s*[:=]\s*["'][^"'\s]{16,}["']/i;
  requireSafe(!secret.test(content), 'Possible credential in ' + name + '. Remove it before publishing.');
}

// Build a separate index so preview and cancellation leave existing staging untouched.
function preview() {
  const temp = mkdtempSync(join(tmpdir(), 'stride-index-'));
  try {
    const env = { ...process.env, GIT_INDEX_FILE: join(temp, 'index') };
    const stage = (...args) => runGit(args, env);
    stage('read-tree', 'HEAD');
    stage('add', '--all');
    const paths = stage('diff', '--cached', '--no-renames', '--name-only', '--diff-filter=ACMT', '-z');
    for (const name of paths.split('\0').filter(Boolean)) {
      requireSafe(stage('ls-files', '--stage', '--', name).startsWith('100'), 'Unsupported link or submodule: ' + name);
      checkFile(name, stage('show', ':' + name));
    }
    const summary = stage('diff', '--cached', '--name-status', '--no-renames');
    if (summary) {
      const names = stage('diff', '--cached', '--name-only', '--no-renames', '-z').split('\0');
      requireSafe(!names.some(n => /^\.github\//i.test(n) || n === marker), 'Workflow or release file edited. Review separately.');
      stage('diff', '--cached', '--check');
      console.log('\nFiles to publish (A added, M modified, D deleted)\n' + summary);
      return stage('write-tree');
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

async function get(url, json = false) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: 'error', cache: 'no-store' });
  requireSafe(response.ok, 'HTTP ' + response.status + ' at ' + url);
  return json ? response.json() : response.text();
}

export function matchingRun(runs, sha) {
  return runs.find(r => r.head_branch === branch && r.event === 'push' &&
    r.head_sha === sha && r.path === '.github/workflows/ci.yml');
}

async function waitForTests(sha) {
  console.log('\nGitHub is testing ' + sha.slice(0, 8) + '. This may take several minutes.');
  const url = 'https://api.github.com/repos/' + repo + '/actions/workflows/ci.yml/runs?event=push&branch=' + branch + '&head_sha=' + sha;
  let last;
  for (let i = 0; i < 40; i++) {
    if (i) await sleep(30000);
    const data = await get(url, true);
    const run = matchingRun(data.workflow_runs, sha);
    if (!run) continue;
    if (last !== run.status) console.log(run.status, run.html_url);
    last = run.status;
    if (run.status !== 'completed') continue;
    requireSafe(run.conclusion === 'success', 'Checks ended with ' + run.conclusion + '. Main was not updated. Fix and retry.');
    return;
  }
  throw new Error('Checks still pending. Main was not updated. Run the button again later.');
}

export async function liveMatches(id, read = get) {
  const stamp = await read(site + '/devstride-release.txt?v=' + id);
  if (stamp.trim() !== id) return false;
  const home = await read(site + '/?release=' + id);
  return home.includes('DevStride') && home.includes('/assets/') &&
    (await read(site + '/api/live', true)).status === 'ok' &&
    (await read(site + '/api/health', true)).status === 'ok';
}

async function verify(sha) {
  const id = git('show', sha + ':' + marker);
  requireSafe(/^[a-f0-9-]{36}$/.test(id), 'Invalid release marker.');
  console.log('Checking Hostless for ' + sha.slice(0, 8) + ' at ' + site);
  for (let i = 0; i < 40; i++) {
    if (i) await sleep(15000);
    try {
      if (await liveMatches(id)) {
        console.log('LIVE - release, homepage, API and database verified. ' + site);
        return;
      }
    } catch (error) {
      console.log(error.message);
    }
    if (i % 4 === 0) console.log('Waiting for Hostless to finish building...');
  }
  throw new Error('GitHub main updated. Live release unconfirmed. Check https://hostless.cloud/apps/devstride/deployments');
}

async function publish(mode) {
  requireSafe([undefined, '--verify', '--check'].includes(mode), 'Use --check or --verify, or double-click the button.');
  requireSafe(git('branch', '--show-current') === 'main' && !git('rev-parse', '--show-prefix'), 'Open the project root on main.');
  for (const args of [[], ['--push']]) {
    requireSafe(git('remote', 'get-url', '--all', ...args, 'origin') === remote, 'Unexpected GitHub remote. Stopping.');
  }
  for (const op of ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply']) {
    requireSafe(!existsSync(git('rev-parse', '--git-path', op)), 'Finish the Git operation in VS Code first.');
  }
  git('fetch', '--no-tags', 'origin', 'main');
  const base = git('rev-parse', 'origin/main');
  if (mode === '--verify') return verify(base);
  const before = head();
  if (before !== base) {
    const pending = git('config', '--local', '--default', 'none', '--get', 'devstride.pending');
    requireSafe(pending === before &&
      git('merge-base', before, base) === base, 'GitHub or local history changed. Reconcile main in VS Code first.');
    console.log('Unpublished local commit: ' + before);
  }
  requireSafe(cleanIndex(), 'Unstage your files in VS Code before publishing.');
  const tree = preview();
  if (!tree && before === base) return console.log('No changes to publish. GitHub main is up to date.');
  if (mode === '--check') return console.log('Preview complete. Nothing sent.');
  console.log('\nBoth the test branch and main are public. A release marker is added automatically.');
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  let answer;
  try {
    answer = await prompt.question('Type PUBLISH to test and deploy, or press Enter to cancel: ');
  } finally {
    prompt.close();
  }
  if (answer.trim() !== 'PUBLISH') return console.log('Cancelled. Nothing sent.');
  requireSafe(head() === before && cleanIndex() && git('branch', '--show-current') === 'main', 'Git state changed. Retry.');
  if (tree) {
    // Stage exactly the reviewed snapshot. New edits stay on disk and stop the push.
    git('read-tree', tree);
    writeFileSync(marker, randomUUID() + '\n');
    git('add', '--', marker);
    const subject = git('diff', '--cached', '--diff-filter=A', '--name-only', '--', 'Publish-DevStride.cmd')
      ? 'Connect desktop publishing to tested GitHub and Hostless releases'
      : 'Publish DevStride desktop update ' + new Date().toISOString().slice(0, 10);
    git('commit', '-m', subject);
    git('config', '--local', 'devstride.pending', head());
  }
  const sha = head();
  const unchanged = () => requireSafe(head() === sha && git('branch', '--show-current') === 'main' &&
    !git('status', '--porcelain'), 'Local files changed. Run the button again to include the new changes.');
  execFileSync(process.execPath, ['--test', 'tools/windows/publish.test.mjs'], { stdio: 'inherit' });
  unchanged();
  git('push', 'origin', sha + ':refs/heads/' + branch);
  await waitForTests(sha);
  unchanged();
  git('fetch', '--no-tags', 'origin', 'main');
  requireSafe(git('rev-parse', 'origin/main') === base, 'GitHub main moved during tests. Reconcile before publishing.');
  git('push', 'origin', sha + ':refs/heads/main');
  console.log('GitHub main updated: ' + sha);
  await verify(sha);
}

if (import.meta.main) {
  publish(process.argv[2]).catch(error => {
    console.error('\n' + error.message);
    process.exitCode = 1;
  });
}
