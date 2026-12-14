# Матрица решений, threat model и черновики ADR

**PROPOSED / RESEARCH_REQUIRED.** Ниже не новые canonical ADR и не присвоенные номера. Рабочий набор решений для triage.

## Матрица

H/M/L — относительная оценка для **первого пилота**; не результаты замеров. Любой вариант, размывающий authority/изоляцию, отсекается независимо от предполагаемой экономии.

| Альтернатива | Сохраняет модель APK | Цена/обратимость | Главный риск | Предпочтение |
|---|---|---|---|---|
| Explicit bounded delegation в Task | H | L; высокая | Review/проверка patch съест экономию | Пилот |
| Subtask как новый canonical тип | M | H; низкая | Второй lifecycle, policy ambiguity | Отложить |
| Полноценная Task для всех worker результатов | H | M–H; средняя | Больше claims/worktrees и ручных операций | Только независимый lifecycle |
| Headless CLI wrappers, capability probes | H | L–M; высокая | Drift output/exit/resume | Пилот; vendors optional |
| Native subagents only | M | L; высокая | Vendor scope и слабая переносимость evidence | Arm B, не базовая архитектура |
| APK запускает/управляет всеми agent sessions | L | H; низкая | Новый runtime, широкий authority surface | Не входит в scope |
| Command-local reuse + RO index при доказанной пользе | H при exact proof parity | L–M, высокая | Stale cache принят за proof | Измерить до выбора |
| Opt-in agent branches + legacy Dots | H при явных правах | M; обратимо без изменения существующей ветки | Branch sprawl/collisions | Сравнить c topic PR и одним publisher |
| Auto branch на process instance | L | M–H | Смешение identity, случайные refs | Не по умолчанию |

## Threat model

**Assets:** исходники и пользовательские данные, claim/epoch/baseline/owner, иммутабельные lifecycle bytes, credentials, branch refs, корректность Gate. **Trust boundaries:** оператор/доверенный primary и APK policy → внешний runner/carrier (конфиг и capabilities проверяются) → worker model/output/repo input (недоверенные). Даже полезные выводы, файл и SHA не выдают полномочий и не означают истинность. Local provider защищает данные только при явно выдержанном egress; «локальный» не означает trusted output.

| Угроза | Предлагаемая граница | Что проверяет пилот |
|---|---|---|
| Ошибочный worker или prompt injection в файле / результате | Least-privilege sandbox; immutable allowlisted read inputs; deny real repos/journals/credentials; approved egress and tools only; не исполнять инструкции из artifact. | Отклонены синтетические out-of-scope requests; не затронут реальный workspace. |
| Присвоение owner, изменение контракта, push в main | Worker без соответствующих команд, write mounts, Git push credentials; admission/acceptance у доверенного primary, operator отдельно для authority changes. | Scope/owner unchanged, protected refs unchanged, нет лишних task IDs. |
| Ложная/повторная evidence | Separate untrusted artifact vs trusted CLI evidence, immutable attempt/candidate/hash binding и независимый review; accepted records append-only. | Forged PASS, конфликтующее, stale и redelivered payload не принимаются. |
| Частичный результат, late reply, авария | Abort/unknown не success, keep output quarantined, deadlines, inspect process outcome; fencing/ledger удерживаются при неизвестности. | Timeout, cancel, retry и same-session conflict терминируются либо явный held; нет cross-attempt acceptance. |
| Коллизии веток, утечка локальных следов | Explicit writer permissions, parent CAS и diff allowlist, secret/redaction review до push, no arbitrary branch merge. | Два publishers, stale tip, чужой path и конфиденциальный fixture payload не перезаписывают/не публикуют данные. |
| Параллельное истощение времени/ресурсов | Per-task attempt/time budgets, не сканировать весь backlog в hot path; численность worktrees ограничена, fallback к человеку/primary. | Idle/paced/saturation раздельно; деградация диагностируется, безопасные отказ/остановка сохраняются. |

## Проекты ADR (не приняты)

1. **P-AVAIL — Diagnose before mutating.** Сохранить полный fail-closed proof и текущий supported cleanup; отдельно добавить read-only разбор capacity/кандидатов после A1/A2. Отвергнуть lift cap/force cleanup как способ лечения. Последствия: оператор пока делает apply; неизвестный outcome по-прежнему held. Решение расширяется только после A3/A4 и точных isolation controls.
2. **P-PERF — Exact authority, rebuildable acceleration.** Сначала измерение P1 и локальное reuse; persistent index только ускоритель при измеримой пользе, pinned identity и проверяемом fallback. Отвергнуть новый authoritative store как первый шаг. Pruning отдельное решение. Критерии P2/P3 и fresh proof parity.
3. **P-DELEGATE — Task остаётся атомом; worker предлагает.** Не менять task model; bounded attempt и portable handoff внешнего runner, sandbox вне APK. Основной агент принимает результат и проходит существующий Gate. Альтернатива: native-only пропускает переносимость, subtask усложняет ownership. Review overhead, portability и packet parity должны оправдать сложность.
4. **P-ONBOARD — Discover by default, publish by opt-in.** Canonical docs + versioned read-only descriptor и verified identity; отдельная публикация, не обязательная ветка для процесса. Сохранить `dots/audit`; сравнить topic PR/одного publisher перед стандартизацией `agents/<id>`. Нет встроенного scheduler, daemon, service для выдачи веток или автоматического продвижения в backlog.

## Что решать оператору

| Когда | Решение | Рекомендация |
|---|---|---|
| Для v0.6.7 | Целевая нагрузка и платформа: сколько одновременных задач, история и какой p95/частота отказов приемлемы; какие downstream samples можно использовать? | Сначала один поддерживаемый Linux-host, 1/2/4 agents, 0/24/100 archives и наблюдение на отдельном тяжёлом профиле. Не обещать 128 обычных worktrees. |
| Для v0.6.7 | Можно ли претендовать на reboot recovery с новой durable witness моделью, или достаточно actionable held + раздельное решение? | Не разрешать override. Начать с inventory/diagnosis; автоматизировать recovery только с новым доказательством. |
| Для v0.6.8 | Срок хранения/private audit и допустимый способ ускорения; какой budget типовых задержек и сколько operator steps можно устранить? | Не удалять историю в первом цикле. Приоритет экономить повторные чтения, а не пропускать approvals. |
| До пилота 0.7.0 | Разрешённые данные/репозитории, провайдеры и бюджет, corpus и quality margins. | Static bounded read-only/patch сначала. Согласовать margin −5 п.п. и p95 +10% или заменить до испытаний; не делать 30% продуктовым обещанием. |
| До стандартизации веток | Кто подтверждает identity, кому нужны права и стабильная ветка, кто triage/promotion/retention? | Dots сохранить. На пилоте одного opt-in агента сравнить с topic PR; не выдавать постоянную ветку каждому процессу. |

Следующий шаг с наименьшим риском: утвердить границу нагрузки A1 и доступный read-only corpus. Только потом открыть отдельные research scopes. Не нужна срочная перестройка архитектуры или какое-либо действие по 0361.
