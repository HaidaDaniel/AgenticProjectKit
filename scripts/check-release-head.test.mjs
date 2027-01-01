import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { preflightReleaseHead, checkHostedReleaseProof, PREFLIGHT_PROTOCOL, PROOF_PROTOCOL } from "./check-release-head.mjs";

const script = fileURLToPath(new URL("./check-release-head.mjs", import.meta.url));
const SHA = "a".repeat(40);
const MERGE = "b".repeat(40);
const REPO = "HaidaDaniel/AgenticProjectKit";
const BRANCH = "release/v0.6.12";
const basePreflight = {
  expectedRef: BRANCH, expectedSha: SHA, repository: REPO, selector: BRANCH,
  headRepository: REPO, headRef: BRANCH, headSha: SHA, event: "pull_request",
};
const baseProof = () => ({
  expected: { sha: SHA, branch: BRANCH, repository: REPO, mergeSha: MERGE },
  selector: { value: BRANCH, accessible: true },
  run: { id: 52734602816, attempt: 3, event: "pull_request", repository: REPO, headRepository: REPO, headRef: BRANCH, headSha: SHA, mergeSha: MERGE },
  jobs: [
    { name: "Clean-checkout quality", id: 11, runId: 52734602816, attempt: 1, status: "completed", conclusion: "success", checkoutSha: MERGE, event: "pull_request" },
    { name: "Exact release candidate Quality", id: 12, runId: 52734602816, attempt: 3, status: "completed", conclusion: "success", checkoutSha: SHA, event: "pull_request" },
  ],
});

test("0613-0477 preflight accepts correct selection and rejects unset, wrong, inaccessible and stale inputs", () => {
  const good = preflightReleaseHead(basePreflight);
  assert.equal(good.protocol, PREFLIGHT_PROTOCOL);
  assert.equal(good.ok, true);
  assert.equal(good.state, "selected");
  assert.equal(good.authority, "none");
  assert.equal(good.localPreview, true);
  assert.equal(good.hostedProof, false);
  assert.deepEqual(good.reasons, []);
  for (const [patch, code] of [
    [{ selector: "" }, "selector-unset"],
    [{ selector: "release/v0.6.11" }, "selector-mismatch"],
    [{ selectorAccessible: false }, "selector-inaccessible"],
    [{ headRepository: "someone/fork" }, "forked-head"],
    [{ headRef: "feature/other" }, "head-ref-mismatch"],
    [{ headSha: "c".repeat(40) }, "stale-head-sha"],
    [{ expectedSha: "not-a-sha" }, "expected-sha-invalid"],
    [{ event: "push" }, "event-not-pull-request"],
  ]) {
    const result = preflightReleaseHead({ ...basePreflight, ...patch });
    assert.equal(result.ok, false, JSON.stringify(patch));
    assert.ok(result.reasons.some((reason) => reason.code === code), `${code}: ${JSON.stringify(result.reasons)}`);
    assert.equal(result.authority, "none");
    assert.equal(result.hostedProof, false);
    assert.ok(result.action.length > 0);
  }
});

