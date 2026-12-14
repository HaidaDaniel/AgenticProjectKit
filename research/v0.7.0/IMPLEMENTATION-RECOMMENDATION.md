# v0.7.0 — Рекомендация к реализации

**PROPOSED.** Published APK baseline `51019449393cf337a1e673926853df79176ae186`. Исследования завершены, real-model/product qualification — **NO-GO пока не пройдены DEV контроль, isolation и экономика**.

## Результат и минимальный scope

[Работающий joined prototype](static-dynamic-delegation/RESEARCH.md): реальная APK Task с owner primary, exact packet и ограниченная scratch copy; выполняется реальный OpenCode 2.5.1 CLI со **скриптовым локальным mock**, Codex имитируется доверенным supervisor с независимой записью; полученный test patch проходит ограниченный детерминированный запуск, применяется только в одноразовом primary checkpoint. 5/5 результатов: один accepted, scope/stale/bad-test rejected, локальный timeout canceled. Нет новой APK Task или Git worktree на операцию. [Отдельный harness probe](harness-adapters/RESEARCH.md) подтверждает events, usage fields, same-store resume, forced write denied и локальный exit 143; remote quiescence, hostile process containment и реальный Qwen/Go не подтверждены.

**Релиз-кандидат:** ручная bounded stationary delegation только для тестов/малых проверяемых патчей. Одна существующая Task, один trusted primary, snapshot + allowlist + attempt, внешний adapter, реальная filesystem/process/network boundary, sealed patch delivery, explicit accept/reject, trusted deterministic verification. Использовать существующие APK task/package/claim/Gate как canonical authority; не строить вторую task model. Базовый Codex + внешний CLI с явным выбором local model; другие providers optional. No persistent daemon, no cross-repo scheduler, no GPU/host controls. Сохранить `dots/audit` и existing AGENTS; opt-in publication ref — независимый workflow, не условие использования worker.

| Future task brief (не создан) | Dependency / GO |
|---|---|
| 1. Threat & capability parity fixture | Real external isolation, egress allowlist, auth scrub, byte/time caps, tool refusals, exact toolchain version; zero escapes/mutations in controls |
| 2. Host-neutral adapter for one route, deterministic guard and patch intake | Exact candidate/owner/path check, accepted and rejected result, no new Task/worktree; local Qwen pilot approved before enabling |
| 3. Cancel/retry/replay discipline | For first release, conservative manual retry or new attempt on proven settlement; late/duplicate, stale/scope, cross-session or unknown abort never accepted |
| 4. A/B/C/D paired evaluation | Pre-register corpus and margins ([R18](experimental-qualification/RESEARCH.md)); acceptance comparable, zero authority violations, net review+rework+budget matter |
| 5. Optional onboarding/branch guidance | [R16](agent-onboarding/RESEARCH.md) then [R17](agent-branches/RESEARCH.md), existing generated instructions and read-only discovery; explicit grants only |

**GO to discuss implementation:** all real sandbox/candidate controls pass; no whole-working-tree write sharing; operator accepts risk/budget. **Product GO:** hypothesis ≥30% primary tokens saved with comparable acceptance (proposed margin −5 pp), no critical regressions/scope/ownership violations and no hidden retries; p95 wall +10% maximum unless pre-agreed tradeoff; savings survive review, rework and secondary costs. Mock tokens are not evidence. If manual native subagent B wins or only a subset gains, keep useful slice/deterministic jobs and do not build orchestrator.

**Deferred:** auto routing, nested delegation, worker self-accept, lease write inside parent, history-based authority expansion, persistent resume runtime, automatic Git grants or permanent branch for everybody. See [cross-version roadmap](../CONSOLIDATED-IMPLEMENTATION-ROADMAP.md).
