# Делегирование между harness

**RESEARCH_REQUIRED.** Сохраняем [ADR-0024…0028, 0039, 0044 и 0147](https://github.com/HaidaDaniel/AgenticProjectKit/blob/66bbdda5c8f66c8ae58cc91d6d8f6267a2b222f9/docs/decisions.md): APK — repository-local policy и доказательства, внешний runner — процесс, модель, отмена и сессия. [Современный task system](https://github.com/HaidaDaniel/AgenticProjectKit/blob/66bbdda5c8f66c8ae58cc91d6d8f6267a2b222f9/docs/task-system.md#model-agnostic-worker-handoff) уже имеет vendor-neutral package/result, immutable issue/session binding, activation, роли implement/review/fix/verify и optional resource registry. Не плодить worker-v2 ради модели или формата NDJSON и не использовать role для обозначения провайдера.

## Рабочая единица

| Модель | Когда подходит | Trade-off |
|---|---|---|
| Одна APK Task | Владелец, один жизненный цикл, один итоговый Gate | Не отдавать task ownership ради маленького шага. |
| Bounded Delegation внутри Task | Read-only отчёт, один локальный patch, подготовка fixture | Default исследование. Не выдаёт claim/epoch/approval. Primary принимает результат как предложение к кандидату, не как доказанный PASS. |
| Subtask | Нужна отдельная dependency, но не ясно, нужен ли свой lifecycle | Не добавлять новый тип, пока не доказано, что scope пакета и самостоятельная Task не решают задачу. |
| Execution без LLM | Форматирование на копии, типовые проверки, анализ результата тестов | Строго закреплённые входы/команды, executor receipt не подмена Verify. С отдельным sandbox и reader mutability policy. |
| Самостоятельная APK Task | Независимые deliverable, owner, scope, review и Gate | Полный lifecycle; допустим отдельный managed worktree с учётом лимита. |

На planning stage primary выделяет независимые read-only/patchable операции и сравнивает цену локального worker с собственной. В исполнении primary выбирает явно; worker не создаёт новых делегаций и не расширяет scope. Маршрут `deterministic → worker → primary → operator` применяется к типу работы, а не обязательно ко всем попыткам подряд. Опасные изменения authority и чувствительные данные в пилоте остаются у primary. В исследовании: максимум одна повторная worker attempt после инфраструктурного/проверяемого сбоя и одна эскалация (без скрытого fallback provider), лимиты времени/токенов/стоимости на попытку и на весь Task. Успех, отмена, partial, отказ, timeout и потеря соединения должны различаться. Cancel запрашивает остановку; не считать её подтверждённой, пока внешний executor не подтвердил отсутствие выполнения и дальнейшей записи. Resume только по exact session и неизменным input digest/scope/policy; иначе новая попытка. Поздний/дублированный результат сохраняется диагностически, не переопределяет принятый return.

## Минимальный нейтральный интерфейс (эскиз, не API commitment)

- **Input:** версия schema; repo identity и immutable base SHA; task ID и digest material contract; delegation/attempt IDs; primary identity и opaque worker identity; scope read/write (write only scratch); проверенный input manifest; budgets/deadline; допустимые команды; отдельная policy для сети, файлов и результатов.
- **Lifecycle:** capability probe → start → poll/events → bounded wait → cancel/confirm → result; resume optional, capability/version negotiated. Любой unknown capability ⇒ no support, не «likely works». Не смешивать human stdout и события; отдельно process exit, stream schema errors, tool failure и model-reported status. Модельный JSON — непроверенный payload.
- **Output:** outcome, captured exit/signal, event-log/patch digests, exact base/results, usage если доступен, версии adapter/harness/model, timestamps и источник evidence. Хэши целостности не удостоверяют автора. Trusted runner должен связать request и raw bytes сам. Source/test patch или отчёт — data; `apk work`/Verify/Gate остаются у доверенного основного процесса. Без рабочего поддержки структурированного ответа допустим read-only текст, но нельзя повышать его уровень доверия.

## Workspace options

| Изоляция | Конкурентность / цена | Ограничения / решение |
|---|---|---|
| Read-only parent snapshot | Нулевой новый worktree, низкая цена, параллельно | Лучше immutable sealed export, чем live checkout с racing inputs. Real RO mount; не выдавать чужие untracked files или secrets. **Первый пилот**. |
| Exclusive writer lease в parent | Нулевой новый worktree, последовательно | Сложная остановка и блокировка основного процесса; lease не ограничивает filesystem. **Не для первого пилота**, запрет конкурентной записи. |
| Managed Git worktree | Независимая полноценная Task, дороже startup/cleanup | Считается в 32, разделяет Git common metadata; сама по себе ветка/worktree не sandbox. Подходит после A2/A3/A4 при доказательстве необходимости. |
| Disposable copy / restricted patch | Нет дополнительной Git registration, I/O и проверка patch | Copy без `.git`, журналов, ключей; копировать только allowlist, без cwd escape. Не монтировать canonical checkout на запись. **Второй пилот**. |
| Deterministic execution in scratch | Зависит от инструментов, модель не нужна | Пинним команды/inputs/toolchain, не разрешаем arbitrary scripts из вывода агента; исходный tracked tree untouched. **Контроль и пригодный путь**. |

Primary после проверки размера, нормализации путей и scope применяет отобранный patch только к совместимому base в своей авторизованной среде, сам проходит review и запускает canonical verification. Коллизии не «мерджатся по умолчанию». Если sandbox не обеспечивает границы read/write/process/network, не выдавать worker write доступа к живому workspace.

## Harness matrix: документированные поверхности, не runtime qualification

Сверены документация/версии 2026-12-14. Warm/cold, exit/cancel, kill descendants, parallel session state и реальные права не запускались. Прежде чем квалифицировать adapter, зафиксировать binary hash, фактический `--help`, выбранную модель, isolated home/project/tmp, executable exit и bytes полученных событий.

| Harness | Headless / model / output | Resume / cancellation | Permissions и evidence |
|---|---|---|---|
| [OpenCode v1.19.5](https://github.com/anomalyco/opencode/blob/v1.19.5/packages/web/src/content/docs/cli.mdx) | `run`, выбор provider/model, JSON event format | Session ID / continue; протестировать suspend/resume и отмену без боковых эффектов. Не использовать «last session» для изолированного запуска. | Разделить homes и project/session storage; проверить настройки прав точного v1. Собрать raw JSON и exit; не считать запрос permissions внешним запретом. |
| [OpenCode v2.5.1](https://github.com/anomalyco/opencode/blob/v2.5.1/services/site/src/docs/content/cli/commands.mdx) | `run`, model, JSON, standalone; v2 — отдельная capability entry, не совместимость по имени | Явный session; [ACP](https://opencode.ai/docs/cli/acp/) документирует cancellation/version negotiation. Поддержку именно pinned binary подтвердить отдельно. | Документация [permissions](https://opencode.ai/docs/permissions/) описывает rule layer, не замену sandbox; отдельно cold/start run, localhost endpoint only для local arm, session separation, stdout version. |
| [Codex CLI](https://learn.chatgpt.com/docs/non-interactive-mode) | `codex exec`, model, event JSONL и structured final output | `exec resume` к явной сессии; не считать завершение shell гарантией всей process tree. | Native sandbox/approval controls + внешняя граница; event usage и exit связывать с input. SDK/app-server только если доказана нужда в event/session protocol, не обязательная зависимость. |
| [Claude Code](https://code.claude.com/docs/en/cli-reference) | `claude -p`, model, JSON/stream-json и schema option | `--resume` явного ID; в headless сравнить signal/timeout и SDK interruption при необходимости. | Проверить permission mode, отдельные homes/sessions, isolation и формальные usage/error events; не отключать защиту ради headless. |
| OpenCode Go / иной бюджетный provider | Provider/model внутри выбранного harness, не новая authority-модель | Тот же adapter только после проверки; не смешивать provider fallback и resume. | Перед пилотом отдельно проверить условия аккаунта, provider access и допустимость отправки данных; измерить реальные caps. Детерминированная lane проверяется без провайдера. |

Не включать обязательный OpenCode, vendor SDK, процесс-менеджер или общий execution server в APK core. Дополнительный harness проходит ту же матрицу; отсутствие нужного evidence или изоляции = неподдерживаемый route.
