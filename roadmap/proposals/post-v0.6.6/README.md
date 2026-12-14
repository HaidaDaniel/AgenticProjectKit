# AgenticProjectKit: исследовательский roadmap после v0.6.6

**PROPOSED · 2026-12-14**. Не утверждённый roadmap, не перечень задач на исполнение и не часть 0361. Ни актуальный release hold, ни независимый verdict не меняются.

## Executive summary

1. **v0.6.7 — доступность рабочего процесса.** При большом числе checkout разработчик должен заранее видеть, что мешает продолжить, и какие пространства можно безопасно освободить. Сначала read-only диагностика и измерение изоляции блокировок. Восстановление после потери identity — отдельное исследование, не повод разрешать cleanup при неизвестном исходе.
2. **v0.6.8 — меньше повторной работы.** Снять baseline стоимости status/Gate/attribution/verification. Сначала устранять измеренное дублирование без замены авторитетных журналов. Не начинать с базы, pruning или blanket verification cache.
3. **v0.7.0 — делегирование между harness.** Проверить ручной обмен ограниченным пакетом работ и read-only/patch-кандидатами. Переиспользовать существующий `apk-worker-v1` там, где его семантика уже подходит; основной агент остаётся владельцем. Автоматическая маршрутизация и постоянные ветки для каждого агента не входят в минимальный пилот.
4. **Onboarding и publication — отдельная ось.** Протокол обнаружения полезен и без делегирования; персональная ветка по запросу полезна для длительных потоков вроде Dots, но не является workspace, удостоверением личности или разрешением на интеграцию.

| Документ | Что внутри |
|---|---|
| [Roadmap, ledger и backlog](ROADMAP.md) | Намеченные версии, доказанные ограничения, открытые гипотезы, очередность |
| [Delegation](DELEGATION.md) | Модель, полномочия, workspace и фактические возможности harness |
| [Onboarding](ONBOARDING.md) | Обнаружение, identity, варианты веток и публикация |
| [Квалификация](QUALIFICATION.md) | Минимальный прототип, A/B/C/D/E, метрики, GO/NO-GO |
| [Решения и черновики ADR](DECISIONS.md) | Матрица, угрозы, проекты ADR, решения оператора |

## С чем сверено

- [Основной roadmap](https://github.com/HaidaDaniel/AgenticProjectKit/blob/6fdfeba4d3ec5176ad338a233f1e6e5e7295623c/docs/roadmap.md), [границы продукта](https://github.com/HaidaDaniel/AgenticProjectKit/blob/6fdfeba4d3ec5176ad338a233f1e6e5e7295623c/docs/scope.md), [интеграция backlog](https://github.com/HaidaDaniel/AgenticProjectKit/blob/6fdfeba4d3ec5176ad338a233f1e6e5e7295623c/docs/delivery/backlog-integration-readiness.md). Backlog — Markdown-карточки в `.tasks/backlog/`, а не выделенная ветка. ADR-0093…0095 различают долговечную идею и исполняемую задачу; ADR-0100…0103 описывают неавторитетные предложения и изолированную публикацию. Операторское продвижение остаётся отдельным действием. Здесь обычные Markdown-материалы исследования, не новые canonical backlog cards и не записи, распознаваемые `apk proposal`.
- [Frozen candidate 66bbdda5: ADR и task system](https://github.com/HaidaDaniel/AgenticProjectKit/tree/66bbdda5c8f66c8ae58cc91d6d8f6267a2b222f9/docs), [Research D / 0374](https://github.com/HaidaDaniel/AgenticProjectKit/tree/66bbdda5c8f66c8ae58cc91d6d8f6267a2b222f9/docs/research/v066-roadmap), [предыдущий внешний research / 0372](https://github.com/HaidaDaniel/AgenticProjectKit/tree/049c7200eddc450f0e26500022b9cbad3948e514/docs/research/v066-harness). Не заменяем принятые решения и не объявляем ADR с пометкой proposed принятыми.
- [Исторический аудит 13de98a](https://github.com/HaidaDaniel/AgenticProjectKit/blob/7f149335e17311e369043fcfedd37b319180539a/audits/v0.6.6/13de98a/review/REPORT.md), [финальное delta-ревью 66bbdda5](https://github.com/HaidaDaniel/AgenticProjectKit/blob/7f149335e17311e369043fcfedd37b319180539a/audits/v0.6.6/66bbdda5/review/FINAL-VERDICT.md). Это desk research; новые квалификационные тесты не запускались. Более свежий release handoff не является входом в дорожную карту.
- Отдельных веток с именами backlog/roadmap на удалённом не найдено. `research/v066-external-harness-0372` содержит предыдущий scoped research, не общий backlog; не используем её для новых изменений. Материалы находятся в `dots/audit:roadmap/proposals/`, вне `audits/`, без изменений индекса аудитов, release evidence и canonical docs.

**Не цели:** физические DEV-машины, планирование CPU/RAM/GPU, inference-серверы, глобальный scheduler между репозиториями и инфраструктура оператора. Внешний runtime может пользоваться стабильным контрактом APK; APK не становится этим runtime.
