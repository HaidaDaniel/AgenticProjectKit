# Agent onboarding и publication branches

**RESEARCH_REQUIRED.** Цель — найти действующие правила без ручного копирования и не спутать место публикации с task authority. Рабочий `dots/audit` остаётся как есть; это существующий workflow, не первый объект миграции.

## Identity и роль

- Логический агент: стабильный operator-mapped ID в конкретном repo, например `dots`; display name человекочитаем и неуникален. Экземпляр runner получает отдельный instance ID на запуск; provider, модель, harness и идентификатор harness-сессии — metadata, не имя владельца.
- Вход не выдаёт claim. Read-only discovery не пишет в repo. Зарегистрированным executor становится только после явного локального enrollment по существующему пути APK. Определённому автору публикации можно отдельно разрешить Git ref. Git account, commit author/title, ref и application name не подтверждают APK ownership. Единые учётные данные нескольких процессов не обеспечивают изоляцию; concurrent writes где нужно — через реально применённый контроль прав.
- Повторный вход с тем же подтверждённым mapping — idempotent; новый instance не создаёт ветку и не подхватывает чужую сессию. Collision имени: не угадывать identity и не присваивать существующий ref; конфликт направить оператору. Путь нормализовать, исключить reserved refs/case ambiguities, карту хранить на стороне доверенного enrollment, не экспортировать секреты.

## Обнаружение без зависимости от приложения

Для пилота: короткий bootstrap в canonical [generated AGENTS.md](https://github.com/HaidaDaniel/AgenticProjectKit/blob/66bbdda5c8f66c8ae58cc91d6d8f6267a2b222f9/AGENTS.md) через действующий exporter, плюс рекомендованный versioned, bounded read-only manifest (имя, например `.apk/onboarding.json`, **не существующая функция**). Из metadata/default branch берётся только pinned canonical Git tree, а не ветка, которую предлагает сам агент. Manifest указывает docs refs, версии, доступные modes, publish paths и способ обратиться к оператору; не содержит shell-команд, токенов или автоматически исполняемых инструкций. Неподдерживаемая версия, неверный repo или сомнительный embedded material ⇒ read-only и ручная сверка, без enrollment/branch creation; symlink/reparse/path escape запрещены комплаенсом будущего reader. Git-only Dots-подобный клиент сможет прочитать те же документы через GitHub, CLI и IDE — локально; registry для выполнения локальный, и права не расширяются от одного манифеста. Проверки: first login, repeat, отсутствие manifest, upgrade, недоверенная подмена ссылки, 2 одинаковых harness с разными instances, single-writer policy и Git-only автор.

## Варианты публикации

| Вариант | Что выигрываем | Что теряем | Проба |
|---|---|---|---|
| Один opt-in ref на **stable ID** (`agents/dots`, `agents/codex`, `agents/claude`, `agents/<id>`) | Легче найти повторяющиеся независимые отчёты; чёткие права и retention на один ref | Branch sprawl, управление правами, гонки разных instances. | Один прототип долговременного потока вне существующего Dots ref; не создавать заранее для всех. |
| Одна общая publication ветка, каталог на author/topic | Меньше refs, общий индекс | Git не даёт изолированных прав по папкам обычным push; нужен доверенный publisher, CAS, проверка diff paths и serialization. | Сравнение с одним staging издателем и конфликтом двух публикаций. |
| `research/<topic>` или обычный PR | Низкий порог для эпизодических предложений, видим обычный review | Нет постоянного места, рост branch count при плохой уборке. | Базовый сравнительный маршрут. |
| Canonical `backlog`/существующие `.tasks/backlog` | Единое место triage | Создание новой ветки backlog без нужды раздваивает authority. | Использовать текущие backlog cards после операторского triage, не делать ветку обязательной. |

### Publish boundary

Publication ref — место отчёта, не branch для исполнения и не сигнал зарегистрировать worktree. Обычный ref сам не расходует live registrations. Если специалисту нужен временный execution checkout, это отдельное право, срок и lifecycle. Использовать fast-forward, pin parent SHA, exclusive audit/review paths, refuse oversized/secret/raw local fields and wrong path, verify commit diff. Пересечение proposal ID или path не перезаписывать: append-only исправление, новая версия/путь с ссылкой на предыдущую. Retry после concurrent update только после просмотра нового tip. Политика доступа действует на сервере или через trusted publisher; договорённости по папкам и имя branch недостаточны. Никаких merge из agent/audit branch в production автоматически. Публикация результата от worker не даёт статус acceptance или Gate evidence.

Для retention сравнить immutable report refs + append-only index, обычные stale topic branches и opt-in stable refs: удалять временную ветку можно только после переноса нужных ссылок на доступный pinned commit/сохраняемый ref, проверки открытых proposals/owners и отдельной политики. Не удалять действующий `dots/audit` и не менять его индекс ради этой работы. Proposal handoff: оператор решает, дублируется ли идея, ссылается на исходный commit и принимает/отклоняет включение в canonical backlog; promotion в executable task отдельно по ADR-0094. Метрика: время onboarding и поиска материала, число веток на active logical agents, конфликтов и ручных переносов, доля proposals с прослеживаемым исходником; при одинаковых результатах выбрать меньше refs.
