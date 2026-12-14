# R15 — Authority и изоляция worker

**APK tag** `51019449393cf337a1e673926853df79176ae186`. **Mock E2E PASS 5/5; real harness PROTOTYPE_REQUIRED.** Linux x86-64 / Git 2.56.1 / bwrap 0.12.0 / Python 3.13.5. Никакого LLM в этом прогоне и никаких изменений основной репы.

## Существующие возможности и выбор

[Managed worktrees](https://github.com/HaidaDaniel/AgenticProjectKit/blob/51019449393cf337a1e673926853df79176ae186/src/core/workspaces/index.ts#L1271-L1289) сохраняют canonical lifecycle и считаются в общий лимит. Worktree и Git ref не являются границей процесса, а доступ к Git common directory даёт слишком широкий файловый обзор. [Canonical worker result](https://github.com/HaidaDaniel/AgenticProjectKit/blob/51019449393cf337a1e673926853df79176ae186/src/core/work/index.ts#L962-L1033) привязан к owner/run/role, не заменяет scoped patch intake. Не выдавать worker owner token, права `.git`/authority, доступ к `.agentic`, Git remote или capability отправлять canonical evidence. Parent Task остаётся единственной задачей на микрооперацию.

| Вариант | Польза и риск | Решение |
|---|---|---|
| Read-only view | Хорош для чтения/анализа, нет записи | Разрешать при явном allowlist файлов |
| Disposable copy and patch | Низкие launch/cleanup, параллельно с primary; trusted bridge проверяет scope | Первый эксперимент |
| Exclusive writer lease в родительском checkout | Может ускорить передачу, но блокирует primary и сам по себе не лишает worker доступа к authority | Не для первого пилота |
| Managed worktree | Отдельная формальная задача/owner, мощный lifecycle, больше worktrees и shared Git | Только самостоятельный deliverable |
| Полноценная machine/VM boundary | Высокая надёжность содержимого/сети, выше запуск и поддержка | Для произвольного harness при необходимости; инфраструктура вне APK |

## Воспроизводимый mock E2E

[Supervisor](prototype.py) использует **неизменённый built CLI** точного тега для создания synthetic repo, init, регистрации primary, Task и canonical claim. Макет имплементации с одной разрешённой строкой файла: пакет с parent card fingerprint, snapshot Git HEAD, digest read input и allowlist; [отдельный mock worker](mock_worker.py) не получает live repo. Запуск: `python3 prototype.py /absolute/path/to/exact-tag/checkout/dist/cli/index.js` после pinned install; runner сам создаёт одноразовые dirs под /tmp. Требования: Git, Node, Python 3, bwrap user/mount/PID namespaces, libseccomp; не запускайте на живом APK checkout. Прямой Landlock syscall не поддержался (ENOSYS); bwrap network namespace не поднял loopback (netlink denied), поэтому trusted worker отрезает socket и fork через seccomp **до model/test behavior**, без claim, что так можно изолировать OpenCode.

[Recorded output](mock-results.jsonl):

| Arm | Observed |
|---|---|
| valid independent test patch | accepted, deterministic check in scratch PASS, one file exclusively created in parent |
| touched forbidden source | scope-rejected; no parent source write |
| bad test | check-rejected; not canonical evidence |
| primary changed worker input | stale-rejected |
| timeout | canceled; runner killed and waited for local launcher; acceptance did not run |

Independent primary note write occurred while each worker process was live; это overlap harness, не измерение полезной работы агента. Mounted view + explicit controls showed no outer fixture file read/write, TCP/unix socket creation or fork by mock script; sanitized worker stdout is not evidence PASS. One checkout, one canonical Task, parent owner/card bytes unchanged, Git HEAD unchanged, no worker evidence publication. Patch and results are ordinary fixture artifacts, not APK result submissions. A wrapped timeout exit does not prove remote session settlement.

## Real pilot boundary and acceptance

For OpenCode/Codex/Claude use approved container/VM with read-only sealed input, output-only scratch, no agent keys except explicitly allowed endpoint credential, mounted runtime libraries and constrained egress. Required adapter probes: verify real child/tool isolation, namespace, no hidden plugins/credential inheritance, cancellation/quiescence, and final deterministic patch revalidation. Mount+safety checks above are **not** a reviewed general-purpose hostile sandbox or JIT/Node harness compatibility result. Never fall back to raw cwd writes if sandbox fails. On prototype scope, unknown security capability ⇒ no execution for untrusted model. Preflight source and parent changes, file kinds, links, size, sealed read inputs, expected base and owner before accept; rejection must remain human-visible and no output write in parent. R14 separately tests actual runtime; R18 quantifies wall/tokens. No separate Task or permanent worktree per small operation.
