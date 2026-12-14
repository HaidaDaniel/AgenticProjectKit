# APK v0.6.6: независимый delta-аудит 0383–0385

> Публичная копия уже проведённого независимого аудита. Исторический вердикт относится только к указанному SHA. Локальные идентификаторы и пути при необходимости скрыты. См. [доказательства](EVIDENCE.md).

## 1. Предмет и среда
Frozen SHA `4220006b8f01af6e58ee9789cc44ec72243a1c4b`, ветка `feat/v066-lifecycle-integrity-completion`. Начальная точка `13de98a29b1f080f29f7db4ab7ebbb041490264f` подтверждена как merge base; 30 коммитов, 177 изменённых путей по [GitHub compare](https://github.com/HaidaDaniel/AgenticProjectKit/compare/13de98a...4220006). Git tree `d3fa61eccf47d6ee0aa307f41a8e2537c132ed65`; src `340f72bad9b3af9f58c30e82df7d9eb398d34d00`; dist `dc8430fda81e6ca5286cb87702e51e2603c61575`. Эти src/dist совпадают с `3f2723d` и `62a1487`; diff по src, dist, scripts, package.json и lockfile пуст от измеренного runtime `3f2723d` до frozen HEAD. Также независимо пересчитан digest всего dist по тому же byte-level алгоритму: `abd6cf851b29fa2f364689f0a744476a338a182521fa44cd3d8c3dbb3618cbae`. Это связывает runtime-пробы разработчика с кодом кандидата, не превращая их в независимые замеры exact checkout.

Изолированный Linux, Node 22.22.1, pnpm 10.28.1, Git 2.56.1. Предыдущий собственный отчёт и доказательства 13de98a использованы как независимый baseline. Рабочие копии с реальными журналами, task ownership, ветки и состояние релиза не изменялись.

## 2. Coverage ledger
| Раздел | Уровень и результат |
|---|---|
| Exact SHA, ancestry, src/dist | COMPLETED: удалённый SHA, Git ancestry и деревья подтверждены; чистая сборка отдельно |
| Материалы разработчика | PARTIALLY_COMPLETED: опубликованные MD, JSON/JSONL/GZIP и исходники проверены; developer ZIP на 219 файлов не был приложен; его SHA-256 и внутренний manifest не подтверждены |
| 0383 writer/recovery | COMPLETED для scoped exact CLI replay + статической проверки 14 семейств; физическая перезагрузка, power loss и первоначальные приватные A-fixtures не подменялись синтетикой |
| 0384 worker | COMPLETED: 23 граничных случая, 10 process faults, 4 budget, 384 tracked contracts, 7 source tests и один исторический пакет |
| A18 | COMPLETED для пересчёта исходных событий и проверки методики; это не новый 30-trial эксперимент и не SLA |
| Gate и parity | COMPLETED для целевых регрессий и rebuild; hosted run не запускался |
| Canonical CI | COMPLETED, FAIL: 1313/1314 source, 38/38 docs; единственный failure C1, §10 |
| Оригинальный guardian ENOENT | BLOCKED_BY_MISSING_LOCAL_EVIDENCE: первое точное ENOENT-событие и состояние операции не опубликованы |
| Архитектура | COMPLETED: независимый расчёт TS-метрик и проверка классификации координации |
| 0361 | PARTIALLY_COMPLETED: байты предложения, diff, критерии и зависимости; mutable local originals/managed settlement не верифицированы |
| Изменённые пути и поиск новых дефектов | COMPLETED с указанными границами воспроизведения; подтверждён один блокер production recovery, §10 |

## 3. R1–R7 и Q1
| ID | Disposition | Проверка |
|---|---|---|
| R1 | FIXED | `agent migrate-logs` теперь получает generation admission, повторно проверяет authority на публикации shard и перед retirement; exact negative controls и реальная sibling migration прошли. [agents/index.ts](https://github.com/HaidaDaniel/AgenticProjectKit/blob/4220006/src/core/agents/index.ts#L552-L623) |
| R2 | FIXED | Детерминированные refusals до claim либо один активный пакет; 23/23, 10/10 interruptions, 4/4 budget. Семантика typed verification подтверждена round-trip, не выводится из сокращённого поля. |
| R3 | FIXED в проверенном envelope | Явные предупреждения о marker-aware-only, malformed intents/quarantine и границе 128 при полной authority; переезд остаётся path-bound; никакого обещания автоматического восстановления после переноса. [Recovery contract](https://github.com/HaidaDaniel/AgenticProjectKit/blob/4220006/docs/task-system.md#L966-L1058) |
| R4 | PARTIALLY_FIXED | Git exit propagation и rebuild проверены, canonical exact запущен, завершился 1 из-за C1 (§10), а не из-за coverage threshold или Git parity. Для developer raw corpus и hosted qualification см. §8. Различие моделей покрытия само по себе не блокер. |
| R5 | NEW_REGRESSION в смежном recovery path | Старый риск необратимого эффекта без полного witness закрыт; новая логика не распознаёт обычный native partial layout, §10. Fail-closed без потери данных, но нет поддерживаемого settlement в этом случае. [Recovery](https://github.com/HaidaDaniel/AgenticProjectKit/blob/4220006/src/core/workspaces/index.ts#L2970-L3257) |
| R6 | FIXED для прежних длинных путей; без гарантии latency | Подготовка дорогих проверок вынесена из общего P, повторно проверяются входы; порядок budget→common task одинаков у issuance и result. Измеренные lock-hold и 77 проверок не доказывают отсутствие любых ожиданий/взаимных блокировок. |
| R7 | FIXED; остаточная граница требует решения оператора | Удалён `--attest-native-stopped`. Недоказанная остановка даёт отказ; после потери идентичности возможен бессрочный общий запрет cleanup; не рекомендую ручной обход. |
| Q1 | FIXED в проверенном объёме | Пин до публикации для проверенных путей, упорядочены manual/review/decision/result и claim/reservation; telemetry не равна authority. Из этого не следует транзакционность всех побочных записей и всех произвольных внешних писателей. |

## 4. F01–F09, A01–A18
F01 — 31/32/33 и 100+8 с 20 000 диагностических записей на exact dist: Historical Gate PASS и retained subject/evidence во всех четырёх fixtures. Checkpoint проходил 31, но отказывал Gate на 32, 33 и 100+8; старые exit 0 status/attention не заменяют Gate. F02 и F06 — R1/Q1, scoped same-version PASS, старые marker-blind бинарники вне поддержки. F03 — старый порядок authority исправлен, но NEW_REGRESSION: C1 частичное native удаление застревает при известном результате и доказуемом остатке. F04 — bounded inventory подтверждён в fixtures; retention/compaction отложены. F05 — path-bound relocation accepted limitation, не обещание переноса. F07 — прибыль по диагностическому пути зависит от нагрузки; одно измерение не доказывает ускорение Git и больших histories. F08 — целевые exact proofs/refusals и прежние опубликованные мутационные проверки; оригинальные локальные multi-hop журналы не воссозданы. F09 — multiline/CRLF/Unicode и typed round-trip прошли.

Ниже A-номера следуют опубликованному [локальному crosswalk](https://github.com/HaidaDaniel/AgenticProjectKit/blob/4220006/docs/audits/v066-final-corrective/findings.md), а не предположениям предыдущего облачного отчёта. Наличие crosswalk не верифицирует исходный приватный артефакт.

| A | Exact delta / предел доказательства |
|---|---|
| A01 | Native recovery: 5 classifier controls, C1 выявил новый operational blocker при известной partial native операции; оригинальный приватный лог A01 не получен |
| A02 | Сокращение P и порядок проверены, универсальный deadline не заявлен |
| A03 | Канонический результат §8; пять ранее локальных падений не идентифицированы по их первому сырому логу |
| A04 | Пин authority перед поздними эффектами, scope matrix 77; исходный local oracle не получен |
| A05 | Диагностика/ограничения R3, без заявления, что первоначальный приватный случай replayed |
| A06 | Worker FIXED, exact boundary + faults |
| A07 | F08 exact current positive/negative controls; оригинальное multi-hop свидетельство отдельно |
| A08 | Path-bound refusal/restore остаётся documented; не одобрение relocation |
| A09 | 128 conditional recovery bound, отдельно exact 31/32/33 и 100+8 |
| A10 | Один bounded диагностический recapture, observed A18 |
| A11 | Глубокий Git performance на длинной истории не принят за улучшение, deferred |
| A12 | Граница native inspector покрыта классификатором; исходная попытка и stack недоступны |
| A13 | Ordering проверен; C1 доказывает regression settlement после partial failure; original local A13 остаётся отдельным источником |
| A14 | Test/coverage/Git parity §8; exact hosted пока нет |
| A15 | Публикация содержит stale-registration restoration case, не считать полным независимым повтором всех manual-race cases |
| A16 | Численно проверены граф и циклы; контроль порядка из §5 |
| A17 | Нейтральный Git, локальные конфиги и parity проверены; не сертификация всех checkout/config/CRLF вариантов |
| A18 | 6/6 observed rates ≥99%, 90/90 settlements; насыщение и крупная история не покрыты этим успехом |

## 5. 0383: writers, publication и native recovery
Независимый exact tracked dist прогон 77/77 в disposable репозиториях: 61 отказ по негативным controls, 16 sibling success. Исходный [matrix harness](https://github.com/HaidaDaniel/AgenticProjectKit/blob/4220006/docs/audits/v066-final-corrective/replay/0383-matrix.py#L5-L43) использовал `Path(file).rglob('*')` для standalone removal intent, так что его snapshot не хешировал сам файл. В собственной копии harness включил байты этого файла; все 77 снова прошли. Это пробел первоначального oracle, не регрессия продукта. Позитивный sibling oracle подтверждает требуемое семейство изменений, не доказывает всю семантику payload.

| Семейство | Production sinks и покрытие |
|---|---|
| Agent records | register + migrate, shard/refusal/legacy retirement; entrypoint replay |
| Run logs | shard append/legacy migration, guards; отдельная telemetry после durable результата допустима |
| Evidence | verify/manual/review/decision/worker result; append lock и P, witness uniqueness |
| Verification runs | prepared/terminal/guardian и связанность с manual; verify entrypoint, native state отдельно |
| Baselines | claim/epoch/recovery под C/T; проверены entrypoints, часть исходных цепочек всё ещё local originals |
| Recovery journals | recover/reconcile; task-bound ordering и P на commit |
| Task contracts | prepare/claim/epoch, CLI path; create/archive/backlog/adopt см. source (нет 77 для каждой подкоманды) |
| Reviews | review prepare/result, budget перед C, отдельный worker replay |
| Human decisions | decision сначала admission, по тому же C что completion; negative/sibling |
| Worker sessions | work/result, staged package/activation; см. §6 |
| Workspace records | prepare/cleanup, seal W/C/T/P и вне P долгий native wait; adopt source read |
| Reservations | claim/prepare/recover/completion, rollback только своей новой записи; A18/worker receipts |
| Preservation receipts | preserve/cleanup, capture вне P и повторная сверка witness перед публикацией |
| Protocol metadata | marker/seal/removal intent/GO; отказ protected, intent bytes дополнительного exact replay |

C — общий lock задачи, T — локальный task lock, W — workspace membership, P — publication lock. Не охватывает произвольную внешнюю запись в Git или journals.

Отдельно проиграны 6 interruption cases миграции, смена shard (1), registration (1) и повтор cleanup после отказа до native GO. В последнем случае исходный intent сохранился, nativeStarted=false, поддерживаемый повтор завершился с первоначальным proof.

Exact readonly classifier: pre-native → preserved; та же boot/PID namespace без найденных процессов → native-interrupted; отсутствие identity, другой boot или namespace → native-unverifiable. Ошибка внешнего inspection также fail-closed по исходнику; обычный исчезнувший PID не равен провалившемуся обходу. Нативные Windows/macOS не входят в принятый envelope, отказ не должен обходиться. Если pending intent переживает reboot/утрату guardian, могут блокироваться **и другие cleanup** до доказуемого решения. Это существенное ограничение эксплуатации, которое оператор должен принять отдельно, если running uninterrupted same-host Linux является выбранным envelope.

## 6. 0384: issuance
19/23 граничных fixture выдали по одному активному пакету. Четыре ожидаемых отказа оставили todo, без активации: ID задачи 121, resource ID 161, неподдерживаемый target и материал 100 001. Исходный класс «предсказуемая ошибка после claim» больше не наблюдался. 384/384 отслеживаемых контрактов прошли producer→JSON→consumer→canonical round-trip; 319 typed/65 legacy; 1 596 typed проверок, в том числе 110 APK operations. Локальные untracked contracts разработчика в это число не входят. Полные typed данные сохранены в `contractSnapshot`, сокращённая строковая проекция не является самостоятельным контрактом.

Exact 10/10 interruptions: восемь до durable activation восстанавливают один пакет на поддерживаемом повторе; после публикации и потери ответа/сбоя очистки уже существующая активация не дублируется. Во всех десяти один оригинальный claim и baseline, один окончательный marker. 4/4 budget: один терминальный результат и ровно по одному frontier pass/run. 7/7 focused source tests: multiline, CRLF, Unicode, typed semantics, атомарный маркер, сохранение claim и однократный result. Образец apk-worker-v1 от 13de98a читается без переписывания. Это process-fault evidence, не внезапное обесточивание. [Implementation](https://github.com/HaidaDaniel/AgenticProjectKit/blob/4220006/src/core/work/index.ts#L705-L957) · [shared parser](https://github.com/HaidaDaniel/AgenticProjectKit/blob/4220006/src/core/work/contract.ts#L274-L328).

## 7. A18 и Live Gate
Независимо пересчитал [owner-events](https://github.com/HaidaDaniel/AgenticProjectKit/blob/4220006/docs/audits/v066-final-corrective/observations/owner-events.jsonl.gz) для runtime с совпадающими src/dist. Критерий: exit 0 без предупреждения, которое scorer считает потерей полноты; это не независимый аудит всего текста stdout (raw файл содержит классифицированные events). Успешные p50 — median; p95 — nearest rank, поэтому до 5 мс отличается от метода разработчика.

| Archives | status | attention | p50/p95 status, мс | p50/p95 attention, мс |
|---:|---:|---:|---:|---:|
| 0 | 599/600 99.833% | 599/600 99.833% | 450/501 | 449/508 |
| 24 | 600/600 100% | 598/600 99.667% | 469/538 | 471/534 |
| 100 | 599/600 99.833% | 598/600 99.667% | 521/1570 | 524/605 |

30 свежих репозиториев, по 10 в страте, 5 с двумя и 5 с четырьмя активными зарегистрированными участниками. 3600 вызовов из 3600; семь отказов (4 ownership, 3 Git), ноль timeout, максимум две capture; 131 recapture суммарно. 90/90 задач: ровно одно completion, acknowledged verification, ноль оставшихся task reservations, Historical Gate и сохранённый исходный proof; четыре поддерживаемых повтора после первой фиксации отказа. Не 3600 независимых испытаний. Нагрузка и seeds совпадают на уровне входов; машинная загрузка ранних/поздних серий не сопоставлена. Cap 5 с относится к **допуску начала** второй попытки, не к hard end-to-end latency. Gate вообще не повторяется через этот механизм.

Saturated: 0 warning-free ответов из 79 status/attention вызовов (15/14, 15/14, 10/11); статусы exit 0 с предупреждениями не засчитаны. Native pending и большая синтетическая история тоже имеют отдельные холодные/неполные ответы; не отождествлять с обычным workload. Доступность достаточна по заявленному observed критерию для paced модели, не для permanent high churn, больших очередей и нестандартных downstream. Не расширять release SLA; мониторить уже после принятия ограничения.

Gate: [полнота evidence/baselines](https://github.com/HaidaDaniel/AgenticProjectKit/blob/4220006/src/core/tasks/gate.ts#L877-L888), [общий owner proof](https://github.com/HaidaDaniel/AgenticProjectKit/blob/4220006/src/core/tasks/gate.ts#L1391-L1407). Exact тесты incomplete linked evidence / baseline и ownership recovery: нормальная исходная цепь PASS, удалённая полнота на неполном authority → refusal Gate/attention/done, после восстановления PASS. Historical сохраняет pinned доказательство и отвергает конфликт. 19/19 exact focused source tests, включая 14 F08 owner variants, 2 incomplete-history, 2 recapture/damaged input и 1 Historical pinned mismatch. Прямой `apk task gate` читает active sources последовательно без общего diagnostic snapshot; `done` повторно проверяет candidate и owner перед сохранением. Тесты подтверждают согласованность на сопоставимых стабильных входах, не наличие транзакционного snapshot между отдельными командами. Нового false PASS при поддерживаемой конкуренции не установлено.

## 8. CI, dist, Git и coverage
`pnpm quality:ci` **FAIL, exit 1** в правильном нейтральном Linux. Только **C1**: 1313 passed, 1 failed из 1314; документация 38/38, остальная static стадия прошла. Запуск 06:47:37–07:01:07 UTC (13m30s включая frozen offline install). Падение: ожидаемый retry EACCES, фактически `residue ... (.git)`; positive baseline и матрица доказали регрессию (см. §10). Не списываю его на Git config, tmpfs или исходный guardian ENOENT.

Чистая сборка отдельно: 124 tracked файлов и дерево dist совпали с frozen checkout. Git статус вернул exit 0 и пустой stdout с `--untracked-files=all --ignored=matching -- dist`; дополнительно пуст tracked diff и независимое сравнение содержимого. Hook/hosted shell проверки 2/2: отличают Git error с пустым stdout от успешной проверки. В workflow команда `release:check` запускается один раз на job; exact-head job на same-repo PR и выбранной repository variable, обычный merge-job не подтверждает exact SHA. API для SHA: workflow_runs пуст; workflows/PR не создавал и не запускал. Пакет на этом implementation SHA ещё сообщает 0.6.5, cold v0.6.6 qualification — отдельно в 0361.

Порог прежний: lines/statements 90%, functions 95%, branches 78%. Приёмка модели не требует побайтовой идентичности async/batch branches при одинаковых валидных сырых входах и полном source set. Собрано **1011 raw V8 inputs, 4 014 284 164 байта**, валидированы JSON и SHA-256; ровно 104 исходника. После красного CI отдельно выполнен unmodified coverage replay с нейтральным env: полный async summary совпал с canonical, raw hashes не изменились, 14 одинаковых разрешённых диагностик преобразования. Lines/statements 91.37%, functions 98.30%, branches **82.89% async (14 380/17 347), 82.84% batch (14 320/17 286)**, 38 файлов различаются по merge model. Оба выше неизменных thresholds. Это новая собственная выборка, не подтверждение байтов developer corpus или его 83.02/83.00%. Coverage зелёный, CI красный.

Диагностика неканонических запусков: первая установка с неверным store path ENOENT, попытка с излишне очищенным network env EAI_AGAIN; исправлено нормальным network install с явным scratch-store, затем независимой frozen offline установкой из этого store. Два экспериментальных прогона с `GIT_CONFIG_NOSYSTEM=1` остановлены отдельно, это не результат proper canonical. Эта переменная скрывает требуемый `GIT_CONFIG_SYSTEM` из `git var -l` и закономерно вызывает наследуемую safe refusal; есть тот же guard на 13de98a. В proper neutral сохранены явные пустые system/global Git-config files и marker-free `/dev/shm` (сам Git не нашёл никакого репозитория через ancestor). Первоначальный guardian ENOENT 0385 остаётся **INSUFFICIENT_EVIDENCE**: точного stack/path и журнального state нет. Unchanged inspector допускает ENOENT/ESRCH для отдельных исчезнувших PID и превращает непроверенный общий обход в отказ. Причина того первого случая не установлена. Благополучный повтор не доказывает, что гонки нет. Не смешивать этот случай с independently reproduced C1.

## 9. Архитектура
| Метрика | 13de98a | 4220006 |
|---|---:|---:|
| Production files | 104 | 104 |
| Production LOC | 48 273 | 48 934 |
| Workspaces LOC | 4 046 | 4 290 |
| tasks/index LOC | 9 211 | 9 216 |
| Static runtime import edges / largest SCC | 372 / 12 | 379 / 18 |
| Runtime edges incl. literal dynamic / SCC | 384 / 26 | 391 / 29 |
| APK lock domains | 11 | 11 |
| Mechanisms (категории, не вызовы) | 12 | 12 |

Независимо выполнена TS-методика из предыдущего аудита. Дублирование правил wire исправлено за счёт общего canonical parser. Если считать шаги протокола, выдача не стала короче: появились безопасная публикация и поддерживаемый повтор. Сложность отказов уменьшилась: deterministic preflight отдельно, exact binding отдельно, один durable activation marker и один owner-held retry. Новый runtime SCC достигает work/contract, work/session и resources/index: последствия для тестирования и локальности изменений реальны, но связность не доказала дефект выполнения. Новый lock domain, durable cache или supervisor не обнаружены. Извлечение чистого contract parser из tasks/index в v0.6.7 снизит обратные зависимости без широкого рерайта сейчас.

## 10. Новые находки

### N1. Release blocker: обычное частичное Git-удаление оставляет workspace без поддерживаемого продолжения

Canonical C1 упал в [task.test.ts:16574–16605](https://github.com/HaidaDaniel/AgenticProjectKit/blob/4220006/src/core/tasks/task.test.ts#L16574-L16605). Тот же неизменённый C1 упал в 4/4 фокусированных запусках: Git 2.56.1 и 2.47.3, tmpfs и локальный ext filesystem. Контроль обычным native `git worktree remove` в disposable worktree при EACCES подтвердил в обеих версиях Git: admin и регистрация исчезают, исходный regular `.git` pointer остаётся. На том же Git 2.56.1 baseline `13de98a` прошёл свой C1 полностью. Отдельный безопасный контроль в копии fixture восстановил права перед повтором на `4220006`: admin отсутствовал, `.git` остался, APK снова отказал, intent и checkout остались без изменений. Это подтверждает дефект восстановления за пределами одной проверки текста ошибки.

Корень: [проверка отсутствующей администрации](https://github.com/HaidaDaniel/AgenticProjectKit/blob/4220006/src/core/workspaces/index.ts#L3381-L3407) допускает её отсутствие, когда sealed запись доказана отсутствующей. Но [вызов проверки остатка](https://github.com/HaidaDaniel/AgenticProjectKit/blob/4220006/src/core/workspaces/index.ts#L3075-L3088) передаёт **только текущий** `original.admin.path`, тогда как [.git allowlist](https://github.com/HaidaDaniel/AgenticProjectKit/blob/4220006/src/core/workspaces/index.ts#L3358-L3364) требует непустой путь. Отсюда ложная классификация исходного указателя как постороннего файла. Сужение внесено в `d5947a4`; старый prefix match использовать нельзя. Это не потеря данных, не false PASS и не исходный guardian ENOENT. Практический ущерб: после известной частичной ошибки даже устранимая проблема прав может оставить intent, workspace и дальнейшие cleanup заблокированными.

Минимально: распознавать original regular pointer только по **точному запечатанному `intent.registration.path`** при независимо подтверждённом отсутствии прежней регистрации/администрации, сохранив остальные generation, authority, quiescence и no-replacement проверки. Не принимать чужие пути или нераспознанный residue. Acceptance: отказываться при неправильном pointer/replacement; сохранять исходный proof; при исчезнувшей администрации сначала сохранять безопасный EACCES, после устранения причины штатно завершать cleanup без ручной правки Git. Перепроверить C1, обычное успешное удаление, независимую sibling публикацию и canonical CI на новом SHA. Никакого фикса в этом аудите не вносил.

### Дополнительные замечания
- **Oracle, не production:** standalone intent не входил в hash matrix, что делало утверждение о сохранности его байтов слишком сильным. Exact patched-copy replay с включённым файлом прошёл. Добавить улучшение в будущий тестовый пакет, production исправление не требуется.
- **Доказательность A18:** raw scorer фиксирует классифицированные warning events. Короткий typed recapture не означает гарантированную latency; saturated и крупные synthetic history результаты остаются неудовлетворительными. Не экстраполировать typical на всё использование.
- **Унаследованное ограничение Git:** режим `GIT_CONFIG_NOSYSTEM=1` не делает диагностику APK успешной, потому что скрывает путь witness. Проверено сравнением Git var и наличием guard уже на 13de98a. Документировать режим квалификации, не ослаблять fail-closed. Нового подтверждённого production-блокера по этому признаку нет.

## 11. Решения оператора
1. Принять или отклонить бессрочную остановку cleanup при непроверяемом native outcome в single-version local Linux deployment.
2. Принять observed A18 для нормального расписания или определить отдельный, измеримый large-history/saturation SLA. Safety отказ не ослаблять.
3. По 0354/0355/0356/0362 отдельно решить судьбу строго ограничённого исключения **после** просмотра точных оригиналов; не отмечать Historical PASS.
4. Отдельно разрешить 0361 и отдельно релизное действие. Без принятия пунктов выше не публиковать.

## 12. Предложение 0361
SHA-256 exact file `c962691991a98cc230b540b7c93e111bfe174413fa6586cd6add63e6a438a031` совпал. Сохраняются прежние зависимости, добавлены все 0375–0385; прежние external install, A–F, retained guarantees, read-only downstream copy, independent review и release bookkeeping остаются. Новый checked Git exit и запрет выдавать post-tag факты за pre-tag. Требует exact-SHA hosted Quality и requalification при изменении SHA. Текущий tracked contract не изменён в delta: todo/owner none через 0374, hash `11456113c75727d89633e4ba04fafbd72ac0753ed6b6488d94ba20e798179ec5`. Указанный в reconciliation managed checkout doing и его prior epoch — report-only, не доказательство authority и не операторское согласование нового предложения.

Оригиналы для четырёх исключений: смотрят один exact completion JSON per evidence ID из [proposal, строки 78–85](https://github.com/HaidaDaniel/AgenticProjectKit/blob/4220006/docs/audits/v066-final-corrective/0361.proposed.md#L78-L85); SHA-256 строки без LF и полных байтов соответствующего исходного task Markdown. Подтвердить, что единственная причина Historical refusal — отсутствующий completion-time policy snapshot, и отдельно получить свежий regression результат. Не синтезировать snapshot, не переносить текущий Gate в прошлое и не утверждать неизменность журнала до первого доказуемого снимка.

## 13. Release blockers и точные локальные проверки
- Найти 219-file qualification ZIP и проверить его SHA-256, список 219 записей, manifest всех 218 содержательных файлов, связь raw run/IDs с exact source/dist. В первом ENOENT log извлечь stack/syscall/path, процесс/attempt identity, terminal/reservation state и повтор после отказа; отличить тестовый fixture от реальной невозможности inspect, не опираясь на зелёный повтор.
- Прочитать оригинальный управляющий 0361 checkout, его HEAD/checkout identity, task file bytes, journal claim/epoch/reservation и prior approved/applied record. Сверить distinct main vs managed authority и отсутствует ли позднейший применённый epoch. Сохранить исходного владельца; если нужно урегулирование, сделать его после approval штатными APK preview/amend/recovery командами на подтверждённом lineage, а не заменой Markdown. Проверить original F08 retained multi-hop и четыре exact legacy records по §12.
- Hosted exact-head workflow на будущем release candidate и все предусмотренные 0361 действия не выполнены. Никакой merge/tag/sentinel/downstream работы. **Текущий подтверждённый release blocker — N1/C1**, достаточный сам по себе. Порог покрытия зелёный не отменяет failure. После минимального исправления нужен новый frozen SHA, повтор C1/соседних controls и канонический CI. Отсутствующие локальные свидетельства и решения не требуют отдельного большого рефакторинга.

## 14. v0.6.7
Extract canonical parser boundary, разложить рабочий lifecycle engine только с regression guards, сокращать Git witness amplification и compact warnings на большой истории, управлять retention без потери authority, убрать inherited duplicate suites. Доработка resilience после reboot — отдельная архитектурная задача, не вводить operator override. Обновить oracle standalone intent и отдельно измерять retry-admission и total latency.

## 15. Вердикт
**CHANGES_REQUIRED** для `4220006b8f01af6e58ee9789cc44ec72243a1c4b`. Corrective sprint существенно исправил issuance, порядок authority и отказ на неполной истории. Тем не менее C1 — новый воспроизводимый блокер поддерживаемого recovery, и exact CI красный. Нужна точечная правка распознавания подтверждённого остатка, не ослабление защиты и не переделка lifecycle. Release hold сохраняется.

Ревью не предоставляет разрешение начать 0361, изменить ownership, тегировать или публиковать.

