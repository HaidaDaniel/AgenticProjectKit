#!/usr/bin/env node
// Read-only release-head preflight and hosted proof check. Never fetches,
// mutates selectors, publishes refs or grants hosted proof from local data.
import { readFileSync } from "node:fs";

export const PREFLIGHT_PROTOCOL = "apk-release-head-preflight-v1";
export const PROOF_PROTOCOL = "apk-release-proof-check-v1";

const SHA = /^[0-9a-f]{40}$/;

function branch(value) {
  return typeof value === "string" ? value.trim().replace(/^refs\/heads\//, "") : "";
}

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function preflightReleaseHead(input = {}) {
  const expected = {
    ref: branch(input.expectedRef ?? input.expectedBranch ?? input.expected?.ref ?? input.expected?.branch),
    sha: text(input.expectedSha ?? input.expected?.sha),
    repository: text(input.repository ?? input.expected?.repository),
  };
  const observed = {
    selector: selectorValue(input.selector ?? input.variable ?? input.APK_RELEASE_CANDIDATE_BRANCH),
    selectorAccessible: selectorReadable(input),
    repository: text(input.repository ?? input.expected?.repository),
    headRepository: text(input.headRepository),
    headRef: branch(input.headRef),
    headSha: text(input.headSha),
    event: text(input.event ?? "pull_request"),
  };
  const reasons = [];
  const add = (code, action) => reasons.push({ code, action });
  if (!expected.ref) add("expected-ref-missing", "Supply the exact release branch name or refs/heads/<branch>.");
  if (!expected.sha || !SHA.test(expected.sha)) add("expected-sha-invalid", "Supply the exact 40-character reviewed head SHA.");
  if (!expected.repository || !expected.repository.includes("/")) add("repository-missing", "Supply the canonical owner/repository identity.");
  if (!consistentSelectors(input)) add("selector-ambiguous", "Conflicting release selectors were supplied.");
  if (!observed.selectorAccessible) add("selector-inaccessible", "Confirm the repository variable APK_RELEASE_CANDIDATE_BRANCH is readable by the workflow before retrying.");
  if (!observed.selector) add("selector-unset", "Set repository variable APK_RELEASE_CANDIDATE_BRANCH to the exact release branch before opening or retrying the candidate PR.");
  else if (expected.ref && observed.selector !== expected.ref) add("selector-mismatch", `Update APK_RELEASE_CANDIDATE_BRANCH from ${JSON.stringify(observed.selector)} to ${JSON.stringify(expected.ref)} before retrying.`);
  if (observed.repository && expected.repository && observed.repository !== expected.repository) add("repository-mismatch", "Run the preflight from the canonical repository and reconcile the supplied repository identity.");
  if (!observed.headRepository) add("head-repository-missing", "Observe the pull request head repository explicitly; do not assume a fork matches the base repository.");
  else if (observed.headRepository !== expected.repository) add("forked-head", "The exact candidate job requires a same-repository pull request head; a fork cannot satisfy it.");
  if (!observed.headRef) add("head-ref-missing", "Observe the pull request head ref explicitly.");
  else if (expected.ref && observed.headRef !== expected.ref) add("head-ref-mismatch", `The PR head is ${JSON.stringify(observed.headRef)}, not the expected release ref ${JSON.stringify(expected.ref)}; retarget or use the correct PR.`);
  if (!observed.headSha || !SHA.test(observed.headSha)) add("head-sha-invalid", "Observe the exact pull request head commit SHA.");
  else if (expected.sha && observed.headSha !== expected.sha) add("stale-head-sha", "The PR head moved or differs from the reviewed candidate; refresh the reviewed SHA and retry on the exact payload.");
  if (observed.event && observed.event !== "pull_request") add("event-not-pull-request", "Only a pull_request event can select the exact candidate job.");
  return {
    protocol: PREFLIGHT_PROTOCOL,
    ok: reasons.length === 0,
    state: reasons.length === 0 ? "selected" : "blocked",
    authority: "none",
    localPreview: true,
    hostedProof: false,
    expected,
    observed,
    reasons,
    action: reasons.length === 0
      ? "Selector, repository, branch and head SHA match the expected local release candidate. This preview grants no hosted proof; open or retry the same-repository PR and inspect both hosted jobs."
      : reasons[0].action,
  };
}

function selectorValue(raw) {
  const value = typeof raw === "string" ? raw : raw?.value;
  return typeof value === "string" ? value : "";
}

function selectorReadable(input) {
  return [input.selector?.accessible, input.variable?.accessible, input.APK_RELEASE_CANDIDATE_BRANCH?.accessible,
    input.selectorAccessible, input.accessible]
    .every(value => value === undefined || value === true);
}

function consistentSelectors(input) {
  return consistent(...[input.selector, input.variable, input.APK_RELEASE_CANDIDATE_BRANCH]
    .filter(value => value !== undefined).map(selectorValue));
}

function validId(id) {
  return (Number.isSafeInteger(id) && id > 0) || (typeof id === "string" && /^[1-9][0-9]*$/.test(id));
}

function consistent(...values) {
  const supplied = values.filter(value => value !== undefined);
  return supplied.every(value => value === supplied[0]);
}

function jobName(job) {
  return job?.name ?? job?.jobName;
}

function checkJobIdentity(job, role, jobs, add) {
  if (!job) return;
  if (job.role !== undefined && job.role !== "exact" && job.role !== "ordinary") add("job-role-mismatch", "Job role contradicts the workflow name.");
  if (!validId(job.id)) add(`${role}-job-id-invalid`, "Observe a positive decimal job id.");
  else if (jobs.some(other => other !== job && validId(other?.id) && String(other.id) === String(job.id))) {
    add("job-id-ambiguous", "Each designated job must have its own unique job id.");
  }
  if (!consistent(job.runId, job.run_id)
    || !consistent(job.attempt, job.runAttempt, job.run_attempt)
    || !consistent(job.checkoutSha, job.checkout_sha, job.checkout?.sha)
    || !consistent(job.headRef, job.head_ref)) {
    add("job-fields-ambiguous", "Conflicting fields identify different jobs, attempts or checkouts.");
  }
}

// The head SHA of a job record names the PR head, not what the job checked out.
function jobSha(job) {
  return text(job?.checkoutSha ?? job?.checkout_sha ?? job?.checkout?.sha);
}

function jobAttempt(job) {
  const value = job?.attempt ?? job?.runAttempt ?? job?.run_attempt;
  return Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

function jobRunId(job) {
  return job?.runId ?? job?.run_id;
}

function hasRunId(job) {
  const value = jobRunId(job);
  return validId(value);
}

function jobConclusionReason(job, role) {
  const status = text(job?.status).toLowerCase();
  const conclusion = text(job?.conclusion).toLowerCase();
  if (conclusion === "skipped" || status === "skipped") return `${role}-job-skipped`;
  if (conclusion === "cancelled" || conclusion === "canceled" || status === "cancelled" || status === "canceled") return `${role}-job-canceled`;
  if (conclusion === "failure" || conclusion === "failed" || status === "failure" || status === "failed") return `${role}-job-failed`;
  if (status !== "completed" || conclusion !== "success") return `${role}-job-not-successful`;
  return undefined;
}

export function checkHostedReleaseProof(input = {}) {
  const expected = {
    sha: text(input.expected?.sha ?? input.expectedSha),
    branch: branch(input.expected?.branch ?? input.expectedBranch ?? input.expectedRef),
    repository: text(input.expected?.repository ?? input.expectedRepository),
    mergeSha: text(input.expected?.mergeSha ?? input.expectedMergeSha),
  };
  const selectorRaw = input.selector ?? input.variable ?? input.APK_RELEASE_CANDIDATE_BRANCH;
  const selector = selectorValue(selectorRaw);
  const selectorAccessible = selectorReadable(input);
  const run = input.run ?? {};
  const runId = run.id ?? run.runId ?? input.runId;
  const attempt = run.attempt ?? run.run_attempt ?? input.attempt;
  const event = text(run.event ?? run.eventName ?? input.event);
  const repository = text(run.repository ?? input.repository);
  const headRepository = text(run.headRepository ?? run.head_repository ?? input.headRepository);
  const headRef = branch(run.headRef ?? run.head_ref ?? input.headRef);
  const headSha = text(run.headSha ?? run.head_sha ?? input.headSha);
  const mergeSha = text(run.mergeSha ?? run.merge_sha ?? input.mergeSha);
  const jobs = Array.isArray(input.jobs) ? input.jobs : [];
  const reasons = [];
  const add = (code, detail) => reasons.push({ code, detail });
  if (!expected.sha) add("expected-sha-missing", "Supply the expected reviewed SHA explicitly; observed head SHA cannot substitute for it.");
  else if (!SHA.test(expected.sha)) add("expected-sha-invalid", "Expected reviewed SHA must be a full 40-character commit.");
  if (!expected.branch) add("expected-branch-missing", "Supply the expected release branch explicitly; observed selector or head ref cannot substitute for it.");
  if (!expected.repository) add("expected-repository-missing", "Supply the expected repository explicitly; observed repository cannot substitute for it.");
  if (!selectorAccessible) add("selector-inaccessible", "APK_RELEASE_CANDIDATE_BRANCH was not readable when the run started.");
  if (!selector) add("selector-unset", "APK_RELEASE_CANDIDATE_BRANCH was empty or unavailable.");
  else if (expected.branch && selector !== expected.branch) add("selector-mismatch", `Selector ${JSON.stringify(selector)} does not match expected branch ${JSON.stringify(expected.branch)}.`);
  if (event !== "pull_request") add(event ? "event-not-pull-request" : "event-missing", "Only pull_request runs can qualify the exact release candidate.");
  if (expected.repository && repository !== expected.repository) add("repository-mismatch", "Run repository does not match the expected repository.");
  if (!headRepository) add("head-repository-missing", "The pull request head repository was not observed.");
  else if (expected.repository && headRepository !== expected.repository) add("forked-head", "Same-repository PR head is required; forks cannot satisfy the exact job.");
  if (!headRef) add("head-ref-missing", "The pull request head ref was not observed.");
  else if (expected.branch && headRef !== expected.branch) add("head-ref-mismatch", "The PR head ref does not match the expected release branch.");
  if (!headSha || !SHA.test(headSha)) add("head-sha-invalid", "Observed PR head SHA must be a full 40-character commit.");
  else if (expected.sha && headSha !== expected.sha) add("stale-head-sha", "The PR head SHA differs from the expected reviewed commit.");
  if (!SHA.test(expected.mergeSha)) add("expected-merge-sha-invalid", "Supply the expected 40-character merge payload SHA explicitly; the observed merge SHA cannot substitute for it.");
  if (!SHA.test(mergeSha)) add("merge-payload-unproven", "Observe the 40-character merge payload SHA of the selected run; the expected value cannot substitute for it.");
  else if (SHA.test(expected.mergeSha) && mergeSha !== expected.mergeSha) add("merge-payload-mismatch", "The observed merge payload differs from the expected merge payload.");
  if (!consistent(input.expected?.sha, input.expectedSha) || !consistent(input.expected?.mergeSha, input.expectedMergeSha)
    || !consistent(input.expected?.branch, input.expectedBranch, input.expectedRef)
    || !consistent(input.expected?.repository, input.expectedRepository)) {
    add("expectations-ambiguous", "Conflicting expectations were supplied.");
  }
  if (!consistent(run.repository, input.repository) || !consistent(run.headRepository, run.head_repository, input.headRepository)
    || !consistent(run.headRef, run.head_ref, input.headRef)
    || !consistent(run.id, run.runId, input.runId) || !consistent(run.attempt, run.run_attempt, input.attempt)
    || !consistent(run.mergeSha, run.merge_sha, input.mergeSha) || !consistent(run.headSha, run.head_sha, input.headSha)
    || !consistent(run.event, run.eventName, input.event)) add("run-fields-ambiguous", "Supply consistent run and attempt evidence.");
  if (!consistentSelectors(input)) {
    add("selector-ambiguous", "Conflicting release selectors were supplied.");
  }
  if (!validId(runId)) add("run-id-missing", "Observe the workflow run id explicitly.");
  if (!Number.isSafeInteger(attempt) || attempt < 1) add("attempt-invalid", "Observe the positive workflow run attempt explicitly.");
  const designated = { exact: "Exact release candidate Quality", ordinary: "Clean-checkout quality" };
  if (jobs.some(job => !consistent(job?.name, job?.jobName))) {
    add("job-name-ambiguous", "Job name fields disagree.");
  }
  if (jobs.some(job => (job?.role === "exact" || job?.role === "ordinary") && jobName(job) !== designated[job.role])) {
    add("job-role-mismatch", "Job role contradicts the workflow name.");
  }
  const exactJobs = jobs.filter(job => jobName(job) === designated.exact);
  const ordinaryJobs = jobs.filter(job => jobName(job) === designated.ordinary);
  if (exactJobs.length === 0) add(ordinaryJobs.length > 0 ? "merge-only-job" : "exact-job-missing", "A successful Exact release candidate Quality job is required; an ordinary merge/PR job alone cannot qualify.");
  if (ordinaryJobs.length === 0) add("clean-checkout-job-missing", "A successful Clean-checkout quality job is also required.");
  if (exactJobs.length > 1) add("exact-job-ambiguous", "Multiple exact release candidate jobs exist; select one explicit attempt.");
  if (ordinaryJobs.length > 1) add("ordinary-job-ambiguous", "Multiple clean-checkout jobs exist; select one explicit attempt.");
  const exact = exactJobs[0];
  const ordinary = ordinaryJobs[0];
  checkJobIdentity(exact, "exact", jobs, add);
  checkJobIdentity(ordinary, "ordinary", jobs, add);
  let exactAttempt;
  let ordinaryAttempt;
  let reusedSuccessfulJob = false;
  if (exact) {
    exactAttempt = jobAttempt(exact);
    const reason = jobConclusionReason(exact, "exact");
    if (reason) add(reason, "The exact release candidate job must be completed successfully in the selected attempt.");
    if (!hasRunId(exact)) add("exact-run-id-missing", "Observe the run id of the exact job explicitly.");
    else if (String(jobRunId(exact)) !== String(runId)) add("job-run-mismatch", "Exact job run id differs from the selected run.");
    if (!Number.isInteger(exactAttempt)) add("exact-attempt-missing", "Observe a positive exact job attempt.");
    else if (Number.isInteger(attempt) && exactAttempt !== attempt) add("exact-attempt-mismatch", "The exact job must be from the selected attempt, not a reused older attempt.");
    const sha = jobSha(exact);
    if (!sha || sha !== expected.sha) add("exact-checkout-mismatch", "Exact job checkout SHA does not match the expected reviewed commit.");
    if (text(exact.event) !== "pull_request") add("exact-event-mismatch", "Exact job was not observed running from a pull_request event.");
    if (text(exact.headRef ?? exact.head_ref) && branch(exact.headRef ?? exact.head_ref) !== expected.branch) add("exact-head-ref-mismatch", "Exact job checkout ref does not match the release branch.");
  }
  if (ordinary) {
    ordinaryAttempt = jobAttempt(ordinary);
    const reason = jobConclusionReason(ordinary, "ordinary");
    if (reason) add(reason, "The clean-checkout quality job must also be completed successfully.");
    if (!hasRunId(ordinary)) add("ordinary-run-id-missing", "Observe the run id of the clean-checkout job explicitly.");
    else if (String(jobRunId(ordinary)) !== String(runId)) add("job-run-mismatch", "Clean-checkout job run id differs from the selected run.");
    if (!Number.isInteger(ordinaryAttempt)) add("ordinary-attempt-missing", "Observe a positive clean-checkout job attempt.");
    else if (Number.isInteger(attempt) && ordinaryAttempt > attempt) add("ordinary-attempt-future", "Clean-checkout job attempt cannot exceed the selected run attempt.");
    const ordinarySha = jobSha(ordinary);
    reusedSuccessfulJob = Number.isInteger(attempt) && Number.isInteger(ordinaryAttempt) && ordinaryAttempt < attempt;
    if (!SHA.test(ordinarySha)) add("clean-checkout-sha-missing", "Observe the 40-character checkout SHA of the clean-checkout job explicitly.");
    else if (ordinarySha !== mergeSha) {
      add("clean-checkout-sha-mismatch", "Clean-checkout job checkout SHA differs from the observed merge payload.");
      if (reusedSuccessfulJob) add("reused-job-payload-changed", "The reused clean-checkout job does not match the selected attempt's merge payload.");
    }
    if (text(ordinary.event) !== "pull_request") add("ordinary-event-mismatch", "Clean-checkout job was not observed running from a pull_request event.");
  }
  const accepted = reasons.length === 0;
  return {
    protocol: PROOF_PROTOCOL,
    accepted,
    state: accepted ? "accepted" : "rejected",
    authority: "none",
    hostedProof: accepted,
    run: { id: runId ?? null, attempt: attempt ?? null, event: event || null, repository: repository || null, headRepository: headRepository || null, headRef: headRef || null, headSha: headSha || null, mergeSha: mergeSha || null },
    selector: { value: selector || null, accessible: selectorAccessible },
    expected,
    observations: {
      exactJob: exact ? { name: jobName(exact), id: exact.id ?? null, attempt: exactAttempt ?? null, checkoutSha: jobSha(exact) || null, status: exact.status ?? null, conclusion: exact.conclusion ?? null } : null,
      cleanCheckoutJob: ordinary ? { name: jobName(ordinary), id: ordinary.id ?? null, attempt: ordinaryAttempt ?? null, checkoutSha: jobSha(ordinary) || null, status: ordinary.status ?? null, conclusion: ordinary.conclusion ?? null } : null,
      reusedSuccessfulJob,
      newAttempt: Number.isInteger(attempt) && Number.isInteger(exactAttempt) ? exactAttempt === attempt : null,
    },
    reasons,
  };
}

function parseArgs(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") { options.help = true; continue; }
    if (arg === "--json") continue;
    if (!arg.startsWith("--")) throw new Error(`Unexpected argument: ${arg}`);
    const key = arg.slice(2);
    const value = argv[++index];
    if (value === undefined || value.startsWith("--")) throw new Error(`${arg} requires a value.`);
    options[key] = value;
  }
  return options;
}

function main(argv) {
  try {
    const options = parseArgs(argv);
    if (options.help) {
      console.log([
        "Usage:",
        "  node scripts/check-release-head.mjs --expected-ref <branch> --expected-sha <full-sha> --repository <owner/repo> --selector <branch> --head-repository <owner/repo> --head-ref <branch> --head-sha <full-sha> [--event pull_request]",
        "  node scripts/check-release-head.mjs --proof <fixture.json|->",
        "Read-only: prints JSON, exits 0 only for a selected preflight or accepted hosted proof, and never grants hosted proof from local preview.",
      ].join("\n"));
      return 0;
    }
    if (options.proof) {
      const raw = options.proof === "-" ? readFileSync(0, "utf8") : readFileSync(options.proof, "utf8");
      const result = checkHostedReleaseProof(JSON.parse(raw));
      console.log(JSON.stringify(result, null, 2));
      return result.accepted ? 0 : 1;
    }
    const input = {
      expectedRef: options["expected-ref"] ?? process.env.APK_RELEASE_REF,
      expectedSha: options["expected-sha"] ?? process.env.APK_RELEASE_SHA,
      repository: options.repository ?? process.env.GITHUB_REPOSITORY,
      selector: options.selector ?? process.env.APK_RELEASE_CANDIDATE_BRANCH,
      selectorAccessible: options["selector-accessible"] === undefined ? options.accessible !== "false" : options["selector-accessible"] !== "false",
      headRepository: options["head-repository"] ?? process.env.GITHUB_HEAD_REPOSITORY,
      headRef: options["head-ref"] ?? process.env.GITHUB_HEAD_REF,
      headSha: options["head-sha"] ?? process.env.GITHUB_HEAD_SHA,
      event: options.event ?? "pull_request",
    };
    const result = preflightReleaseHead(input);
    console.log(JSON.stringify(result, null, 2));
    return result.ok ? 0 : 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  process.exitCode = main(process.argv.slice(2));
}
