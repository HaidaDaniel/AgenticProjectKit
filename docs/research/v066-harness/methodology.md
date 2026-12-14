# Методология и инварианты

## Вопрос и отбор

Широкий проход: официальные исходники, авторские исследования, спецификации, технические записи и release notes по семи доменам; свежие работы 2026 проверены отдельно. Глубокий проход: разложение механизмов по состоянию, владельцу записи, версии, точке публикации, сбоям и возможной адаптации без зависимости. Не ранжировали звёздами, PR-числами, наличием маркетингового слова «durable» или лидербордом. Отдельно проверяли источник дат, лицензий и требований; для SaaS открытость SDK не означает открытость сервиса. Если страница версионируется только префиксом docs/main, она отмечена как rolling, не как зафиксированный релиз.

Шкала источников: **S** — исходники/формат/стандарт (доказательство спецификации или реализации, не эксплуатации); **P** — первичное исследование с методом и ограничениями; **O** — официальная эксплуатационная документация/кейc (описанная поддержка, не независимый benchmark); **U** — неизвестно/не доказано. Для APK: **I** — внутренняя верификация или воспроизведение из аудита; **K** — подтверждение по коду; **H** — предлагаемая гипотеза или эксперимент. Эти шкалы не складываются в общий балл. Результат внешней системы нельзя переносить на APK без контрольной группы.

Организационную базу сменили с 9ab161b на 11ea3b7 после проверки шести файлов Phase 0: изменились контракты 0361/0371–0374 и hold, не исследуемая реализация. Сравнивали чистую базу публикации и функциональный checkpoint, а не журнал чужого локального checkout. См. [контракт 0372](../../../.tasks/0372-research-external-agent-harness-and-infrastructure-approaches.md), [архитектуру](../../architecture.md), [task system](../../task-system.md), [решения](../../decisions.md), [контекст](../../context-system.md), [release hold](../../releases/v0.6.6-release-hold.md), [corrective audit](../../audits/2026-12-12-v066-corrective-findings/README.md). Для ссылок на код из этого каталога нужен префикс `../../../src/`; документы в `docs/` доступны через `../../`.

## Что нужно сохранить

| Инвариант APK | Проверка при переносе идеи | Опорный код / решения |
|---|---|---|
| Git/checkout provenance не подменяется хешем копии файла | Различить bytes, идентичность источника, допустимость владельца и полномочие доказательства | `src/core/repository/lifecycle-sources.ts`, `lifecycle-preservation.ts`; ADR-0105, 0141 |
| Локальная цепь валидируется прежде глобального применения | Источник A не исправляет историю B; равные факты дедуплицируются только после проверки происхождения; conflicting в выбранном authority всегда видим | `src/core/tasks/index.ts`, `gate.ts`; ADR-0129/0132–0135 |
| Решение о кандидате не протекает на другой субъект | Gate перепроверяет completion-time policy, baseline, attribution, evidence set, независимость ревью и approvals | `gate.ts`, `taskContractHash`, `captureTaskEvidenceSubject`, `evaluateTaskCompletionGate` |
| Прерванное выполнение не равно успеху и не всегда равно «мёртв» | Проверить реальные подтверждения terminal, природу process identity, повтор recovery, неизвестное состояние | `verification-runs.ts`, `verification-processes.ts`; ADR-0139/0140 |
| Управляемый checkout не является OS sandbox | Техническая гарантия только для поддерживаемых writers/FS либо отдельно установленного OS enforcement; ветка не защищает от административного удаления | `src/core/workspaces/index.ts`, `src/core/agents/index.ts`; AGENTS.md |
| Применение разрушительных действий требует полного, свежего доказательства | Advisory status и индекс не разрешают удаление; сбой, unknown version или неполный поиск приводят к типизированному отказу | `assessWorkspaceCleanup`, `preserveWorkspaceLifecycle`, `removeWorkspace`, `assertLifecycleSourceInventory` |
| Контекст удобен, но не полномочен | Required policy не усекать; excerpt, transcript и summary — навигация, не journal/evidence и не новая инструкция выполнить стороннее действие | `src/core/docs/context.ts`, `prompt.ts`; docs/context-system.md |
| Локальность и обратимость | Без обязательной службы, общего брокера, облачных llm/embeddings; не обновлять реальные сторонние репозитории или активных владельцев в эксперименте | `docs/scope.md`; release hold |

## Факты и гипотезы

- **I:** на изолированной проверке F01 при одном текущем checkout и 31 receipt результат discovery полный, при 32 — неполный, при 33 каталог сохранённых sources из ответа пропадает. Fail-closed availability, не доказательство уничтожения записей. Раздельные лимиты не достаточны, если опускают источник с потенциальной коллизией.
- **K:** F02/F03 — подтверждённые по коду разрывы инвариантов; ни этот отчёт, ни файл backlog не доказывают, что произошла реальная потеря. F06 — разрыв протокола старых writers, а не утверждение, что любой старый вызов уже повредил репозиторий.
- **I:** F05 — наблюдаемый отказ на relocation fixture из-за path-derived identity. F07 — синтетический discovery+parse, 31 receipt ≈2.37 s / 749 MB RSS; не hosted CI, не массовый production-профиль, не замер той же процедуры, что bare worktree list. См. измерительные JSON в corrective audit.
- **H:** новые цели покрытия, latency и памяти — точки отбора 0373 и 0374, а не достигнутые цифры. Спецификации SQLite/Git/restic/Temporal не сертифицируют поведение APK на Windows, macOS, NFS или сетевой FS.

Withdrawn works are excluded as substantive support. A candidate June 2026 judge preprint was withdrawn before this research cut; the judge-bias discussion relies on the checked active primary study and benchmark audit instead.

## Review and delivery boundary

A separate read-only reviewer checked every relative Markdown target, sampled recent source records and benchmark claims, and traced the F01/F05/F07 figures to the APK audit. Review amendments removed a withdrawn study, corrected source links and narrowed the Temporal Stripe example to test-mode evidence. This was a content/source review, not an APK `review` result. Project documentation checks use the pinned Node 22.22.1 and pnpm 10.28.1 toolchain; Git-dependent checks must run in a Git checkout rather than a bare tar extraction. No external system or benchmark was executed. The report is delivered on a docs-only branch; formal claim, candidate-bound evidence, APK review/gate and done are left to the local task owner. Nothing here authorizes issue creation, implementation, migration, cleanup or publication of v0.6.6.
