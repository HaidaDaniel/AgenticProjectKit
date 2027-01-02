#!/usr/bin/env node
/**
 * Проверка согласованности work result, task gate и done после запроса правок.
 * Запуск на Linux с Node.js 22.22.1+ и Git из корня собранного APK
 *   node apk-review-regression.mjs ./dist/cli/index.js
 * Из проекта с установленным APK
 *   node apk-review-regression.mjs ./node_modules/agentic-project-kit/dist/cli/index.js
 * 0 = пройдены четыре сценария, 1 = расхождение, 2 = ошибка стенда.
 * Передавайте путь к доверенному CLI. Создаются четыре временных Git-репозитория
 * без remote и две синтетические роли. Модели и сервисы не вызываются.
 * Гипотеза для v0.6.15. Самопроверка допустима, пока нет явного запроса
 * исправлений по текущему кандидату. Такой запрос должен вести к fix.
 */
import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'

function probe(cli, required, scenario = required ? 'invariant' : 'self-check') {
  const tagged = scenario === 'review-independent'
  const moving = scenario === 'prepared'
  const unsupported = new Error('review-independent tag unsupported')
  const root = mkdtempSync(join(tmpdir(), 'apk-review-probe-'))
  let cwd = join(root, 'demo')
  const env = { PATH: process.env.PATH, HOME: root, LANG: 'C', GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null', GIT_TERMINAL_PROMPT: '0' }
  const run = (cmd, args, allowed = [0]) => {
    const r = spawnSync(cmd, args, { cwd, env, encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 })
    if (r.error) throw r.error
    if (tagged && cmd === process.execPath && r.status === 1
      && /(?:unknown|unsupported|unrecognized) (?:task )?tag[ :"'=]+review-independent\b|\breview-independent\b (?:is )?not supported/i.test(r.stderr + '\n' + r.stdout)) {
      throw unsupported
    }
    if (!allowed.includes(r.status)) throw Error([cmd, ...args, r.status, r.stderr, r.stdout].join(' '))
    return r
  }
  const git = (...a) => run('git', a).stdout.trim()
  const apk = (...a) => run(process.execPath, [cli, ...a]).stdout
  const json = (...a) => {
    const r = run(process.execPath, [cli, ...a, '--json'], [0, 1])
    try { return JSON.parse(r.stdout) }
    catch { throw Error([a.join(' '), r.status, r.stderr, r.stdout].join(' ')) }
  }
  const write = (name, data) => writeFileSync(join(cwd, name), data)
  const id = '0001'
  const card = '.tasks/0001-verify-output.md'
  try {
    for (const dir of ['.tasks', '.agentic', 'docs']) mkdirSync(join(cwd, dir), { recursive: true })
    write('.agentic/config.json', JSON.stringify({ schemaVersion: 2, projectName: 'review-probe',
      defaultMode: 'mvp', documentationProfile: 'minimal', agentStyle: 'normal',
      taskDirectory: '.tasks', docsDirectory: 'docs' }) + '\n')
    write('.gitignore', '.agentic/*\n!.agentic/config.json\n.tasks/.apk.lock\n')
    write('AGENTS.md', 'Isolated test fixture.\n')
    write('docs/note.md', 'The output must be hello.\n')
    write(card, `# Task 0001 - Verify output

State: todo
Owner: none
Mode: product
Lane: implementation
Type: test
Scope: check
Risk: medium
Parallel: true
Depends on: none
Tags: INTERACTIVE${tagged ? ',review-independent' : required ? ',invariant' : ''}

## Goal

Check the output contract.

## Context files

- docs/note.md

## Files allowed to edit

- sample.txt

## Files forbidden to edit

- docs/**
- .tasks/**
- .agentic/**

## Steps

1. Create sample.txt and check its contents.

## Acceptance criteria

- The file exists.
- The only line is hello.

## Verification

- \`{"id":"proof","type":"automated","required":true,"environment":"local","profile":"report","command":"grep -qx hello sample.txt"}\`

## Documentation updates

- None

## Notes

- Synthetic test only.
`)
    git('init', '-q', '-b', 'stage')
    git('config', 'user.name', 'Test fixture')
    git('config', 'user.email', 'fixture@example.invalid')
    git('add', '.')
    git('commit', '-qm', 'Initialize fixture')
    const version = apk('--version').trim()
    for (const actor of ['writer', 'inspector']) {
      apk('agent', 'register', '--id', actor, '--platform', 'codex', '--model', 'mock-' + actor)
    }
    const issue = (role, actor) => json('work', id, '--owner', actor, '--target', 'codex', '--role', role).runId
    const submit = (role, actor, runId, status, ...extra) => json('work', 'result', id, '--owner', actor,
      '--run-id', runId, '--role', role, '--status', status, ...extra)
    const impl = issue('implement', 'writer')
    write('sample.txt', 'hello\n')
    git('add', 'sample.txt')
    git('commit', '-qm', 'Fixture candidate')
    const sha = git('rev-parse', 'HEAD')
    assert.equal(submit('implement', 'writer', impl, 'completed').result.status, 'completed')
    apk('task', 'verify', id, '--owner', 'writer', '--profile', 'all')
    const before = json('task', 'gate', id)
    if (tagged) {
      const policy = before.policy?.requirements
      const trigger = Array.isArray(policy?.assuranceTriggers) && policy.assuranceTriggers.some(t =>
        t.id === 'review-independent' && t.raisesTo === 'independent')
      if (policy?.independentReview !== true || policy.reviewLevel !== 'independent' || !trigger) {
        return { version, scenario, ok: false, reason: 'review-independent floor or trigger missing' }
      }
      const pending = run(process.execPath, [cli, 'done', id, '--owner', 'writer'], [0, 1])
      if (before.verification[0]?.result !== 'pass' || before.verification[0].freshness !== 'current'
        || before.reviewVerdict !== null || before.passed !== false || before.nextRole !== 'review'
        || pending.status !== 1 || !/^State: doing$/m.test(readFileSync(join(cwd, card), 'utf8'))) {
        return { version, scenario, ok: false, reason: 'Missing verdict must require review and refuse done' }
      }
    }
    assert.equal(before.policy.requirements.independentReview, required)
    assert.equal(before.passed, !required)
    const reviewer = issue('review', 'inspector')
    const result = submit('review', 'inspector', reviewer, 'changes_requested',
      '--finding', 'Add an exact line count check', '--reason', 'The check also allows extra lines')
    assert.equal(result.evidence.result, 'changes_requested')
    assert.equal(result.evidence.gateEligible, true)
    const after = json('task', 'gate', id)
    assert.equal(after.protocol, 'apk-task-gate-v1')
    for (const key of ['headSha', 'candidateId', 'baselineId', 'worktreeId']) {
      assert.ok(after.subject[key], key)
      assert.equal(after.subject[key], result.evidence.subject[key], key)
    }
    assert.equal(after.subject.headSha, sha)
    assert.equal(after.verification[0].freshness, 'current')
    assert.equal(after.verification[0].result, 'pass')
    if (moving) {
      const source = cwd
      apk('release', id, '--owner', 'writer')
      const prepared = json('workspaces', 'prepare', '--task', id, '--owner', 'writer')
      assert.equal(prepared.claimed, true)
      cwd = realpathSync(prepared.checkoutPath)
      assert.ok(cwd.startsWith(realpathSync(source) + sep))
      assert.equal(git('rev-parse', 'HEAD'), sha)
      apk('task', 'verify', id, '--owner', 'writer', '--profile', 'all')
      const moved = json('task', 'gate', id)
      const done = run(process.execPath, [cli, 'done', id, '--owner', 'writer'], [0, 1])
      const state = readFileSync(join(cwd, card), 'utf8').match(/^State: (\S+)/m)?.[1]
      const ok = result.nextRole === 'fix' && after.passed === false && after.nextRole === 'fix'
        && after.reviewVerdict === 'changes_requested' && moved.subject.headSha === sha
        && moved.protocol === 'apk-task-gate-v1' && typeof moved.subject.baselineId === 'string'
        && moved.subject.baselineId !== after.subject.baselineId && moved.review.freshness === 'stale'
        && moved.policy.requirements.independentReview === false
        && moved.verification[0]?.freshness === 'current' && moved.verification[0].result === 'pass'
        && moved.passed === false && moved.nextRole === 'review' && moved.reviewVerdict === 'changes_requested'
        && moved.review.evidenceId === result.evidence.id && done.status === 1 && state === 'doing'
      return { version, scenario, policy: moved.policy.requirements.assurance, before: before.passed,
        resultNext: result.nextRole, gatePass: moved.passed, gateNext: moved.nextRole,
        gateVerdict: moved.reviewVerdict, doneExit: done.status, state, ok }
    }
    const done = run(process.execPath, [cli, 'done', id, '--owner', 'writer'], [0, 1])
    const state = readFileSync(join(cwd, card), 'utf8').match(/^State: (\S+)/m)?.[1]
    const ok = result.nextRole === 'fix' && after.passed === false && after.nextRole === 'fix'
      && after.reviewVerdict === 'changes_requested' && done.status !== 0 && state === 'review'
    return { version, scenario, policy: before.policy.requirements.assurance, before: before.passed,
      resultNext: result.nextRole, gatePass: after.passed, gateNext: after.nextRole,
      gateVerdict: after.reviewVerdict, doneExit: done.status, state, ok }
  } catch (error) {
    if (error !== unsupported) throw error
    return { scenario, ok: false, reason: unsupported.message }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

try {
  const cli = realpathSync(process.argv[2] ?? './dist/cli/index.js')
  const results = [probe(cli, false), probe(cli, true),
    probe(cli, true, 'review-independent'), probe(cli, false, 'prepared')]
  console.table(results)
  if (results.some(r => !r.ok)) process.exitCode = 1
} catch (e) {
  console.error(e)
  process.exitCode = 2
}