test("0613-0477 proof check rejects PR17 skipped exact jobs, merge-only, failed, canceled and forked or stale attempts", () => {
  for (const attempt of [1, 2]) {
    const proof = baseProof();
    proof.run.attempt = attempt;
    proof.jobs[1].attempt = attempt;
    proof.jobs[1].status = "completed";
    proof.jobs[1].conclusion = "skipped";
    proof.jobs[1].checkoutSha = null;
    const result = checkHostedReleaseProof(proof);
    assert.equal(result.protocol, PROOF_PROTOCOL);
    assert.equal(result.accepted, false);
    assert.equal(result.hostedProof, false);
    assert.equal(result.authority, "none");
    assert.ok(result.reasons.some((reason) => reason.code === "exact-job-skipped"), JSON.stringify(result.reasons));
    assert.equal(result.observations.newAttempt, true);
  }
  const mergeOnly = baseProof();
  mergeOnly.jobs = [mergeOnly.jobs[0]];
  assert.ok(checkHostedReleaseProof(mergeOnly).reasons.some((reason) => reason.code === "merge-only-job"));
  const failed = baseProof();
  failed.jobs[1].conclusion = "failure";
  assert.ok(checkHostedReleaseProof(failed).reasons.some((reason) => reason.code === "exact-job-failed"));
  const canceled = baseProof();
  canceled.jobs[1].status = "completed";
  canceled.jobs[1].conclusion = "cancelled";
  assert.ok(checkHostedReleaseProof(canceled).reasons.some((reason) => reason.code === "exact-job-canceled"));
  const fork = baseProof();
  fork.run.headRepository = "someone/fork";
  assert.ok(checkHostedReleaseProof(fork).reasons.some((reason) => reason.code === "forked-head"));
  const stale = baseProof();
  stale.run.headSha = "c".repeat(40);
  assert.ok(checkHostedReleaseProof(stale).reasons.some((reason) => reason.code === "stale-head-sha"));
  const staleCheckout = baseProof();
  staleCheckout.jobs[1].checkoutSha = "c".repeat(40);
  assert.ok(checkHostedReleaseProof(staleCheckout).reasons.some((reason) => reason.code === "exact-checkout-mismatch"));
  const wrongSelector = baseProof();
  wrongSelector.selector.value = "release/v0.6.11";
  assert.ok(checkHostedReleaseProof(wrongSelector).reasons.some((reason) => reason.code === "selector-mismatch"));
  const unset = baseProof();
  unset.selector.value = "";
  assert.ok(checkHostedReleaseProof(unset).reasons.some((reason) => reason.code === "selector-unset"));
  const inaccessible = baseProof();
  inaccessible.selector.accessible = false;
  assert.ok(checkHostedReleaseProof(inaccessible).reasons.some((reason) => reason.code === "selector-inaccessible"));
  const exactOldAttempt = baseProof();
  exactOldAttempt.jobs[1].attempt = 1;
  assert.ok(checkHostedReleaseProof(exactOldAttempt).reasons.some((reason) => reason.code === "exact-attempt-mismatch"));
  const push = baseProof();
  push.run.event = "push";
  assert.ok(checkHostedReleaseProof(push).reasons.some((reason) => reason.code === "event-not-pull-request"));
});

test("0613-0477 proof check accepts a successful retry on the same payload and distinguishes reused jobs", () => {
  const reused = checkHostedReleaseProof(baseProof());
  assert.equal(reused.accepted, true, JSON.stringify(reused.reasons));
  assert.equal(reused.hostedProof, true);
  assert.equal(reused.authority, "none");
  assert.equal(reused.observations.reusedSuccessfulJob, true);
  assert.equal(reused.observations.newAttempt, true);
  assert.equal(reused.observations.exactJob.attempt, 3);
  assert.equal(reused.observations.cleanCheckoutJob.attempt, 1);

  const fresh = baseProof();
  fresh.jobs[0].attempt = 3;
  const freshResult = checkHostedReleaseProof(fresh);
  assert.equal(freshResult.accepted, true, JSON.stringify(freshResult.reasons));
  assert.equal(freshResult.observations.reusedSuccessfulJob, false);

  const changedPayload = baseProof();
  changedPayload.jobs[0].checkoutSha = "d".repeat(40);
  const changedResult = checkHostedReleaseProof(changedPayload);
  assert.equal(changedResult.accepted, false);
  assert.ok(changedResult.reasons.some((reason) => reason.code === "reused-job-payload-changed"));
});

