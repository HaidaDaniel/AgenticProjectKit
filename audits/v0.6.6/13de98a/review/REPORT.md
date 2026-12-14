
# APK v0.6.6: консолидированный независимый аудит `13de98a`

**Вердикт: `CHANGES_REQUIRED`. Release hold сохраняется; 0361 не начинать.** Аудит привязан к [`13de98a29b1f080f29f7db4ab7ebbb041490264f`](https://github.com/HaidaDaniel/AgenticProjectKit/commit/13de98a29b1f080f29f7db4ab7ebbb041490264f). Это продолжение, а не формальный APK review или разрешение на релиз. Production-файлы, ветки, теги, настройки CI, чужие claims и downstream не изменялись. Проверки с записью были только в отдельных одноразовых копиях.

### Коротко

- **Publication:** исходный пробел `agent migrate-logs` подтвержден повторным проходом по sink. Кроме него, 0378 AC8 не соблюдается на нескольких штатных путях: общий lock держится во время ожидания локальных locks, Git/архивных чтений или подготовки proof.
- **Recovery:** в ветке восстановления после начатого удаления проверка полного набора источников стоит **после** удаления проверенного остатка и Git-метаданных, а не до. Отказ не превращается в PASS, но не откатывает эффект. `--attest-native-stopped` не оставляет доказательства кто, почему и для какого точного намерения принял ответственность. Техническую quiescence и операторское исключение нельзя считать одним условием.
- **Worker:** 0381 увеличил некоторые пороги, но не связал parser, material snapshot, context selection, wire contract и claim. Есть несколько независимых путей, когда штатный запуск оставляет новый claim без active package; нужен один согласованный контракт и восстановимая публикация, не набор увеличенных лимитов.
- **Архитектура:** C1/C2 полезно уменьшают область остановки при cleanup. Это **не** вычитающее упрощение: за `ada152b → 13de98a` +638 production LOC, workspace engine +335 LOC, +3 runtime edges, крупнейшая SCC по-прежнему 26 модулей. Для релиза чинить границы протокола, не переписывать APK.

<a id="ledger"></a>

> Публичная копия уже проведённого независимого аудита. Исторический вердикт относится только к указанному SHA. Локальные идентификаторы и пути при необходимости скрыты. См. [доказательства](EVIDENCE.md).

## 1. Audit coverage ledger

Статус означает покрытие **задания**, не PASS продукта. `COMPLETED` допускает доказанный FAIL; `PARTIALLY_COMPLETED` имеет проверенный результат, но не все запрошенные подрезультаты. `BLOCKED_BY_ENVIRONMENT` и `BLOCKED_BY_MISSING_LOCAL_EVIDENCE` указывают разные зависимости. Ниже весь первый промпт (§§1–11); §9 и C1–C6 раскрыты отдельно. Исходный промпт: вложение от 13.12 09:32 UTC, 312 строк. Продолжение: вложение от 13.12 10:30 UTC, 189 строк. Доступное публичное и репозиторное содержание исследовано независимо от трех отсутствующих каталогов.

| Оригинал | Статус | Свидетельство и оставшаяся граница |
|---|---|---|
| 1. Subject | COMPLETED | Четыре frozen commit trees, [метрики](#architecture); exact commit отдельно от опубликованных fixture SHA. Текущее содержимое реально проверено; выкачанные деревья не заменяют цепочку локальных approvals. |
| 2. Required inputs | BLOCKED_BY_MISSING_LOCAL_EVIDENCE | Три локальных пакета и README исходного handoff недоступны в подключенном окружении. Их не заменяют [tracked qualification](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/docs/audits/v066-0378-publication-qualification.md), [Research D](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/docs/research/v066-roadmap/disposition.md) и новый отчет. |
| 3. Independence | COMPLETED | Отдельное окружение, независимые читатели, регистрация отдельной reviewer identity в disposable Git в первом прогоне; на кандидате read-only, никакого формального PASS/claim. |
| 4. C1 / A01 native | PARTIALLY_COMPLETED | [Recovery и AC6](#recovery), тесты frozen и ранее отдельно 11 focused tests; развилки остатка, rollback и повторного входа проверены источником. Оригинального A01 воспроизведения, реального отключения питания и платформенной матрицы нет. |
| 4. C2 / A02/A04/A05 | PARTIALLY_COMPLETED | [Полная статическая инвентаризация](#writers), [AC8 и порядок](#architecture), границы разных worktrees, C1/C2 и A18. Полный повтор оригинального multi-process matrix с его барьерами и raw oracle отсутствует; опубликованные результаты не подменяют его. |
| 4. C3 / F08 | PARTIALLY_COMPLETED | [Frozen Gate](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/gate.ts#L644-L743), [canonical тесты и сырой вывод](#ci), целевой replay исходного evidence, статическая проверка digest/ambiguity тестов и clean build. Оригинальные пять failing cases и результаты mutation experiments из пакета не получены; новый реальный bypass не создавался. |
| 4. C4 / A08/A09 | PARTIALLY_COMPLETED | [C4 и F01–F09](#findings): paired 31/32/33 и 100+8, отдельно 33→32, 129 UX, marker, move/return. Не весь первоначальный матрикс независим; 128 recovery ceiling не нормальный operating limit. |
| 4. C5 / A06 | PARTIALLY_COMPLETED | [Матрица producer/consumer](#worker), 381 in-memory проверки, реальные positive/negative CLI и поля, точка активации. Не утверждается полный end-to-end для 381 tracked tasks или каждого адаптера/внешнего сбоя. |
| 4. C6 / 0380/0382 | PARTIALLY_COMPLETED | [Точные hosted условия](#ci), одно и то же 931 raw coverage input в двух режимах, branch totals не равны. Не доступно фактическое значение переменной и не наблюдался успешный exact-head job; hosted не запускался. |
| 5. A18 | PARTIALLY_COMPLETED | [Четыре exact refs в 0-receipt paired fixture и опубликованная архивная нагрузка](#a18). Причина, impact, recoverability, disposition разобраны. Есть малый exact smoke с 2 agents; нет частоты для реальных 2–4 агентов с характерной архивной историей/реальным операторским процессом. |
| 6. A12/A15/residuals | BLOCKED_BY_MISSING_LOCAL_EVIDENCE | [A01–A18 и точная идентификация A14](#findings), все публично видимые errata классифицированы по последствиям. Полных оригинальных A12/A15 и списков независимых residuals нет. |
| 7. Legacy 0354/55/56/62 | BLOCKED_BY_MISSING_LOCAL_EVIDENCE | [Tracked done ≠ original completed journal](#legacy); независимый исторический boundary на disposable tag и новом dependent есть. Оригиналы/неизменность четырех локальных наблюдений не проверены. |
| 8. Architecture | PARTIALLY_COMPLETED | [Четыре сопоставимых source metrics, lock counts, runtime graph, recovery UX](#architecture), [доступная производительность](#a18). Нет exact сопоставимых guard hold/wait для всех старых сборок или независимого user validation восстановления. |
| 9a. Representative downstream | PARTIALLY_COMPLETED | [Media Core и Release Watcher read-only checkouts, pinned конфиги](#legacy). Частные живые журналы, версии активного runner и все live worktrees не доступны; ни одного upgrade. |
| 9b. Applicable writer coverage | PARTIALLY_COMPLETED | Статически рассмотрены все 14 семей [в таблице](#writers), включая CLI, внутренний sink и переходы. Полный динамический межпроцессный matrix НЕ объявлен завершенным. |
| 9c. Integrated source/dist parity | COMPLETED | Предыдущий exact build с pinned toolchain: все 124 пути/байты совпали, checkout без статуса drift. [Рецепт проверки](#local) отдельно проверяет Git exit status. |
| 9d. Regression / original sprint | PARTIALLY_COMPLETED | [Canonical CI и F08](#ci), [A–F план](#local). Утверждать, что воспроизведены все первоначальные сценарии A–F из exact original local context, нельзя. |
| 9e. Scope/approval, integration, dependencies | PARTIALLY_COMPLETED | Связи `Depends on`, 0378 AC6/8 и опубликованный 0361 проверены [ниже](#legacy). Публичный status `done` и опубликованный digest не доказывают applied amendment/реальную независимость каждого review; нужно сверить живые журналы. |
| 9f. Незавершенные транзакции | PARTIALLY_COMPLETED | [Состояния worker/done/recovery](#writers), [attestation](#recovery); нашли достижимые orphan claims и дырки между шагами. Состояние реального 0361 и оригинальных транзакций не проверено. |
| 9g. Windows/macOS/power-loss | BLOCKED_BY_ENVIRONMENT | Linux only; ни одного доказательства из Windows/macOS или контролируемого power-loss окружения. |
| 10. Proposed 0361 | BLOCKED_BY_MISSING_LOCAL_EVIDENCE | [Published 0361 и контрактные требования](#legacy). Не прочитаны файл `0361.proposed.md`, его действительные байты, claimed digest, текущий owner/setup; старый опубликованный amendment preview не подставлялся. |
| 11. Verdict and reporting | COMPLETED | `CHANGES_REQUIRED` на full SHA; приоритеты, решения и недоказанные разделы отдельно. Это решение об аудированном SHA, не полноценная квалификация всех неполученных inputs. |

`NOT_STARTED`: none на уровне оригинальных разделов. Post-tag cold-install **тега v0.6.6** и реальные downstream upgrades не начинались по границам разрешенного аудита, а не потерялись как пройденные тесты.



<a id="writers"></a>

## 2. Production writer inventory

Метод: взял frozen tree, перечислил поддерживаемые CLI и соседние production entrypoints; прошел от каждого семейства к файловому, Git и journal sink. Второй проход от `writeFile/appendFile/rename/unlink/rm/open`, child Git/guardian writers, lock/reservation helpers и путей хранения назад к вызывающему коду. Публикация одного файла, pin поколения на весь вызов и транзакция из нескольких файлов — **разные гарантии**.

Обозначения: **P** = common-store publication mutex + проверка checkout dev/inode/common identity, writer marker и matching removal intent; **T** = checkout-local task lock + поколение/marker/seal без общего mutex; **C** = common per-task lock; **W** = workspace membership lock + protocol preflight, не P; **A** = checkout-generation pin в начале deferred operation. Без Git P использует только проверку поколения, общего Git authority там нет. Вложенный P переиспользуется только в том же root; его нельзя трактовать как отдельную новую проверку. [Реализация A/P/T](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/repository/lifecycle-publication.ts#L24-L129).

| Семейство | Входы → writer/sink | Фактическая координация и граница |
|---|---|---|
| 1. Agent records | `agent register` → `registerAgent` → `writeAgentShard` (exclusive shard) + registration event; `agent migrate-logs` → `migrateAgentLogs` → shard/raw legacy unlink. [CLI](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/cli/commands/agent.ts#L78-L87) · [register](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/agents/index.ts#L266-L301) · [orchestration](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/agents/index.ts#L347-L383) · [migration](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/agents/index.ts#L581-L625) | Normal register P, не межфайловая атомарность; migration shards + legacy deletions **без P/T/A**. Оба формата входят в [authoritative read](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/agents/index.ts#L439-L476). |
| 2. Run logs | claim/transitions, register, done/resume, recovery, verify/manual, review/decision, worker, dogfood → `appendRunLog` → `writeRunEvent` shard. Migration copies use the same sink, unlink of old run journal doesn't. [Sink](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/agents/index.ts#L487-L550) · [transitions](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/workflow.ts#L294-L326) · [done/resume](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/workflow.ts#L627-L640) | P per shard append. Doesn't fence every preceding read or legacy file removal; evidence and telemetry can succeed independently. |
| 3. Evidence | standard checks/manual/externals, review, decisions, completion, worker/dogfood reports → `appendTaskEvidence`. [Sink](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/evidence.ts#L675-L765) · [verification](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/index.ts#L8814-L8837) · [completion](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/workflow.ts#L768-L855) | P → local append lock. Some callers do merged-history uniqueness under both; `readTaskEvidence` drops `complete`, so successful append ≠ proof global uniqueness. Historical Gate checks source completeness separately. |
| 4. Verification | `task verify` → durable started/terminal and interrupted runs; `task verify --record` → evidence/run. Linux guardian writes header + process observation; optional output log. [Admission/settlement](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/index.ts#L8440-L8522) · [journal](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/verification-runs.ts#L419-L455) · [guardian](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/verification-processes.ts#L91-L115) · [manual](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/index.ts#L8976-L9117) | Automated A, C and P → local verify journal lock. Guardian identities after durable admission and optional output log intentionally not P per write; rely on unsettled-run/guardian invariant. Manual flow only sink P; last ownership/candidate check conditional, event after evidence. |
| 5. Baselines | claim, epoch, re-claim/recovery, workspace handoff → capture/replacement/appends baseline journal; epoch checks Git index/ref/HEAD. [Baseline](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/index.ts#L3600-L3653) · [Git epoch locks](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/index.ts#L4085-L4121) · [workflow](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/workflow.ts#L345-L440) | Lifecycle callers C → T → local baseline lock; epoch also reserves native Git index/ref. Raw helper preconditions come from wrapper. Not a single common P transaction with task file/reservation. |
| 6. Recovery journals | `task recover` owner release/transfer and `--keep-run-id` duplicate classification → append intent/committed; `task reconcile` → separate historical-reconciliation journal; native removal/creation intents below. [Claim sink](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/claim-recovery.ts#L258-L264) · [dedup](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/claim-recovery.ts#L1087-L1150) · [reconciliation](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/reconciliation.ts#L523-L582) | Claim recovery C/T + P on journal; classification doesn't rewrite preserved proof. Reconciliation uses separate per-task reconciliation lock + T for actual active/archive directory, no P. `task lock recover` writes transient local lock metadata, not historical evidence; own live-owner protection, not P. [Lock recovery](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/lock.ts#L483-L524). |
| 7. Task contracts | task create/templates/backlog promotion, archive, workflow claim/release/block/cancel/review/done, epoch/amendment, workspace handoff/restore/recovery → create/write/archive Markdown and baseline. [T](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/index.ts#L2343-L2368) · [archive](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/index.ts#L1679-L1729) · [promotion](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/backlog/promote.ts#L273-L335) · [workflow](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/workflow.ts#L218-L343) | T, C where ownership; seal waits live and existing archive .apk.lock. Git and ordinary direct user edits are supported external context changes, not common protocol participants. Scope checks and re-read still required. |
| 8. Reviews | review prepare → prepared session; review record → budget, evidence, separate run event; review worker result uses canonical path; failed preparation cleanup unlinks exact transient orphan. [Prepare](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/review.ts#L391-L468) · [session sink](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/review.ts#L161-L178) · [result](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/review.ts#L618-L662) · [orphan](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/review.ts#L683-L729) | Per-run, budget and P at individual writes; standalone prepare/result not A at initial authoritative capture. Orphan unlink happens under worker-review lifecycle wrapper; it is not standalone history editing. Frontiers and identities checked; no demonstrated wrong Gate PASS. |
| 9. Human decisions | `task decision` → actor/subject/result validation → `appendTaskEvidence` → separate run telemetry; `done` reads decision set. [Decision](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/review.ts#L820-L933) · [done decision-read boundary](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/workflow.ts#L768-L793) | Sink P; command does not pin at entry nor share C throughout with done. A later approved decision may not belong to the evaluated completion set. Define ordering explicitly and qualify before claiming transaction-level decision linearization; not a proven invalid completion. |
| 10. Worker sessions | `work` → claim/budget/prepared review → create immutable package/metadata/optional prompt via staged directory → run log → `activation.json`. `work result` reads activation, records canonical review or non-gate report. Dogfood writes prompt/metadata separately. [Writes](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/work/index.ts#L191-L303) · [issuance/result](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/work/index.ts#L809-L1041) · [dogfood](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/dogfood.ts#L290-L439) | A plus separate P stages for normal issuance; result no outer A. Dogfood sidecars only contained, no P/T; evidence and logs P. Sidecars are transient, not Historical Gate authority. See [claim gap](#worker). |
| 11. Workspace records | workspaces create/prepare/adopt → primary records/creation intent, worktree registration and APK Git marker; cleanup → native/quarantine/retirement. [Intent sinks](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/workspaces/index.ts#L446-L499) · [create/rollback](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/workspaces/index.ts#L1453-L1561) · [adopt](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/workspaces/adoption.ts#L224-L246) · [retirement](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/workspaces/index.ts#L2862-L2903) | W and C when ownership requires it. Seal T→P; native Git and later state effects expressly outside P, guarded by intent/witnesses and W. Arbitrary Git process and older binaries aren't participating writers. No original Windows/power-loss test. |
| 12. Reservations | claim/prepare/handoff/recover/adopt records or rebinds; release/done/rollback/cleanup unlink. [Acquisition](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/workspaces/reservations.ts#L220-L255) · [rebind/release](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/workspaces/reservations.ts#L320-L408) · [claim order](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/workflow.ts#L346-L397) | Common family coordinated by callers C/W/T as applicable, not by a universal P in the sink. Claim may create reservation before T checks marker/seal; error attempts rollback and deliberately retains if unable to prove safe. A refused command does not always mean unchanged common store. |
| 13. Preservation receipts | manual `workspaces preserve --apply`; cleanup preservation → capture/serialize → `publishLifecycleSnapshot`, content-addressed hard-link, verification against exact bytes. [Writer](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/repository/lifecycle-preservation.ts#L374-L430) · [manual](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/workspaces/index.ts#L2660-L2755) · [cleanup](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/workspaces/index.ts#L3017-L3057) | W; manual additionally holds P over all long validation, cleanup after target seal uses W/C + revalidated observed snapshot but not common P around all receipt/phase effects. Preview read-only, a receipt alone grants no deletion. |
| 14. Lifecycle protocol metadata | initialize/check marker; write/replace/unlink durable common removal intent; guardian attaches attempt identity before GO; update source budget/state. [Marker/intent sinks](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/repository/lifecycle-removal.ts#L66-L135) · [guardian](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/repository/lifecycle-removal.ts#L182-L216) · [phases](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/workspaces/index.ts#L3017-L3090) | Marker-aware P/T/W paths enforce agreement; origin seal T/P, subsequent writes under W/C/intent. No auto-fencing of old tools. Resolution uses common dir and matching intent; book-keeping locks do not substitute for marker. |

Контекстные writer surfaces: config/policies/task templates и обычные Git/ref mutations меняют входы proof, но не являются journal-писателями перечисленных 14 семей. Они включаются в witnesses, а не объявляются защищенными P. `task create` и `backlog promote` учитывают T; raw helpers без собственного lock не автоматически CLI bypass, если все их вызывающие путь держат нужный контекст. Документация package выставляет CLI (`main`/bin = `dist/cli/index.js`), не объявляет отдельный стабильный API внутренних экспортов. Отдельно от всех схем, согласованность per-file append не гарантирует, что multi-step `done`, `work`, `record result` и `cleanup` атомарны как наблюдение.

**Новые выводы с разным уровнем доказательства:**

- **R5, подтвержденный по исходнику:** F03/C1. Resume при `nativeStarted` выполняет residue removal и retire administration прежде, чем fresh global authority. При уже существующем conflicting/incomplete authority отказ на последнем шаге не отменяет этих эффектов. Требовать fresh source proof **перед** дополнительным destructive effect, потом recheck/settlement; не заявлять фактическую потерю данных. [Порядок](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/workspaces/index.ts#L2978-L3007) · [settle](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/workspaces/index.ts#L3068-L3090).
- **R6, подтвержденный по исходнику:** 0378 AC8 no nested waits/hash/history нарушается, даже если p50 мал: manual preserve, seal Git/context lookup, evidence uniqueness, verification settlement, review lifecycle. Это не ярлык «подтвержденный deadlock». [AC8](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/.tasks/0378-fence-lifecycle-publication-and-settle-workspace-removal.md#L63-L73) · [подробно](#architecture).
- **R7, подтвержденный по исходнику:** 0378 AC6 заменяется unaudited boolean override для более широкой категории, чем описано. Без exact-intent audit trail не считать сертифицированным операторским путем. [Подробно](#recovery).
- **Q1, к квалификации:** gap между initial read и A в review/manual/result/decision; partial completion publication при поздней ошибке; reservation до admission; dangling sidecars. Существуют ограничения subject, owner, freshness и исторического Gate. Не квалифицировать это как фактическую потерю данных или обход.


<a id="architecture"></a>

## 3. Архитектура и вычитающий рефакторинг

### Метод и цифры

Четыре точных Git tree: [v0.6.5](https://github.com/HaidaDaniel/AgenticProjectKit/commit/6b38ac307ddd8f067558b1d0700720c4be3c5604), [Research D](https://github.com/HaidaDaniel/AgenticProjectKit/commit/467ad44fdda65f51c6b1ad904bb15c808b38bfc9), [previous audit](https://github.com/HaidaDaniel/AgenticProjectKit/commit/ada152b04d28ba16fd65c06e7ef354b7ca8a2f86), [frozen candidate](https://github.com/HaidaDaniel/AgenticProjectKit/commit/13de98a29b1f080f29f7db4ab7ebbb041490264f). Physical LOC включает пустые строки и комментарии, исключает dist/docs/fixtures из production. Test LOC — `src/**/*.test.ts` + `scripts/**/*.test.mjs`; fixtures/markdown отдельно не считаются. Граф: TypeScript 6.0.3, NodeNext/ES2022, TypeScript type-only edges не считаются, только уникальные относительные связи в emitted JS. Runtime включает literal dynamic imports, static строка отдельно; computed imports/зависимости вне repo не считаются. SCC — компоненты, а не число всех возможных циклических маршрутов. JSON и read-only счетчик в приложении.

| Метрика | v0.6.5 | `467ad44` | `ada152b` | `13de98a` |
|---|---:|---:|---:|---:|
| Production TS files / LOC | 97 / 43 471 | 101 / 47 139 | 104 / 47 635 | 104 / 48 273 |
| Test files / LOC | 27 / 36 009 | 27 / 39 754 | 27 / 39 935 | 27 / 40 282 |
| `tasks/index.ts` LOC | 8 675 | 9 171 | 9 180 | 9 211 |
| Workspace `index.ts` LOC | 2 453 | 2 820 | 2 903 | 3 235 |
| Workspace engine (`src/core/workspaces/**`) LOC | 3 257 | 3 628 | 3 711 | 4 046 |
| Static edges / cyclic SCC count / largest | 326 / 1 / 10 | 350 / 2 / 11 | 369 / 1 / 12 | 372 / 1 / 12 |
| Runtime incl dynamic: edges / cyclic SCC count / largest | 336 / 1 / 25 | 362 / 2 / 26 | 381 / 1 / 26 | 384 / 1 / 26 |
| APK lock domains (граница ниже) | 9 | 10 | 11 | 11 |
| С native epoch index + refs domains | 11 | 12 | 13 | 13 |
| Recovery CLI routes / distinct actions | 6 / 6 | 6 / 7 | 6 / 8 | 6 / 9 |
| Самостоятельные coordination mechanisms (defined set ниже) | 7 | 9 | 12 | 12 |

Fan-in/fan-out, runtime incl dynamic:

| Модуль | v0.6.5 | `467ad44` | `ada152b` | `13de98a` |
|---|---:|---:|---:|---:|
| tasks/index | 28/17 | 28/21 | 28/22 | 28/22 |
| tasks/workflow | 5/9 | 5/11 | 5/11 | 5/11 |
| tasks/evidence | 11/4 | 14/4 | 14/5 | 14/5 |
| tasks/diagnostics | 2/3 | 2/3 | 3/3 | 3/3 |
| tasks/verification-runs | — | 2/4 | 2/6 | 2/6 |
| workspaces/index | 4/11 | 4/18 | 4/20 | 4/20 |
| work/index | 1/12 | 1/12 | 1/13 | 1/13 |
| work/session | 7/4 | 7/4 | 7/5 | 7/5 |
| agents/index | 13/3 | 14/3 | 14/4 | 14/4 |
| lifecycle-publication | — | — | 9/4 | 9/5 |
| lifecycle-removal | — | — | 2/2 | 3/2 |
| lifecycle-preservation | — | 2/2 | 2/2 | 2/2 |

**Как считались locks.** Девять APK доменов базовой версии: workspace membership, общий per-task, checkout task (active/archive — один класс с разными key), evidence append, baseline journal, review budget, worker-review lifecycle, reconciliation, proposal namespace. Research D добавляет verification journal; `ada152b` добавляет common publication. Два native Git домена (repo/checkout index и refs) показаны отдельно и есть во всех четырех. `.recovery` overlay для локального lock, конкретные task/workspace IDs, exclusive file creation, presence of durable reservation и Windows/Git internal locks не увеличивают число доменов. `task-candidate` в attribution label не посчитан как lock без отдельного sink. Проверочные точки: [common](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/common-lock.ts#L30-L69), [task/epoch](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/index.ts#L4085-L4125), [generic recovery overlay](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/lock.ts#L382-L432), [reconcile](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/reconciliation.ts#L523-L552), [proposal](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/proposals/index.ts#L819-L846), [workspace](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/workspaces/index.ts#L1193-L1223), [publication](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/repository/lifecycle-publication.ts#L94-L129).

**Recovery entrypoints.** Сопоставимые операторские/штатные routes: `task lock recover`, `task recover`, повторный `task verify` для settlement (не путать с `--resume` для reuse PASS), повторный `done`, `workspaces prepare`, `workspaces cleanup`. В `467ad44` добавлена отдельная duplicate-completion action `--keep-run-id`, в `ada152b` rollback, в `13de98a` attestation. Это не девять CLI-команд. `task reconcile` (attach range) и `workspaces preserve` (publish snapshot) не являются settlement дублированного outcome и посчитаны в writer map, не в narrow recovery. [CLI dispatch](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/cli/commands/task.ts#L1416-L1508) · [cleanup](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/cli/commands/workspaces.ts#L229-L264).

**Mechanism count: намеренно заданная таксономия, не число функций.** Исходные семь: (1) checkout lock/write discipline, (2) common task ownership+reservation protocol, (3) topology lock/workspace creation intent, (4) immutable/append & separate budget/session identities, (5) command-local diagnostic snapshot and Git witnesses, (6) claim/done recovery journal/proof, (7) native epoch ref/index transaction. Research D добавляет (8) archive discovery/receipt overlay и (9) verify-run settlement/guardian. `ada152b` добавляет (10) checkout-generation admission, (11) common publication mutex/marker и (12) durable native-removal intent. В `13de98a` receipt quarantine, extra state, retries, scope predicate и attestation расширяют 12, не создавая три новых протокола. Сравнивать это число можно только с той же таксономией.

### C1/C2 и практический вывод

`ada152b` держал общий lock над checkout mutations и native cleanup; frozen suite разделяет checkout-local admission (T) и короткую точку seal (P), не запускает native Git в основном long cleanup path под P. [Старый lock](https://github.com/HaidaDaniel/AgenticProjectKit/blob/ada152b04d28ba16fd65c06e7ef354b7ca8a2f86/src/core/repository/lifecycle-publication.ts) · [текущий T](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/index.ts#L2343-L2364) · [новый cleanup](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/workspaces/index.ts#L2758-L2780). Целевой checkout защищен лучше обычной per-task координации, потому что удаляется весь checkout, а не task. Другие checkouts обычно могут писать во время длительного native remove. Это реальное **поведенческое упрощение области отказа**; состав протоколов, циклическое ядро и практический workflow проще не стали.

AC8 остается конкретно нарушен:

| Путь | Длительная работа при удерживаемом P | Наблюдение |
|---|---|---|
| Manual preserve | Git registration/generation, global inventory/reads, byte capture, hashing и publication | [Preserve](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/workspaces/index.ts#L2660-L2755). При обычном cleanup эта ветка вызвана под target seal, не под тем же длинным P. |
| Removal seal | `canonicalContext` re-resolve including Git evidence рядом с writable intent | [Seal](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/workspaces/index.ts#L2862-L2887). Existing archive T ожидается до P, но Git остается внутри. |
| Evidence append w/ uniqueness | До 10 секунд на per-checkout lock и merged evidence scan | [Evidence](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/evidence.ts#L675-L718). |
| Verification admission / settlement | Локальный journal lock, merged durable evidence, Linux process inspection | [Admission](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/index.ts#L8509-L8522) · [settlement](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/verification-runs.ts#L573-L649). |
| Review/worker session | Ожидание per-run local lock, включая transient cleanup/inspection inside wrapper | [Lock](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/work/session.ts#L333-L352) · [cleanup](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/review.ts#L683-L729). |

Нет основания объявлять доказанный deadlock. Есть нарушение принятого бюджета критической секции и высокий потолок cross-checkout interference. Для короткого релиза: один проверенный порядок acquire, одна явная authority transaction interface (prepare immutable proof вне mutex; внутри конечная validation version/generation/commit), убрать nested waits, не держать P через test/network/native wait. Перенос во всех местах вслепую или «просто acquire наоборот» может создать цикл; сначала матрица acquire edges и тесты с bounded contention. Перемещение файлов для красоты, общий recovery orchestrator, storage rewrite, обрыв SCC, splitting tasks/index — **после релиза**, если сохраняются доказательства parity. Практичный следующий refactor: pure validation helpers для receipt/source witness и ясное разделение terminal state machine, только с измеренным уменьшением работы/ownership branches.


<a id="worker"></a>

## 4. Worker package: сквозной контракт

| Уровень | Freeze behavior | Несогласованность / проверка |
|---|---|---|
| Canonical parser | Парсит Markdown/project schema, включая approval material и typed Verification. | Принял 1 025 коротких критериев (material snapshot 21 831 UTF-16), длинное допустимое имя и context inputs. Содержимое ниже предела snapshot. |
| Material snapshot и baseline | Полный material JSON, отдельный `.length > 100000` при baseline/epoch, hash сравнивается с exact snapshot. [Baseline](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/index.ts#L3557-L3563) | Это лимит полного lifecycle material, не сумма строк в worker constraints. Например, goal, metadata и typed operation входят не так, как в worker strings, а сериализация имеет overhead. Oversize, не проходящий этот baseline, не классифицируется как «валидный для полного lifecycle». |
| Worker precheck | `assertWorkerConstraintsFit(task)` суммирует только четыре projected arrays до имплицитного claim. [Сумма и mapping](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/work/contract.ts#L164-L214) | Не вызываются array-cap, presentation/target/context checks. Порог 100 000 относится к UTF-16 units, не wire bytes. |
| Context selection | Default selection без budget: base/policies + task + level-dependent context/files/allowed, dedupe. [Selector](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/docs/context.ts#L600-L632) | 70 реальных относительных docs path дали 91 context entry. Длинный контекстный путь и длинное разрешенное file rule при level 3 дали >320. Parser/snapshot/preflight PASS, actual producer in-memory FAIL. Не каждое длинное правило становится display path на каждом уровне. |
| Producer / wire | 1 024 элемента **в каждом** authority array; строки nonempty, без усечения; сумма ≤100 000. Title/goal scope presentation 320; task id 120; context max 64 × 320, diagnostics max 16; specific review changedFiles max 64 × 320. [Schema](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/work/contract.ts#L125-L214) · [Context/review limits](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/work/contract.ts#L252-L352) | Test 1 024→package; 1 025→reject **после** claim, task остается `doing`. Title 321 analogous in ordinary CLI. 381 текущих tracked cards проходят независимый in-memory producer + JSON round-trip; не 381 executable end-to-end. LF multiline, 2 016-unit item и 88k-CJK confirmed exact CLI positives. |
| Typed semantics / adapters | `command ?? instruction ?? id` — строка, не структура; prompt несет больше. [Producer mapping](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/work/contract.ts#L200-L208) · [Prompt](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/docs/prompt.ts#L63-L103) | Два canonical accepted checks с одним ID, required `lint` и optional `doctor`, дают одинаковую `["sanity"]` projection, а prompt различает. Corpus: 110 `apkOperation` entries. Это semantic loss **в wire projection**, не доказательство, что Gate потерял проверку: Gate читает канонический контракт. Docs/SDK должны ясно определить, что authoritative. |
| Consumer | Полные readers сверяют package/meta/activation hash и role/subject. Lightweight discovery for workspace binding проверяет metadata/activation projection; dependency `worker package file` здесь не полный proof. [Full](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/work/index.ts#L306-L380) · [Lightweight + full](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/work/session.ts#L251-L322) · [Full session](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/work/session.ts#L385-L453) | Raw file reads и parse прежде shape limits. Развести максимально допустимые bytes incoming wire и UTF-16 material. Отдельно квалифицировать old activated sessions; не менять их hash normalization задним числом. |
| Session publication | `claim → candidate/prompt/budget → package stage/rename → run log → activation`. [Start](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/work/index.ts#L683-L746) · [Publish/activate/error](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/work/index.ts#L782-L904) | Stage rename дает atomic directory publish, не atomic ownership. Клиентам рабочий run доступен только после activation. Наличие package.json без valid activation тоже не успешный handoff. Catch главным образом убирает prepared review, не settle новый implicit claim. |

**Новый end-to-end boundary run: 23 последовательных exact CLI fixtures** (отдельный initialized Git на каждую строку, зарегистрированный synthetic owner, никаких внешних ресурсов). 12 контрольных active packages; 10 корректно подготовленных запусков отклонены **после** claim, во всех 10 State=doing и 0 activation; один oversized full snapshot отклонен с State=todo. Отчет JSON и одноразовый harness приложены.

| Пара/случай | Первый case | Второй case |
|---|---|---|
| Task ID 120/121 | PASS, 1 active | FAIL, doing / 0 |
| Resource ID 160/161 при valid config | PASS, 1 active | FAIL, doing / 0 |
| Known target / unsupported nonempty target | PASS, 1 active | FAIL, doing / 0 |
| Title 320/321 | PASS, 1 active | FAIL, doing / 0 |
| Allowed files 1 024/1 025 | PASS, 1 active | FAIL, doing / 0 |
| Forbidden files 1 024/1 025 | PASS, 1 active | FAIL, doing / 0 |
| Acceptance criteria 1 024/1 025 | PASS, 1 active | FAIL, doing / 0 |
| Verification entries 1 024/1 025 | PASS, 1 active | FAIL, doing / 0 |
| 10/70 task context inputs at level 3 | PASS, 1 active | FAIL, doing / 0 (64 wire max after base paths) |
| Selected path 320/321 at level 3 | PASS, 1 active | FAIL, doing / 0 |
| Full Unicode material 99 999 / 100 000 / 100 001 UTF-16 | 99 999 и 100 000: PASS, 1 active | 100 001: baseline safety refusal, **todo** / 0 |

Для resource registry input limit 240 vs wire resourceId 160: [config parse](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/resources/index.ts#L82-L113) и [worker model](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/resources/index.ts#L261-L291); для task ID [canonical parser](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/index.ts#L792-L801) и [safe lock key](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/common-lock.ts#L18-L24). Строки с target — CLI input failure после claim, не дефект valid task parser. Один намеренно oversized material control подтверждает, что расширять лимит canonical lifecycle для устранения R2 не требуется. No claim leak for **that** refusal in the fixture; separate crash windows still remain.

**Достижимые формы «claimed / active package отсутствует».** Только `implement` может implicit claim `todo`; отдельно существуют продолжения a priori уже claimed задач по review/fix/verify. Не смешивать их в счетчике.

1. **Детерминированные данные/CLI:** любой authority-array >1 024 под material cap, title >320, context >64 или выбранный path >320 (проверено как выше); task ID выше 120 и configured resource ID выше 160; unsupported but nonempty target проходит CLI presence check и отклоняется prompt builder после claim. Статические field-bounds on review changedFiles и handoff/presentation применяются уже к claimed workflows; не включены в количество новых orphan claims. [Shape](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/work/contract.ts#L252-L353) · [Target CLI](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/cli/commands/work.ts#L111-L131).
2. **Динамический state/read:** task lookup после claim, candidate/HEAD/index/authority read, исчерпанный scarce-frontier budget, если snapshot не может подтвердить capacity. Unknown task/owner/resource и precheck отказ, произошедший до claim, не относятся к orphan. Первое подтверждено порядком исходника, не измеренной частотой.
3. **Publication/IO/interruption:** worktree identity/containment, disk/permissions/provider of local IO, target seal/generation check, ошибка между package files и log/activation, внезапное прерывание между шагами. Статически достижимые границы транзакции; не выполнялось моделирование всех сбоев хоста. Повтор `work` может выдать новый run, но не является доказательством settle всех sidecars/spend.
4. **Соседняя команда:** dogfood auto-claim идет до validation его более строгого workflow presentation. Это не второе доказательство worker wire cap, тот же lifecycle antipattern в соседнем пути. [Dogfood order](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/dogfood.ts#L290-L335).

**Одно архитектурное исправление:** `prepareIssuance(material, typed target, context policy, consumer version)` является единым pure plan до claim: parser-backed material bounds, обязательные ссылки на контекст отдельно от display hints, full typed verification или immutable typed snapshot reference, real producer→consumer round-trip. План привязан к task hash/checkout generation и пере-проверяется на commit edge. `commitIssuance` использует явное recoverable claim+issue intent с одним authority transition к ACTIVE: либо active package, либо видимый interrupted state с supported settle для только что полученного тем же intent и всё ещё неизменного claim. Не авто-release прежнюю задачу и не усекать авторитетные списки, changed paths, verification/approval fields. Протокол/result/hash старых активных задач остаются читаемыми. Тест матрица: 1 024/1 025 на четырех списках, точное полное material 99 999/100 000/100 001 с Unicode и JSON overhead, title/context/path/target, modern verification typed + legacy, clean producer/consumer/reload, своя и чужая claim, every durable-stage failure. Такое изменение локально к worker/dogfood transaction, а не оправдание для общей переписи lifecycle.

<a id="recovery"></a>

## 5. Recovery и attestation (0378 AC6)

[AC6](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/.tasks/0378-fence-lifecycle-publication-and-settle-workspace-removal.md#L63-L73) требует original receipt, original generation/registration, guardian quiescence, свежую полную source authority и отказ для неподтвержденных состояний. Для bool override реализация недостаточна как воспроизводимая процедура явно авторизуемого оператора.

| Проверка | Подтвержденный результат |
|---|---|
| Actor attribution и reason | Отсутствуют. CLI передает boolean и не спрашивает `--actor`, `--reason` или операторский proof. В отличие от [claim recovery](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/cli/commands/task.ts#L1416-L1499). [Cleanup CLI](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/cli/commands/workspaces.ts#L229-L245). |
| Exact intent binding | Существующее pending intent привязано к workspace record hash, generation, head и receipt. Boolean не привязан к digest **предварительно показанного** сочетания record/attempt/source/phase; повтор после смены намерения не является тем же разрешением. [Record](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/repository/lifecycle-removal.ts#L16-L28) · [resume](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/workspaces/index.ts#L2906-L2944). |
| Durable audit record | Полей actor/reason/digest/result в intent нет; settlement unlink intent, не отдельная запись подтверждения или refusal. [Intent lifetime](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/repository/lifecycle-removal.ts#L66-L103) · [settle](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/workspaces/index.ts#L3081-L3090). |
| Активный native process | Когда классификатор реально распознал `native-running`, override не работает. Положительный вывод не распространяется на состояния, где процесс нельзя идентифицировать; там `native-unverifiable` шире doc example (например, ошибка проверки на исходном хосте). [Classification](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/repository/lifecycle-removal.ts#L154-L174) · [resume gate](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/workspaces/index.ts#L2912-L2921). |
| Остальные proof requirements | Проверяются receipt archive, generation, head/registration witnesses, quarantine identity и остатки exact tracked/receipt data. Но полная глобальная authority проверяется после дополнительных destructive recovery effects (R5). Нельзя сказать «только quiescence заменена и всё остальное до удаления». |
| Нет pending intent | `--attest-native-stopped --apply` не отклоняется как непригодный: при отсутствии intent проходит обычное fresh cleanup. `--rollback` при том же случае явно отклоняется. [Branch](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/workspaces/index.ts#L2809-L2831). |

Два допустимых решения перед релизом: отказаться от override, если требуется технически доказанная quiescence; либо отдельно утвердить узкие незаверяемые категории, отказ при known live, bind на exact preview digest, устойчивый журнал actor/reason/intent/source observations + outcome и guard на fresh/no-intent/changed-intent. Это **операторское исключение**, а не новая техническая уверенность. В обеих версиях authority recheck ставится перед дополнительным удалением, затем нужен post-check и понятное settlement. Никаких рекомендаций ручного удаления защищенной директории/правки журнала.

**Help/status/attention residuals:**

- Неправильные эксплуатационные инструкции: marker «fences writers that predate it» не верен для marker-blind старых бинарей; устранять их из той же рабочей области отдельно. Rollback предлагается по `!nativeStarted`, хотя подготовительные шаги могли уже убрать receipt-backed runtime; точный rollback нужен только при сохранности живых lifecycle bytes. На 129 status предлагает recovery выше supported ceiling 128. [Marker](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/repository/lifecycle-removal.ts#L123-L135) · [Rollback checks](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/workspaces/index.ts#L2946-L2965).
- Не только wording: malformed intent может быть скрыт `workspaces list` (при fenced writer он предлагается как next action); `status` и `attention` зависят от snapshot, который на смене входов может отказать до полноценного recovery вывода. Отдельная read-only projection для exact recovery reason, never authority on stale data. [List](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/workspaces/index.ts#L2254-L2276) · [status](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/status/index.ts#L502-L525) · [attention](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/status/attention.ts#L210-L243).
- Quarantine boundedness: незнакомый residue отказывается; при некоторых исключениях после directory rename код не возвращает checkout и не называет фактический path (и restoration errors swallowed при unexplained residue), raw bytes одного файла не ограничены так же, как счетчик entries. Штатная ветка `rm`-error возвращает и сообщает location. Оставить fail-closed, добавить bounded read и точный диагноз. [Quarantine](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/workspaces/index.ts#L2983-L3007) · [residue scan](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/workspaces/index.ts#L3109-L3192).
- Косметика отдельно: label архивных sources как native «linked Git worktrees», если результат всё же правильно отклоняет. F05 диагностика перемещения в status отсутствует в receipt-only случае (ошибка остается безопасной, UX не полный).
- Existing test подменяет native attempt identity в disposable fixture; не подтверждает акторную привязку, реальный non-Linux и power loss. [Frozen tests](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/task.test.ts#L16471-L16506). Доказанность `0378 done` не является этим операторским решением.


<a id="a18"></a>

## 6. Performance и A18

**Механизм.** Начиная с `ada152b`, диагностический command snapshot включает полную lifecycle inventory в closing witness; `13de98a` также наблюдает removal-intent state. Истории владельцев читают shard directories и legacy inputs всех источников. Состав, identity и версии файлов (device/inode, mode, size, mtime/ctime) сверяются в конце. Нормальная запись другого worktree делает весь optimistic snapshot устаревшим. `status` дополнительно собирает workspace/UI поля и удлиняет окно. Смена Git/config/index/task/ancestor witnesses дает похожие, но разные отказы. До четырех bounded attempts существуют на прямом ownership read **вне** диагностического snapshot. Это не тот же механизм, что AC8 writer-lock hold. [Snapshot](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/diagnostics.ts#L231-L243) · [Closing](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/diagnostics.ts#L411-L425) · [Inputs](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/repository/lifecycle-sources.ts#L484-L528) · [Ownership](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/agents/index.ts#L439-L476) · [Direct retry](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/index.ts#L6131-L6154).

**Независимое наблюдение из первого прохода:** exact dist, 30 секунд, 8 live дополнительных + primary, 0 архивов, четыре обычных lifecycle cycles, status каждые 2 с. Это controlled workload, не типичная интенсивность реальных пользователей.

| Доля status refusal | v0.6.5 | `467ad44` | `ada152b` | `13de98a` |
|---|---:|---:|---:|---:|
| Регистрация 1/с | 5/15 | 4/15 | 10/15 | 9/15 |
| Регистрация 1/7 с | 5/15 | 7/15 | 6/15 | 9/15 |

Frozen done 0/4 отказов в обоих режимах; `ada152b` 4/4 отказов при 1/с и 0/3 при 1/7 с (одна предыдущая verify не прошла). У frozen ownership change объясняет 1/15 и 6/15 status attempts соответственно, остальное Git/config/task/ancestor. Контроль frozen без одновременных Git/task writes: idle 20/20 PASS, регистрация 1/с и 1/7 с по 10/10 PASS. Малые выборки, возможен phase aliasing; отсутствие отказов в контроле не означает, что эффект отсутствует.

**Опубликованные ряды — не exact frozen.** [0378](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/docs/audits/v066-0378-publication-qualification.md#L136-L188): на прежнем `5031e16` при 24 archived receipts + pending removal 3/4 done refused, но cleanup завершился; при 100 + removal wait p50/p95/max 9.8/16.7/46.5 ms, hold 5.2/64.4/79.0 ms. Старые сборки без сопоставимых spans. Стрессовый p50 включает отказавшие вызовы. [0377](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/docs/audits/v066-0377-authority-qualification.md) при 31 receipts: status p50/p95 1246/1504→704/807 ms, attention 1264/1492→700/824, historical Gate 1668/1981→585/689 на paired warm fixture; на 100+8 старый reader отказался, это не latency ratio. Точный дополнительный proof-inclusive прогон ниже; physical workflow и p95 на production host этими рядами не доказаны.

**Новый exact proof-inclusive archive probe:** штатный tracked harness `docs/research/v066-roadmap/repro/archive-qualification.py`, одинаковый вход для `467ad44` и `13de98a`, 20 000 разных diagnostic-only records плюс один настоящий historical completion. 31 receipt / 0 extra live (~14.01 MB): обе сборки дали Gate PASS с идентичными subject и evidence set. Gate 2267→1028 ms, peak RSS 206292→140280 KiB, parsed JSON 80331→20046, вызовов Git 16→23; status 2011→1353 ms, Git 48→56; attention 1972→981 ms, Git 48→56. Это **по одному профилированному вызову**, не p50/p95 и не установившийся performance benchmark; фоновые проверки выполнялись параллельно. 100 receipts + 8 extra live (~14.05 MB): старый Gate отказал из-за неполного inventory, frozen PASS с **тем же** proof (1226 ms). Сравнение времени с ранним отказом некорректно, даже если старые status/attention вернули exit 0. 20k diagnostic-only records не означают 20k авторитетных completions. Raw counters и dist digests в архиве. `python3 docs/research/v066-roadmap/repro/archive-qualification.py --receipts N --live M --records 20000 --samples 1 --candidate-cli <dist>/cli/index.js --expect-candidate complete` с `APK_CLI` pointing to checkpoint and `NODE_BINARY` pinned.
 
| Малый репозиторий, 7 запусков без конкуренции, published p50 ms | v0.6.5 | `467ad44` | `ada152b` | `3ee93b8` (не frozen) |
|---|---:|---:|---:|---:|
| status | 495 | 539 | 432 | 459 |
| claim | 195 | 205 | 237 | 244 |
| verify | 331 | 436 | 507 | 504 |
| done | 484 | 551 | 609 | 623 |

**Новый practical smoke без свежих регистраций:** exact frozen, три независимых disposable trials, два уже зарегистрированных агента на разных APK worktrees, штатные prepare (включает claim) → commit → verify → done; startup stagger 6 s, паузы 5 s, 12 status polls с паузой 2 s. 24 archives (~16 KiB: один настоящий prior proof и 23 пустых диагностических receipts), без одновременного cleanup. Idle controls 15/15 PASS. Во время обычных lifecycle изменений status 27/36 PASS: 8/36 отказали именно на ownership journal witness и 1/36 на .tasks; это не только стресс с регистрацией каждую секунду. Prepare и verify 6/6, done 5/6: единственный refusal первого trial был Gate blocked, но лог первого запуска не сохранил причину ниже subject, поэтому не приписываю его A18. Два следующих прогона с полной диагностикой дали done 4/4. Старый historical proof сохранился во всех трёх. Изменяющаяся latency и три short trials не задают производственную частоту, а показанный эффект достаточен, чтобы не принимать deferral без operational test. Raw JSON + benign runner в пакете.

**Disposition:** условно `ACCEPTABLE_WITH_EXPLICIT_OPERATOR_APPROVAL` после realistic archived replay; не automatic defer. Если обычный done не восстанавливается поддерживаемым повторным входом или status практически непригоден, `MUST_FIX_BEFORE_V066`. Минимальный вариант только для чистого status/attention: **один** полный recapture на типизированный transient input change со строгим elapsed cap и небольшим jitter; не для real ambiguity/corrupt data/limits, не replay mutator. Сократить окно общим immutable discovery и выносом presentation-only наблюдений (пометить время, не считать proof). Не исключать другие worktrees, receipts, subject checks, не использовать stale view для удаления.

**Локальный тест:** 4 refs (+ exact исправленный), Node 22.22.1/pnpm10.28.1/Git2.56.1, одинаковые disposable POSIX copies, 5–10 alternating seeds/phase offsets. Idle; typical: 2–4 заранее зарегистрированных agents, claim/verify/done с 10–30 с между командами и умеренным polling; stress: +8 live, регистрация 1/с, status 2 с, 4 цикла за 30 с, 0/24/100 receipts с/без одного 60 с pending removal. Записывать typed refusals, attempts, p50/p95 только successful отдельно, wait/hold, membership/proof digests, intent/claim outcomes, quiet-window retry и proof oracle. Порог согласовать заранее; предложение: typical status ≥99% после bounded recapture, обычные done settle без ручной правки; ноль false PASS/loss/duplicate/hanging reservations. [Published performance goals](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/docs/research/v066-roadmap/performance-targets.md).

<a id="findings"></a>

## 7. A01–A18, F01–F09 и residuals

A-ID не привязываю к догадке по сходству. [0378 scope](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/.tasks/0378-fence-lifecycle-publication-and-settle-workspace-removal.md#L14-L16) · [поименованное amendment](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/docs/audits/v066-0378-publication-qualification.md#L105-L133). A14 уточнен против первого отчета: 0382 прямо относит его к hosted Quality / coverage.

| ID | Disposition |
|---|---|
| A01 | PARTIALLY_COMPLETED; native/residue conditions reviewed, R5/R7 remain. Original A01 replay unavailable. |
| A02 | PARTIALLY_COMPLETED; lock narrowing observed, AC8 does not hold at all writer edges. |
| A03 | BLOCKED_BY_MISSING_LOCAL_EVIDENCE for exact finding; 0378 amended scope names it. Related writer/cross-checkout analysis done. |
| A04 | PARTIALLY_COMPLETED; source admission, seal and nested guards rechecked; R1/R6. Original witness unavailable. |
| A05 | PARTIALLY_COMPLETED; F02/F03 matrix not exhaustively replayed, multi-stage proof open. |
| A06 | CHANGES_REQUIRED; worker universal issuance fails and wire loses typed semantics. [Worker](#worker). |
| A07 | BLOCKED_BY_MISSING_LOCAL_EVIDENCE for exact finding; visible native/help/attention obligations audited. |
| A08 | PARTIALLY_COMPLETED; relocate refuses, restores proof on return, receipt-only diagnosis absent. |
| A09 | PARTIALLY_COMPLETED; 33→32 proof-preserving recovery demonstrated; 129 guidance contradicts ceiling. |
| A10 | PARTIALLY_COMPLETED; published diagnostics-only claim, original approval/reasons not independently verified. |
| A11 | BLOCKED_BY_MISSING_LOCAL_EVIDENCE; no verified exact definition. |
| A12 | BLOCKED_BY_MISSING_LOCAL_EVIDENCE; scope inclusion does not tell whether original residual was cosmetic or authority-affecting. |
| A13 | PARTIALLY_COMPLETED; ownership/digest/ambiguity tests inspected and ordinary exact targeted tests passed; original mutation runs/five red cases not replayed. |
| A14 | PARTIALLY_COMPLETED; [0382 goal](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/.tasks/0382-select-the-hosted-release-candidate-by-repository-variable-and-fit-canonical-cov.md#L14-L16). Same-input branch equivalence contradicted, exact hosted proof absent. |
| A15 | BLOCKED_BY_MISSING_LOCAL_EVIDENCE; missing exact finding and residual report, not inferred from C6. |
| A16 | BLOCKED_BY_MISSING_LOCAL_EVIDENCE; definition not independently verified. |
| A17 | BLOCKED_BY_MISSING_LOCAL_EVIDENCE; definition not independently verified. |
| A18 | PARTIALLY_COMPLETED; explicit approval conditional on typical-load and recoverability recheck, not automatic defer. |

| F | Revalidation / remaining boundary |
|---|---|
| F01 | Paired small valid-proof fixture old Research D/frozen PASS/PASS 31 archived; refused/PASS 32,33,100+8 extra live; same subject/evidence when eligible. ~0.72–0.75 MB для первого ряда; новый 20k diagnostic-record probe при 31 и 100+8 подтвердил тот же proof, see [A18](#a18). Specific supported 33→32 recovery kept proof. |
| F02 | Not closed: migration R1; additional reserved/late admission edges need scoped qualification. No newly observed loss. |
| F03 | Not closed: final conflict check fails closed, but R5 precedes it with destructive resume effects; multi-writer validation/settlement not atomically proof-bound. |
| F04 | Bounded archive inventory reduces exhaustion; physical retention/compaction/thousands outside scope, no deletion approval. |
| F05 | Correct same-instance/path boundary: moved repository refuses and restored path recovers original proof. UX diagnosis missing in receipt-only case. |
| F06 | Unknown marker refusal verified for ordinary register; old binaries marker-blind; R1 still same-version gap. |
| F07 | Published paired 0377 improved at 31 archives; new exact 20k diagnostic-record pair reduces parse work and peak RSS on one fixture but Git count increased. Broader p95, real downstream bytes and Git-reduction target not verified. |
| F08 | Positive historical reuse and tests for ownership/digest/ambiguity. Original records and mutation runs unavailable. |
| F09 | Long/multiline goal improved in actual CLI and round trips; C5 other bounds remain. |

[Original F catalogue](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/docs/research/v066-roadmap/disposition.md) · [C5](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/docs/audits/v066-c5-worker-package-qualification.md) · [C6](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/docs/audits/v066-c6-hosted-quality-qualification.md). [Recovery](#recovery) distinguishes cosmetic residuals from incorrect operator instructions.


<a id="legacy"></a>

## 8. Legacy, downstream, scope и 0361

### Legacy 0354/0355/0356/0362

| Task | Frozen tracked state/edge | Что подтверждено и не подтверждено |
|---|---|---|
| [0354](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/.tasks/0354-record-lifecycle-integrity-reproduction-and-v066-architecture-decisions.md) | done, Depends none | Original completion file/event not accessible. |
| [0355](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/.tasks/0355-gate-done-tasks-on-the-persisted-completion-record-instead-of-live-head.md) | done, Depends 0354 | Тот же пробел; tracked card не байты completion. |
| [0356](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/.tasks/0356-journal-verification-run-start-and-terminal-outcomes-durably.md) | done, Depends 0354,0355 | Original run/evidence set not validated. |
| [0362](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/.tasks/0362-make-the-historical-done-gate-honor-the-persisted-completion-record.md) | done, Depends 0354,0355 | No asserted original completion-time snapshot, digest or immutable chain. |

[Historical Gate](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/tasks/gate.ts#L644-L743) требует реальный старый completion record и persisted policy snapshot для re-proof; current policy не подставляется. В предыдущем независимом disposable replay exact v0.6.5 старый completion PASS на своем Gate. `13de98a` refusal только по missing completion-time policy, hashes старых journals unchanged, новый dependent completion и его Historical Gate PASS. Это свидетельствует о **границе форматов** и допустимом пути для новой работы, но не идентифицирует четыре реальных записи и не доказывает отсутствие любой иной регрессии по ним. Разрешимое exception в 0361 должно быть по перечисленным originals/hash/reason, distinct current guarantee test, без изменения journal/rewrite/synthetic PASS.

### Downstream и cold install

- Репозиторные pins, проверенные read-only на наблюдаемых commits: Nuts Garden (`2f01b148`, APK 0.6.5), Translator Agent (`34795e49`, 0.6.4), Media Core (`8b68cf22`, 0.6.4). Это package pin, **не** идентификация локально запущенного бинаря. Править ничего не нужно. Published [4-reader matrix](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/docs/releases/v0.6.6-compatibility-matrix.md#L61-L97) дополнительно включает Release Watcher v0.6.3 и реальные redacted local evidence fixtures; это не наблюдение из этого аудита.
- Новая независимая проверка **реального публичного Media Core Git tree** [`8b68cf2245f63900e14b1b9c82a19d583683eb0d`](https://github.com/HaidaDaniel/media-core/commit/8b68cf2245f63900e14b1b9c82a19d583683eb0d) в full-history disposable read-only checkout, Git2.56.1/Node22.22.1: old released APK 0.6.5 comparator и `13de98a` оба `tasks --all --json` exit 0, 96 одинаковых task IDs и states (95 done, 1 canceled); frozen добавляет `legacy/unknown` для всех 95. `status --json` byte-identical, inventory complete, 0 warnings. `task gate 0096` exit 1 в обоих; frozen прямо говорит «done, completion record отсутствует», старая сборка перечисляет no claim baseline/evidence. Worktree чист до/после. В публичном клоне нет private/ignored journals и локальных receipts; Comparator v0.6.4 (точный pinned tag `f52d3d6`) отдельно проверен: выводы tasks/status/Gate идентичны comparator 0.6.5. Это read-only compatibility sample, не downstream live re-proof.
- **Release Watcher** [`46c6a87c878e705d13c41068b26fc826dd379124`](https://github.com/HaidaDaniel/release-watcher/commit/46c6a87c878e705d13c41068b26fc826dd379124), полный committed checkout. Exact released pin v0.6.3 (`aee63e9`) и frozen оба `tasks --all --json` / `status --json` exit 0, status byte-identical. 29 cards: 24 done (у frozen `legacy/unknown`), 2 blocked, 2 todo, 1 canceled. Git чист до/после; live evidence и native worktree compatibility не проверялись.
- Новый cold install audit smoke: pack с frozen source/dist, fresh pnpm store вне Git, 127 package tar entries; SHA-256 `b3ac3dc1bd4fa165c9e774ad82e084f61776a128526f90b8fdea0c66590769de`. Три aliases печатают **0.6.5** (версия замороженного кандидата до выпуска), `init`, `sync --write`, `sync`, `lint --json` exit 0 в пустой disposable папке; lint parsed 1 task, no errors. Это не cold-install будущего tagged v0.6.6, не publish, и не PASS формального 0361.

### Integration, scope и отдельная 0361

Доступна полная публичная Git history: `git merge-base --is-ancestor ada152b 13de98a` PASS; [corrective ancestry](https://github.com/HaidaDaniel/AgenticProjectKit/compare/ada152b04d28ba16fd65c06e7ef354b7ca8a2f86...13de98a29b1f080f29f7db4ab7ebbb041490264f). `0378` [published scope/owner amendment `e13f7cc`](https://github.com/HaidaDaniel/AgenticProjectKit/commit/e13f7ccae766ffc69fd438537fc7cb3ac00ee764) реально расширил разрешенные тесты/status/docs, добавил AC6/8 и требования canonical. `a358ac6` добавил attestation, но AC6 не переписан как exception. Три observed completion commits [0378 `3b801c6`](https://github.com/HaidaDaniel/AgenticProjectKit/commit/3b801c6423e6d8d2ee1ab877d2dac2eed121c22a), [0381 `6194584`](https://github.com/HaidaDaniel/AgenticProjectKit/commit/6194584d6e04530ee636b62862098eb0036fc197), [0382 `13de98a`](https://github.com/HaidaDaniel/AgenticProjectKit/commit/13de98a29b1f080f29f7db4ab7ebbb041490264f) меняют только соответствующий tracked task card; это lifecycle bookkeeping, не отдельный независимый PASS. Практические implementation paths совпадают с назначением групп C1–4 (src/dist/docs), 0381/C5 (worker/CLI/tests/dist), 0382/C6 (workflow/package/docs). Полный compliance по task epoch, pre/post Git tree witness, original reviews и примененному digest не вытекает даже из корректного Git diff; нужна проверка локального журнала. Роль автора коммита не доказательство оператора, скорректировавшего authority.

Tracked deps: `0375 → 0376 (+0374) → 0377 → 0378 → 0382 (+0380)`; `0374 → 0379 → 0381`; 0380 входит merge ancestry [`904aad7`](https://github.com/HaidaDaniel/AgenticProjectKit/commit/904aad7). Все карты стоят done, но опубликованный [0361](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/.tasks/0361-qualify-the-lifecycle-sprint-externally-and-release-v066.md#L1-L16) todo/unowned и deps заканчиваются 0374. Перед открытием 0361: включить обязательные successors 0375–0382 (явно или доказанно transitive) и новые mandatory fixes/qualification; preserve A–F, v0.6.2–0.6.5 regressions, old/new consumer install, read-only downstream, independent review + Live/Historical proof, source/dist parity, exact hosted SHA. 0361 уже упоминает exact hosted job и pre-tag/post-tag; это не значит, что proposed file проверен.

Unverified local `0361.proposed.md`: заявлен SHA-256 `26b47e54b2ede6722e8b3510338e7b132d8c88d50acab81aa5414ce9e0307cdc`. Не вижу оригинал файла или applied epoch, не воспроизвожу digest из текста. В частности, [старый preview](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/docs/research/v066-roadmap/0361-amendment-preview.txt) относится к другой редакции.

**Supported settlement, не действие сейчас:** сначала read-only определить настоящий task state/owner, registry, common reservation/checkout binding, original completion journal и действующий authorization. Если реально существует живой claim, не подменять его transfer: согласованное release/handoff владельцем либо только supported `task recover` preview и separately approved actor/reason при проверенном stale state. Затем versioned contract preview/epoch с точным proof/digest в правильном managed checkout; не править .tasks вручную и не переиспользовать старый digest. Локальный оператор должен сверить точный proposal checksum и trace примененного epoch. Freeze version/docs **до** pre-tag exact proof, tag peel и (позже) fresh outside-Git installed artifact отдельны. Не создавать tag/release/CI run для этого аудита.


### Tracked scope supplement (separate from authorization)

Path diff over each exact task epoch's visible commit endpoints and allowlist; excludes only that task's own bookkeeping card in the outside-allowlist count. 0378 `e13f7cc → 3b801c6`: 32 changed paths, outside 0. 0380 `9935b68 → 2cf89d5`: 3, outside 0. 0381 `c0d99c1 → 6194584`: 9, outside 0. 0382 `bff766b → 13de98a`: 7, outside 0. JSON in evidence. Snapshot range comparison is not verification of scope of every intermediate uncommitted change or of live task ownership/access; no general approval inferred.


<a id="ci"></a>

## 9. Canonical CI, C6 и classification

### Что можно доказать про первый запуск

Первый frozen прогон: `quality:static` PASS (typecheck, lint, 36 docs tests, docs consistency); `quality:ci` exit 1, 1 305 source cases, 1 173 PASS, 132 FAIL, 0 skips. Это не 132 подтвержденные регрессии. В доступном окружении сохранился raw coverage corpus, **не** полный per-test stdout/JSON первого запуска. V8 execution ranges не содержат имен, assertions и исходов тестов. Недопустимо сопоставлять с новой таблицей только потому, что суммарные числа близки или даже совпали. Если нужен буквальный item-by-item оригинала, его статус `BLOCKED_BY_MISSING_LOCAL_EVIDENCE` до первого полного stdout; ниже отдельный новый доказательный прогон.

**Проверенный mechanism:** в default sandbox temp неполная синтетическая `/tmp/.git` видна файловому обходу, но Git не может разрешить worktree (exit 128). Guard ошибочно с точки зрения fixture, но намеренно fail-closed с точки зрения реального Git, классифицирует unproven, а не ordinary non-Git. В нейтральном temp без ancestor marker те же биты и toolchain запускаются штатно. Два matched focused runs: 1/14 «зеленый» в default temp, 14/14 в нейтральном. В выборке ordinary work claim/session, dogfood, non-Git verification, archive, safety diagnostics, status variants, standard C5, migration/analytics; полноценный Git worktree control проходит в обеих. Released 0.6.5 и frozen оба давали work exit 1 и task todo в сломанном temp; оба exit 0 и doing в нейтральном. Evidence files в приложении. Не исправлять production guard ради искусственного Git fixture.

Подтвержден **отдельный pre-existing test harness defect**, не причина всех красных тестов: [selector](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/package.json#L36-L44) выбирает `audit.test.ts`, `lint.test.ts`, `quality.test.ts`, а [audit imports](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/src/core/audit/audit.test.ts#L9-L10) side-effect импортируют последние две suites снова. В tagged v0.6.5 поведение то же; positive probes дают 1 запуск standalone и 2 при двойном выборе, 16 lint +21 quality top-level cases. Это влияет на число исполнений и стоимость, не квалифицируется как новый production defect; не вычитать одинаковые имена без occurrence index и не обещать выигрыш coverage/memory до paired run.

### Hosted C6

[Frozen workflow](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/.github/workflows/quality.yml#L3-L114): standard PR merge/test event SHA или main push; exact-head job только same repo PR + non-empty matching repo variable; explicit target checkout и сравнение HEAD, `persist-credentials:false`, contents read, Node 22.22.1/pnpm 10.28.1. Ubuntu-latest runner image и Actions major tags не являются immutable pins, Git version на hosted не закреплена. Не переопределять normal merge proof как exact-head proof. Проверено read-only на момент отчета: PR/push Actions runs по exact SHA вернули пусто; public GET check-runs HTTP 200 total 0, legacy status HTTP 200 pending/no contexts. Actual repo variable и полноценная PR attempt не проверены. Не запускал Actions и не менял settings.

**Coverage same-input parity (из первого аудита, exact red run):** 931 valid raw JSON, 3 611 232 047 bytes, 222 598 script records; hashes не менялись. Sync и async дают 104 одинаковых files, lines/statements 43 594/48 271, functions 1 579/1 616. Но reported branches 13 521/16 566 (81.61%) sync и 13 592/16 640 (81.68%) async: **+74 modeled, +71 covered, 37 file summaries changed**. Debug replay не показал пропусков raw JSON/merge input в наблюдении; в обоих режимах missing temporary source scripts/dependency maps warnings; не доказано, что игнорируются покрытые файлы. На отдельном маленьком корпусе 6 snapshots sync был stable при replay order, async менял branch mapping в 20/20 forward и 19/20 reverse наблюдениях. Strict percentage/branch-model equivalence опровергнута. Это не перенос цифр на hosted corpus. [Published C6 different input/host](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/docs/audits/v066-c6-hosted-quality-qualification.md).

### Как локально воспроизвести CI

В disposable ordinary Linux clone, не в рабочем checkout; зависимости frozen, не ослаблять thresholds и не исключать тесты. Temp находится вне любого Git ancestor, не внутри checkout.

```bash
set -euo pipefail
git checkout --detach 13de98a29b1f080f29f7db4ab7ebbb041490264f
test "$(git rev-parse HEAD)" = 13de98a29b1f080f29f7db4ab7ebbb041490264f
test "$(node -v)" = v22.22.1
test "$(pnpm -v)" = 10.28.1
pnpm install --frozen-lockfile
tmp=$(mktemp -d "$HOME/apk-066-fixtures.XXXXXX")
p=$tmp
while :; do
  test ! -e "${p%/}/.git" || exit 1
  test "$p" != / || break
  p=$(dirname "$p")
done
if git -C "$tmp" rev-parse --show-toplevel; then exit 1; fi
env -u NODE_OPTIONS -u NODE_V8_COVERAGE -u NODE_USE_ENV_PROXY TMPDIR="$tmp" \
  pnpm quality:ci 2>&1 | tee ../apk-066-source-and-coverage.log
```

Записывать ожидаемые 36 docs/1 305 source, exit status и исходные thresholds (lines 90/functions 95/branches 78/statements 90), c8 version, runner FS/heap. Не объявлять PASS при числах coverage на red run; хранить stdout с **каждой** failed spec; raw summaries и metadata отдельно. Для ровно определенных focused patterns и вариантов окружения см. файл CI classification в приложении. Новые прогоны описаны ниже, отдельно от первого 132.




### Завершённый paired source replay: 132/132 новых failure events классифицированы

Новый source-only запуск с обычным cloud marker: **1 305 executed; 1 173 PASS; 132 FAIL; 0 cancelled/skipped; exit 1; 845.309 s source**. 129 distinct names и три повторных lint event из-за selector duplication. 37 failure events проверены индивидуальным A/B тем же frozen кодом (default 0/37, neutral 37/37; отдельный Git control PASS в обеих). Остальные 95 несут прямой Git/identity diagnostic с paired representatives. Все 132 привязаны к environment в **этом** прогоне, не к previously missing original event names.

| Категория | New default-sandbox events | Что доказано |
|---|---:|---|
| Confirmed production regression | 0 | Не обнаружена **среди этих test failures**, а не «production без дефектов». |
| Existing test defect | 0 primary causes | Три повторных failure events — двойной выбор lint; 37 избыточных test executions — отдельный inherited harness finding. |
| Cloud filesystem/environment limitation | 132 | Synthetic Git marker/authority failures: 37 matched tests и 95 explicit diagnostics. |
| Missing dependency | 0 | Frozen dependency install выполнен, ни один failure event так не классифицирован. |
| Git fixture limitation | 0 separate root cause | Git discovery проявляет marker effect; уже посчитано в environment. Настоящий Git control проходил в обоих. |
| Timeout | 0 | 845.309 s — measured duration нового source run, не timeout. |
| Unknown | 0 for this replay | Подлинные 132 оригинала не идентифицированы по именам из-за отсутствия первого stdout. Совпадение агрегатов существенно подтверждает механизм, не доказывает полное совпадение событий. |

По семействам: status/registry/reporting 11, package/session 10, task creation/inventory 29, archive/Git inspection 20, backlog 14, lint/discovery 8, lifecycle proof/verify 40. Приложенный TSV — один ряд на каждое событие с occurrence, exact test name, source, literal diagnostic, evidence basis и duplicate flag. Raw logs, fixed command recipe и сравнения приложены отдельно.


### Завершённый нейтральный `pnpm quality:ci`: PASS

Проверен ровно `13de98a29b1f080f29f7db4ab7ebbb041490264f`, Git tree `568652f1f0b8318c2404324d55428ec8b7b01d7f`, чистый checkout. Node 22.22.1, pnpm 10.28.1, Git 2.56.1, c8 12.0.0, frozen dependencies, нейтральный Linux temp, без heap override runner. **Exit 0, 16m31.735s**. Typecheck, lint, 36/36 docs, docs consistency, **1305/1305 source, 0 fail/cancelled/skipped** (source 892.883 s). Никаких test exclusions. c8: 104 source files; lines/statements 44 154/48 271 (91.47%), functions 1 589/1 618 (98.20%), branches 14 054/16 959 (82.87%); все пороги прежние. Лог, summary и exit receipt в приложении. Это закрывает независимую **локальную каноническую** проверку C3, не hosted job, не byte-equivalence coverage maps и не содержательные release blockers.


**Дополнительный paired c8 replay на этом зелёном прогоне:** 988 исходных V8 JSON, 3 832 207 078 bytes; digest манифеста raw files одинаков до и после. С теми же include/exclude sync и async дали 104 одинаковых файлов и одинаковые строки/statements/functions, но ветви **13 986/16 889 (82.81%) → 14 054/16 959 (82.87%)**, +70 total/+68 covered, 36 file summaries отличаются. Async replay совпал с canonical async summary в суммарных counts. Обе модели выше неизменного branch threshold 78%; strict equivalence теперь опровергнута и на полном зелёном корпусе. Совпадение исходного инвентаря и всех итоговых файлов не доказывает внутреннюю эквивалентность range normalization; нет наблюдаемого исчезновения файлов из отчёта. Raw input digest и обе итоговые таблицы приложены.




<a id="local"></a>

## 10. Required local validation и corrective roadmap

### Ближайшие шаги

1. **Release blockers, отдельный следующий кандидат.** R1 guard для migration input identity/optional legacy transition, R5 full current authority **до** дополнительных destructive effects, R6 lock ordering и короткий commit edge, R7 technical quiescence либо отдельно согласованный auditable exception. Не объявлять «одна версия» достаточной без матрицы всех production writers. Guard на запись не обеспечивает сам по себе destructive authorization. Исправить неверные next steps/diagnostics R3 одновременно с behavior, а не копировать generated help дословно.
2. **Worker R2.** Unified material/typed consumer/preflight и recoverable issuance для implicit claim, no clipping и legacy session compatibility. Конкретный критерий: отказ valid wire preflight **до** new claim; поздний сбой оставляет auditable recoverable intent, а не потерянного владельца с пустым run.
3. **Qualification R4.** Exact local canonical rerun в нормальной Linux среде по рецепту [CI](#ci); independent approval of stable async coverage rubric или deterministic merge, при сохранении сырых counts и unchanged thresholds. Нужны доказанный exact hosted run и отсутствие source/dist drift.
4. **Targeted regression, не rewrite.** Native resume (intact/sealed, interrupted, known active, unverified, # of receipts), operator guidance, legacy migration, writer matrix event/durable outcome, review/decision settlement, A18 typical-load. Усилить политику тестов readiness 0378 и consumer round-trip.
5. **0361 только отдельно.** Получить immutable local evidence, подтвердить legacy/approvals and actual proposal, разрешить подтвержденные blockers, qualified exact hosted SHA; отдельное финальное решение оператора о старте/публикации. Не создавать synthetic historical PASS.
6. **После релиза (v0.6.7):** ослабить связанность SCC/выделить чистые lifecycle/read modules, убрать явный двойной запуск test suites с parity, собрать повторяющийся diagnostic formatting, оценить generation-aware read optimization и larger archive performance. Не заменять JSONL/Git authority большим рефакторингом без конкретного выигрыша и proof parity.

### Локальному аудитору

- Скопировать только read-only экземпляры трех пакетов из исходного §2. Для A01–A18 восстановить ID⇄severity⇄raw test⇄disposition; отдельно загрузить A12/A15 и полный набор предыдущего независимого review residuals. Для четырёх legacy задач приложить минимальную выборку (immutable completion IDs/hashes, candidate, evidence set, missing policy field/report, byte-compare) без правки .agentic. Передать точные старые artifacts в ту же read-only процедуру. Публичные результаты этого отчета остаются валидными, но не закрывают локальные пункты.
- Прогнать существующие repository A–F и H/V regression сценарии в чистых disposable repos с проверенным изолированным process/runner namespace и explicit scope, с exact candidate dist + tagged baseline. Оригинальные harness содержат управление процессами и удаление disposable worktrees; не запускать их над рабочим checkout. [Catalog A–F](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/docs/audits/2026-12-07-lifecycle-integrity/README.md) · [H/V follow-up](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/docs/audits/2026-12-08-lifecycle-corrective.md) · [0376 regression foundation](https://github.com/HaidaDaniel/AgenticProjectKit/blob/13de98a/docs/audits/v066-0376-regression-foundation.md). Ожидание verified non-synthetic old/new Gate, durable started/terminal, no orphan native verify, consistent eligibility (incl ignored files), exact-byte preservation; исходные red cases приложить отдельно.
- Для scope/completion: using supported read-only inspections from exact correct checkout, сверить 0378 amendment epoch/reviewer independence, missing local A12/A15/five C3 cases, точный SHA-256 0361 proposed и its approved preview, current claim/reservation, tag history. Ожидание: clear proof, никаких guessed handoff. За пределами Linux/POSIX отдельно окружения, не аналогия.
- Для exact source/dist parity на **одноразовом** detached клоне: `pnpm build` использует tracked clean-dist; затем `git diff --exit-code -- dist` и сохраненный exit status проверки, включая untracked/ignored:
  ```bash
  dist_status="$(git status --porcelain --untracked-files=all --ignored=matching -- dist)" || exit 1
  test -z "$dist_status" || { printf '%s\n' "$dist_status"; exit 1; }
  ```
  Проверка `test -z "$(git status …)"` без отдельной обработки exit status может принять пустой stdout на ошибке Git за success; это касается task verification и некоторых проверок workflow. Git version/FS/profile должны быть записаны. Отдельно запустить read-only/downstream staged smoke на разрешенной копии, не upgrade.
- Для hosted: записать `APK_RELEASE_CANDIDATE_BRANCH` selection/PR event/ref/actual checked SHA/workflow run/job/attempt/threshold/output. Ожидать completed `success` именно head job; merge job отдельно, skipped/unset not PASS. Пути UI/owner settings менять только при отдельном разрешении.
- Для contention/A18: [см. exact план](#a18); согласовать typical acceptance и operator decision до выполнения, а не ретроактивно.

### Оставшиеся решения, требующие оператора

- Сохраняем ли техническую quiescence как безусловное требование или явно согласуем узкую authorizable exception с доказуемой привязкой/журналом. До решения — fail closed.
- Поддерживаемый deployment envelope: one qualified mutator, same repo instance/POSIX, исключение старых бинарей как operational precondition, а не свойство marker; upgrade old readers отдельно.
- Достаточна ли стабильная/документированная coverage semantics async или требуется эквивалентность. Успешный числовой threshold сам не отвечает на это.
- A18 typical recovery threshold; возможность переносить DX/throughput остатки после того, как типовые операции доказанно восстанавливаются.
- Исключение для четырёх реальных legacy records и release contract 0361, только после original evidence/digest. Ни это, ни текущее `CHANGES_REQUIRED` не являются разрешением тега.




## 11. Итог для exact SHA

**`CHANGES_REQUIRED` для `13de98a29b1f080f29f7db4ab7ebbb041490264f`.** Независимый neutral canonical PASS снимает вопрос о 132 наблюдениях нового cloud replay, но не закрывает C2/C1 writer/recovery invariants, C5 post-claim issuance и обязательный exact hosted job. В истории нет основания приравнивать `done` карточек к выпуску или к доказанному выполнению всех AC. Вычитающего рефакторинга ядра не произошло: reader на архивном fixture стал эффективнее, а поведение cleanup локализовано, но число механизмов/циклическое ядро не уменьшились. Исправить узкие границы, не переписывать систему.

Проверки, которые зависят от локальных originals (A01 reproducer, A12/A15 и прочие недоступные ID/residuals, 4 completion records, 0361 proposal/epoch) и непредоставленных платформ, оставлены с соответствующими статусами [в ledger](#ledger). Нет доказанной фактической потери данных, нет оснований объявлять production fully ready. Production, contracts, release state и downstream неизменны; 0361 не начинать на этом SHA.

