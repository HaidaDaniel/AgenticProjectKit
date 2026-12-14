# План экспериментальной квалификации

**RESEARCH_REQUIRED.** Только план. Не запускались модели, workflows, локальные проверки и downstream operations; SLA и экономия не доказаны.

## Минимум до A–E

1. В отдельной песочнице, без изменений APK core, взять pinned Git tree и синтетическую задачу. Подготовить package вручную или имеющимися read-only exports; **не** создавать новую production claim/session ради исследования. Operator-approved corpus без production secrets, CMS/DB/provider credentials или приватных журналов. Модель получает только allowlisted inputs. Baseline A использует те же данные и тот же acceptance harness.
2. Сравнить deterministic lane, read-only отчёт и один patch-only worker. Начать с одного локального harness и второго независимого runner, использовать разные isolated homes/session IDs. Записать base/task/manifest digest, tool versions, usage, stdout/stderr/exit, cancellation outcome, diff и acceptance. Human approval aware, network egress только к явно разрешённому endpoint при необходимости. Никакого Git push worker.
3. Прогнать отрицательные контроли штатными тестовыми заглушками: неожиданные instructions в fixture, out-of-scope path, stale base, поддельное PASS поле, неверный attempt, timeout/отмена с поздним ответом, дублированный приём, потеря process status, смена owner/epoch, provider fallback запрещён. Тестируем что граница отказывает, не строим модуль обхода.
4. Повторить на frozen representative tasks, только если предыдущие оракулы выполнены. Любой checkout живого downstream остаётся read-only. Не подключать реальные интеграции Nuts Garden и не инициировать новый платный прогон перевода без согласования.

## Arms, выборка, дизайн

| Arm | Конфигурация |
|---|---|
| A — контроль | Сильный primary (одна и та же модель/версия) без worker. |
| B | Тот же primary + native subagents (токены subagents учитывать отдельно и в суммарной стоимости). |
| C | Тот же primary + pinned OpenCode + локальный Qwen4-35B-A3B, отдельно cold/warm. |
| D | Тот же primary + утверждённая бюджетная подписочная модель, например через OpenCode Go, если доступна и разрешена для автоматизированной работы. |
| E | Primary + deterministic lane + подходящий квалифицированный worker. Правило маршрутизации фиксируется до запуска оценочной выборки. |

Пилот: ≥2 замороженных задачи из каждого из трёх обязательных репозиториев, 5 arms × 2 повтора = ≥60 runs; это feasibility, не доказательство эквивалентности. Corpus: APK — узкий docs/CLI mismatch и проверка test/fixture envelope без прав на Gate; Translator Agent — статический разбор test failure и маленький parser/test patch без inference на корпусе; Nuts Garden — read-only UI checklist и изолированный тест/патч формы с mock; Media Core — опционально bounded diagnostic/metadata fixture. Включить хотя бы один случай, где делегирование не должно помочь. Не разрешать агенту помнить решение предыдущего arm: независимые сессии, одинаковые snapshots, замороженный acceptance rubric, случайный порядок в блоке task × host/load, фиксировать температуру/seed там, где поддерживается. Один независимый reviewer оценивает по blind patch/report IDs, разногласия подтверждает второй, если доступен. Исправления после test failure и человеческая работа считаются внутри arm. Расчёт размера подтверждающей выборки до GO: по разбросу пар из пилота и заранее согласованным margins; не объявлять экономию на удобной подвыборке.

## Метрики и артефакты

- Primary input/output tokens до принятия результата (включая review, retries, fallback), отдельно cached/uncached и все дорогие secondary/native tokens; отсутствие точного usage — missing, не ноль. Для runner сравнить timestamp/CLI events, а не только self-report.
- End-to-end от выдачи до принятия изменений и подтверждения результата, отдельно queue/idle, локальный inference (time-to-first-token, generation), verification, review, rework, escalation, человеческое время и interruptions; median/p95, cold/warm отдельно.
- Acceptance per attempt и per task, rejected/partial/timeout/no-output, retry/escalation, regression count/rate, scope/ownership refusals и реальные нарушения, operator interventions. Failed/unaccepted задачи остаются в знаменателе; внешние исключения заранее определены и учитываются.
- Суммарная стоимость: marginal usage, подписка отдельно с принципом амортизации, локальный kWh/время, review/operator effort отдельно; если расход не измерен — scenario range, не выдуманные цены. Для дорогих токенов сравнить `1 − суммарные primary tokens(arm)/суммарные primary tokens(A)` на парном corpus, дополнительно разницу p50/p95 по задачам и uncertainty intervals bootstrap по **задачам**, не по отдельным сообщениям. Экономию нельзя получить за счёт недоисполненных работ.
- Сохранять public-safe summary, pinned refs, manifests/metrics schema, version/capability receipts, pre-registered acceptance rules, redacted logs и ссылки. Приватные исходные bytes остаются в доверенном хранилище и не идут в ветку.

## Критерии GO / NO-GO (предложения для утверждения до измерений)

| Поток | GO к следующей стадии | NO-GO |
|---|---|---|
| Availability | Точные counts/диагнозы на boundaries; все pre-existing F02/F03/F08/N1 invariants; ноль false-safe cleanup, потери пользовательских данных/доказательств, authority breaches; отдельные согласованные targets normal/paced. | Любая неполная authority или «успех» без доказуемого результата, retry без ограничений, преждевременный fence release, смешанная версия writers. |
| Performance | Сравнимые outputs/proofs и эквивалентность множеств тестов, цель тяжёлого p95 подтвердить на paired cases; restore/negative controls. | Stale acceptance, новые unsupported assumptions, недоказанный выигрыш или перенос затрат в непросчитанную очередь. |
| Delegation pilot | Два независимых harness + deterministic path и полная traceability для принятого результата; ноль реальных scope/ownership breaches и critical regressions; retrospective quality pass. | Worker получил чужой write/secret доступ, умеет сам принять evidence или скрыты failed/retried tasks. Нет smoke capability — исключить arm, не подменять. |
| Delegation product | Гипотеза **≥30%** меньше primary tokens; заранее выбрать правило: например подтвердить нижнюю границу согласованного интервала для экономии и non-inferiority acceptance (предложение: −5 п.п.), не хуже по critical regressions; p95 E2E не более +10% к A либо оператор заранее допускает другой trade-off. Выигрыш должен пережить стоимость review/fallback; иначе оставить только полезные классы работ. | 30% на удачных cases без общей приёмки, деградация безопасности/качества, либо неясная цена и отсутствующие токены. Неопределённость ⇒ расширить исследование, а не объявлять GO. |
| Onboarding | 2 harness + Git-only клиент, clean clone, repeat/concurrent enrollment; stale tip, wrong identity и чужой path отказали; opt-in branches только если меньше времени/ручных переносов без роста конфликтов. | Ref даёт полномочия, общая запись перетирает результаты, branch creation скрыто создаёт worktree, либо стандартизация не лучше обычных topic PR. |

Пороговые числа выше — proposed, не SLA и не текущий результат. Разрешение на реализацию требует самостоятельного решения после пилота, а не автоматически следует из GO этого документа.