test("0613-0477 CLI is read-only, prints JSON and never grants hosted proof from local preview", () => {
  const directory = mkdtempSync(join(tmpdir(), "apk-release-head-"));
  try {
    const preflightArgs = [
      script, "--expected-ref", BRANCH, "--expected-sha", SHA, "--repository", REPO,
      "--selector", BRANCH, "--head-repository", REPO, "--head-ref", BRANCH, "--head-sha", SHA,
    ];
    const good = spawnSync(process.execPath, preflightArgs, { encoding: "utf8" });
    assert.equal(good.status, 0, good.stderr);
    const parsed = JSON.parse(good.stdout);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.authority, "none");
    assert.equal(parsed.hostedProof, false);
    const wrongArgs = preflightArgs.map((value, index) => index === 8 ? "release/v0.6.11" : value);
    const wrong = spawnSync(process.execPath, wrongArgs, { encoding: "utf8" });
    assert.equal(wrong.status, 1);
    assert.equal(JSON.parse(wrong.stdout).ok, false);
    const proofPath = join(directory, "proof.json");
    writeFileSync(proofPath, JSON.stringify(baseProof()));
    const accepted = spawnSync(process.execPath, [script, "--proof", proofPath], { encoding: "utf8" });
    assert.equal(accepted.status, 0, accepted.stderr);
    assert.equal(JSON.parse(accepted.stdout).accepted, true);
    const skipped = baseProof();
    skipped.jobs[1].conclusion = "skipped";
    writeFileSync(proofPath, JSON.stringify(skipped));
    const rejected = spawnSync(process.execPath, [script, "--proof", proofPath], { encoding: "utf8" });
    assert.equal(rejected.status, 1);
    assert.equal(JSON.parse(rejected.stdout).accepted, false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("0613-0489 proof check refuses missing expected SHA branch and repository instead of deriving them from observations", () => {
  const observedOnly = baseProof();
  delete observedOnly.expected;
  observedOnly.headSha = SHA;
  observedOnly.repository = REPO;
  observedOnly.headRef = "evil";
  observedOnly.selector = { value: "other", accessible: true };
  const missing = checkHostedReleaseProof(observedOnly);
  assert.equal(missing.protocol, PROOF_PROTOCOL);
  assert.equal(missing.accepted, false);
  assert.equal(missing.state, "rejected");
  assert.equal(missing.hostedProof, false);
  assert.equal(missing.authority, "none");
  for (const code of ["expected-sha-missing", "expected-branch-missing", "expected-repository-missing"]) {
    assert.ok(missing.reasons.some((reason) => reason.code === code), `${code}: ${JSON.stringify(missing.reasons)}`);
  }

  const missingSha = baseProof();
  delete missingSha.expected.sha;
  missingSha.headSha = SHA;
  const missingShaResult = checkHostedReleaseProof(missingSha);
  assert.equal(missingShaResult.accepted, false);
  assert.ok(missingShaResult.reasons.some((reason) => reason.code === "expected-sha-missing"));

  const missingBranch = baseProof();
  delete missingBranch.expected.branch;
  const missingBranchResult = checkHostedReleaseProof(missingBranch);
  assert.equal(missingBranchResult.accepted, false);
  assert.ok(missingBranchResult.reasons.some((reason) => reason.code === "expected-branch-missing"));

  const missingRepository = baseProof();
  delete missingRepository.expected.repository;
  missingRepository.repository = REPO;
  const missingRepositoryResult = checkHostedReleaseProof(missingRepository);
  assert.equal(missingRepositoryResult.accepted, false);
  assert.ok(missingRepositoryResult.reasons.some((reason) => reason.code === "expected-repository-missing"));

  const invalidSha = baseProof();
  invalidSha.expected.sha = "not-a-sha";
  const invalidShaResult = checkHostedReleaseProof(invalidSha);
  assert.equal(invalidShaResult.accepted, false);
  assert.ok(invalidShaResult.reasons.some((reason) => reason.code === "expected-sha-invalid"));
  assert.equal(invalidShaResult.reasons.some((reason) => reason.code === "expected-sha-missing"), false);

  for (const [mutate, code] of [
    [(proof) => { proof.selector.value = "other"; }, "selector-mismatch"],
    [(proof) => { proof.run.headRef = "evil"; }, "head-ref-mismatch"],
    [(proof) => { proof.jobs[1].headRef = "evil"; }, "exact-head-ref-mismatch"],
    [(proof) => { proof.run.repository = "someone/other"; }, "repository-mismatch"],
  ]) {
    const proof = baseProof();
    mutate(proof);
    const result = checkHostedReleaseProof(proof);
    assert.equal(result.accepted, false, code);
    assert.equal(result.hostedProof, false, code);
    assert.ok(result.reasons.some((reason) => reason.code === code), `${code}: ${JSON.stringify(result.reasons)}`);
  }

  const retry = checkHostedReleaseProof(baseProof());
  assert.equal(retry.accepted, true, JSON.stringify(retry.reasons));
  assert.equal(retry.hostedProof, true);
});

test("0613-0489 CLI proof check rejects missing expectations with nonzero exit and keeps the valid retry passing", () => {
  const directory = mkdtempSync(join(tmpdir(), "apk-release-head-0489-"));
  try {
    const proofPath = join(directory, "proof.json");
    const observedOnly = baseProof();
    delete observedOnly.expected;
    observedOnly.headSha = SHA;
    observedOnly.repository = REPO;
    observedOnly.headRef = "evil";
    observedOnly.selector = { value: "other", accessible: true };
    writeFileSync(proofPath, JSON.stringify(observedOnly));
    const missing = spawnSync(process.execPath, [script, "--proof", proofPath], { encoding: "utf8" });
    assert.equal(missing.status, 1, missing.stderr);
    const missingJson = JSON.parse(missing.stdout);
    assert.equal(missingJson.accepted, false);
    assert.equal(missingJson.hostedProof, false);
    assert.equal(missingJson.authority, "none");
    assert.ok(missingJson.reasons.some((reason) => reason.code === "expected-sha-missing"));
    assert.ok(missingJson.reasons.some((reason) => reason.code === "expected-branch-missing"));
    assert.ok(missingJson.reasons.some((reason) => reason.code === "expected-repository-missing"));

    writeFileSync(proofPath, JSON.stringify(baseProof()));
    const accepted = spawnSync(process.execPath, [script, "--proof", proofPath], { encoding: "utf8" });
    assert.equal(accepted.status, 0, accepted.stderr);
    const acceptedJson = JSON.parse(accepted.stdout);
    assert.equal(acceptedJson.accepted, true);
    assert.equal(acceptedJson.hostedProof, true);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("0613-0501 proof check requires merge payload, checkout, run id and event evidence for both jobs", () => {
  const firstAttempt = () => {
    const proof = baseProof();
    proof.run.attempt = 1;
    proof.jobs[1].attempt = 1;
    return proof;
  };
  const OTHER = "c".repeat(40);
  for (const make of [firstAttempt, baseProof]) {
    const valid = checkHostedReleaseProof(make());
    assert.equal(valid.accepted, true, JSON.stringify(valid.reasons));
    for (const [label, mutate, code] of [
      ["no expected merge", (p) => { delete p.expected.mergeSha; }, "expected-merge-sha-invalid"],
      ["top-level merge is not an expectation", (p) => { delete p.expected.mergeSha; p.mergeSha = MERGE; }, "expected-merge-sha-invalid"],
      ["no observed merge", (p) => { delete p.run.mergeSha; }, "merge-payload-unproven"],
      ["short observed merge", (p) => { p.run.mergeSha = MERGE.slice(0, 12); p.jobs[0].checkoutSha = MERGE.slice(0, 12); }, "merge-payload-unproven"],
      ["consistent but unexpected merge", (p) => { p.run.mergeSha = OTHER; p.jobs[0].checkoutSha = OTHER; }, "merge-payload-mismatch"],
      ["no clean checkout", (p) => { delete p.jobs[0].checkoutSha; }, "clean-checkout-sha-missing"],
      ["clean head is not checkout", (p) => { delete p.jobs[0].checkoutSha; p.jobs[0].headSha = MERGE; }, "clean-checkout-sha-missing"],
      ["wrong clean checkout", (p) => { p.jobs[0].checkoutSha = OTHER; }, "clean-checkout-sha-mismatch"],
      ["exact head is not checkout", (p) => { delete p.jobs[1].checkoutSha; p.jobs[1].headSha = SHA; }, "exact-checkout-mismatch"],
      ["no clean run id", (p) => { delete p.jobs[0].runId; }, "ordinary-run-id-missing"],
      ["no exact run id", (p) => { p.jobs[1].runId = null; }, "exact-run-id-missing"],
      ["other run", (p) => { p.jobs[0].runId = 1; }, "job-run-mismatch"],
      ["no clean event", (p) => { delete p.jobs[0].event; }, "ordinary-event-mismatch"],
      ["no exact event", (p) => { delete p.jobs[1].event; }, "exact-event-mismatch"],
    ]) {
      const proof = make();
      mutate(proof);
      const result = checkHostedReleaseProof(proof);
      assert.equal(result.accepted, false, label);
      assert.equal(result.hostedProof, false, label);
      assert.ok(result.reasons.some((reason) => reason.code === code), `${label}: ${JSON.stringify(result.reasons)}`);
    }
  }
});

test("0503 hosted proof requires the designated jobs, distinct IDs and positive attempts", () => {
  const proof = baseProof();
  proof.jobs[0].id = "11";
  proof.jobs[0].role = "ordinary";
  proof.jobs[1].role = "exact";
  assert.equal(checkHostedReleaseProof(proof).accepted, true);
  for (const [index, patch] of [
    [1, { name: "Non-exact release candidate diagnostics" }],
    [0, { name: "Clean-checkout quality (preview)" }],
    [1, { name: "Exact release candidate Quality " }],
    [1, { name: undefined, role: "exact" }],
    [0, { role: "exact" }], [1, { role: "ordinary" }],
    [1, { id: 11 }], [0, { id: "12" }],
    [1, { jobName: "Other" }], [0, { run_attempt: 0 }],
    [1, { run_id: 2 }], [0, { checkout_sha: SHA }],
  ]) {
    const sample = structuredClone(proof);
    Object.assign(sample.jobs[index], patch);
    const result = checkHostedReleaseProof(sample);
    assert.equal(result.accepted, false, JSON.stringify(patch));
    assert.equal(result.hostedProof, false);
  }
  for (const index of [0, 1]) {
    for (const id of [undefined, null, "", "0", "01", 0, -1, 1.5, {}, Number.MAX_SAFE_INTEGER + 1]) {
      const sample = baseProof();
      sample.jobs[index].id = id;
      assert.equal(checkHostedReleaseProof(sample).accepted, false, String(id));
    }
    for (const attempt of [0, -1, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
      const sample = baseProof();
      sample.jobs[index].attempt = attempt;
      assert.equal(checkHostedReleaseProof(sample).accepted, false);
    }
  }
  const samePayload = baseProof();
  samePayload.run.mergeSha = samePayload.expected.mergeSha = SHA;
  samePayload.jobs = [{ ...samePayload.jobs[1], role: "ordinary" }];
  assert.equal(checkHostedReleaseProof(samePayload).accepted, false);
  assert.equal(preflightReleaseHead({ ...basePreflight, selector: BRANCH + " " }).ok, false);
  for (const patch of [
    { selector: BRANCH + " " }, { selectorAccessible: false },
    { selector: undefined, variable: { value: BRANCH, accessible: false } },
    { selector: undefined, APK_RELEASE_CANDIDATE_BRANCH: { value: BRANCH, accessible: false } },
    { run: { ...proof.run, run_attempt: 0 } },
    { run: { ...proof.run, head_ref: "other" } },
    { run: { ...proof.run, head_repository: "other/fork" } },
    { expectedRepository: "other/fork" },
    { jobs: [...proof.jobs, { id: 32, name: "other", jobName: proof.jobs[1].name, conclusion: "failure" }] },
  ]) assert.equal(checkHostedReleaseProof({ ...proof, ...patch }).accepted, false);
});

test("0503 CLI refuses unrelated jobs and duplicate or missing identifiers", () => {
  for (const patch of [{ name: "Non-exact release candidate diagnostics" }, { id: "11" }, { id: undefined }]) {
    const sample = baseProof();
    Object.assign(sample.jobs[1], patch);
    const result = spawnSync(process.execPath, [script, "--proof", "-"], { input: JSON.stringify(sample), encoding: "utf8" });
    assert.equal(result.status, 1, result.stdout);
    assert.equal(JSON.parse(result.stdout).hostedProof, false);
  }
});
