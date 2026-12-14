# R03 — Локализация блокировки и продолжение независимой работы

**Точный tag:** `51019449393cf337a1e673926853df79176ae186`. **PROTOTYPE_REQUIRED.** Scope — одна локальная Git common directory с поддерживаемыми writers. Не production change.

## Что ограничено уже сейчас

| Операция | Граница сегодня и действие |
|---|---|
| Чужая запись в checkout, который удаляется | [Checkout generation/path fence](https://github.com/HaidaDaniel/AgenticProjectKit/blob/51019449393cf337a1e673926853df79176ae186/src/core/repository/lifecycle-publication.ts#L95-L113) запрещает запись именно target checkout. Сохраняем это. |
| Lifecycle publish из другого checkout | [Admission + common short publication lock](https://github.com/HaidaDaniel/AgenticProjectKit/blob/51019449393cf337a1e673926853df79176ae186/src/core/repository/lifecycle-publication.ts#L45-L75) и [withLifecyclePublication](https://github.com/HaidaDaniel/AgenticProjectKit/blob/51019449393cf337a1e673926853df79176ae186/src/core/repository/lifecycle-publication.ts#L130-L172) не держат этот lock на протяжении Git/долгих проверок. Readable pending intent сам по себе не fencing других root; конкуренция за короткий lock и смена witness всё же могут вызвать отказ/retry. |
| Независимая задача, которой нужны полный snapshot/Gate | [Source view](https://github.com/HaidaDaniel/AgenticProjectKit/blob/51019449393cf337a1e673926853df79176ae186/src/core/repository/lifecycle-sources.ts#L274-L310) подменяет источник target только проверенным receipt при preserved. Missing/corrupt intent/receipt или conflict не разрешает построить искусственно полный scope. Sealed без receipt остаётся live-source. |
| Второй cleanup | [Workspace lock + singleton intent](https://github.com/HaidaDaniel/AgenticProjectKit/blob/51019449393cf337a1e673926853df79176ae186/src/core/workspaces/index.ts#L2820-L2872): даже disjoint B удерживается, если A native-unverifiable. Это логический persistent head-of-line, не просто ожидание короткого lock. Выше operating cap возможность убрать B важна для возобновления prepare. Нет доказательства глобальной остановки всех writer paths. |
| Отдельный repository | Не тот же lock/authority. Существующий [тест независимого repository](https://github.com/HaidaDaniel/AgenticProjectKit/blob/51019449393cf337a1e673926853df79176ae186/src/core/tasks/lifecycle-worktree.test.ts#L1082) и тест C1 в [R02](../reboot-recovery/RESEARCH.md) — разные уровни контроля. Не подменяют новый эксперимент A/B в одном common directory. |

Это **проверенный по коду барьер** для второго cleanup, не измеренная частота пользовательских блокировок. Закрывающее действие для A с неизвестным исходом не автоматизируем без R02. Вопрос R03: способен ли B безопасно довести свою операцию независимо от A, не теряя ни одного из источников.

## Варианты и выбор

| Вариант | Реальный availability-effect | Цена и риск |
|---|---|---|
| Планировать cleanup раньше лимита, пока нет uncertainty | Снижает риск достижения cap, не устраняет persistent A | Дешёвый профилактический шаг R01; не считать изоляцией |
| Резерв slots, read-only views, short backoff | Независимые reads/writes лучше переживают churn, но не дают удалить B | Недостаточно для deadlock at capacity |
| **Bounded set of held intents + один serial executor Git** | B может освободить слот, даже пока A сохраняется в ledger; без параллельных native mutations | Изменить intent schema + discovery/admission/status; нужна миграция и conservative exclusion |
| Per-workspace parallel native delete и granular global proof | Потенциально выше throughput, не требуется для head-of-line | Высокий риск в Git common topology, receipts и cross-source conflicts; сравнить только после bounded prototype |
| Per-task partial authority | Выглядит как unblock, несовместимо с текущей полнотой | Отклонить без отдельной доказанной модели закрытого source set |

[Git worktree porcelain/locks](https://git-scm.com/docs/git-worktree) дают native topology facts, не ownership. Сохраняем serial executor для общих Git мутаций. [SQLite WAL](https://www.sqlite.org/wal.html) — пример, где читающий не заставляет параллельно писать каждую transation и журнал требует локальных гарантий; не предлагаем SQLite как зависимость. Bounded append-only/atomic manifest поверх имеющихся receipts проще миграционно, но должно быть доказано, что read witnesses видят все transitions.

## Дизайн и проверка

План прототипа: per-generation intent каждого target в одном **witnessed, bounded registry** с глобальной версией inventory. Долговременный hold A сохраняет fence и scope. B допускается, только когда A имеет читаемый authoritative record, его source projection однозначен, no currently executing shared Git mutation, и по full inventory доказано, что B не конфликтует с A по generation, admin, branch, task reservation, path/quarantine и proof membership. **Native-unverifiable не означает idle:** если A может ещё исполнять shared Git, B по-прежнему ждёт. Прототипировать сначала кейс A с доказанным stopped attempt, но неисправимым локальным residue/неудавшимся settlement. R02 определяет, какими свидетельствами можно безопасно расширить этот класс. Если A sealed/unavailable, registry неполон, snapshot менялся или ambiguous receipt — отказ от B, обычный порядок без ослабления.

Критический раздел только для registry publish/retire и short admission; native Git serialized, task lock hierarchy сохраняется. R02 terminal marker не снимает fence сам по себе. Legacy singleton reader обязан отказать при неизвестном protocol; v0.6.6 и более старые writers не считаются совместимыми с новой схемой. Прототип rollback через отказ от новых B admission до settlement всех новых intents; не удалять их для перехода назад.

**Acceptance:** disposable два/четыре managed checkout, A held после доказанного остановленного native процесса, B integrated и safe; B освобождает один слот, C (чужая задача) может пройти штатную publication/Gate при complete authority, A неизменен. Negative controls: неизвестное исполнение A, конфликт branch/task/generation, повреждённый receipt, foreign append, unavailable source, concurrent worker on B, перестановка order и power-cut между seal/receipt/settlement. Require zero false cleanup or missing sources, **B succeeds в 100% positively disjoint fixtures**, и отдельно p95 времени до безопасного освобождения слота при held A, число failed B cleanup и успешных C work per 100 trials. Цель ≤2× baseline p95 единственного B cleanup при сопоставимом объёме; проверить стоимость matrix до коммита. Оператор всё ещё нужен для неизвестного исхода A, повреждённых данных и несовместимого writer — не для B, если disjointness доказана. В этой итерации новые двух-intent процессы не запускались; candidate architecture не утверждена.

Следующий шаг — R07: убрать подтверждённые ложные отказы на churn без optimistic quiescence.
