# Приоритеты и продуктовая позиция

## Рекомендации

1. **Обязательная повестка 0374, не принятые fixes:** полнота источников F01, checkout-wide coordination F02, глобальная допустимость F03, граница старых mutators F06. Для каждого либо доказанное исправление, либо точное residual risk, принятый оператором. Новый индекс, успешный архив или новый документ по отдельности этого не дают.
2. **Свести связанные эксперименты без монолита:** сравнить авторитетный срез и путь чтения для F01/F03/F04/F07; отдельно проверять writer boundary F02/F06. F05 вынести как решение о portable lineage и поддерживаемом operational contract. Оба потока согласуют общий инвариант no hidden authority, но не обязаны выбрать одну технологию.
3. **Выбрать интерфейсы по ошибкам, не по размеру модулей:** read-only view с источником, версией и полнотой; чистый validator; короткий write/reconcile seam; adapter to runner. Владение, охват и доказательства не выводятся из главного меню, состояния диалога или cache hit.
4. **Профилировать до refactor:** trace invocation counts и peak RSS; одинаковые cold/warm task suites; отдельно APK lifecycle, запросы runner и токены. Прототип должен быть исключаемым или rebuildable, не заменять исторические bytes.
5. **Позже: один реально нужный runner bridge.** OpenCode естественный первый кандидат для этого workflow, Codex простой независимый пример протокола, но реализация нужна лишь при прекращении измеренного ручного копирования/потери статуса. Одна схема worker lifecycle, разные адаптеры. Не поднимать службу ради noninteractive запуска.

## Восемь ответов о позиционировании

1. APK строже изученных interactive runners именно в формальной связке task contract → baseline-aware changes → independent evidence → candidate-bound Gate → historical re-proof. Это не означает лучший генератор кода или лучшую sandbox.
2. Дублирование: Git worktree split/locks, CI execution/results, собственные runner transcripts/memory, engine retries, стандартные attestation claims. APK должен оркестрировать *политику* вокруг них, а не реализовывать заменяющие классы продуктов.
3. Отличие в совместной политике и локальном жизненном цикле, не в тезисе «уникален каждый механизм». Вывод ограничен источниками в [реестре](source-register.md); enterprise DD/внутренние продукты не проверены.
4. Не развивать встроенные inference/models, full IDE/session backend, cluster queues, automated deployment platform, global agent memory, переизобретение cryptographic artifact formats.
5. Оставить CLI самостоятельным опытом использования и развивать composable infrastructure layer. Держать независимый JSON интерфейс и явную ручную тропу без какого-либо runner.
6. Оправданы: существующий Git, минимальные subprocess adapters, optional CI import и при наличии получателя typed proof export. Не оправданы без нового workload: Temporal/Restate, TUF infrastructure, GitHub-only admission, общий векторный сервис, универсальный MCP каталог как policy.
7. Для разработчика ценнее одна безопасная следующая команда и объяснение, какой факт или реальное решение требуется, чем больше агентов. Сократить redundant approvals через уже утверждённый контракт и ограниченные run routes, не принимать решения за человека.
8. Масштабировать за счёт узких responsibilities и наблюдаемости: bounded source selection с completeness, чистые projections, короткая координация authority, policy/version surface, no raw transcript, профилирование. Популярность агента или оформление API не повышают correctness.

Общий порядок: инвентарь и golden invariants от 0371 → прототипы и сравнительные traces от 0373 → решение и scope 0374 → квалификация точного кандидата и revision-specific review. Этот отчёт не меняет порядок решения или release hold.
