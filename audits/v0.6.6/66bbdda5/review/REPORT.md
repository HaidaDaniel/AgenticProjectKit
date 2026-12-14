# APK v0.6.6: финальное независимое ревью N1/C1

> Публичная копия уже проведённого независимого аудита. Исторический вердикт относится только к указанному SHA. Локальные идентификаторы и пути при необходимости скрыты. См. [доказательства](EVIDENCE.md).

## Вердикт

**BLOCKED_WITH_EVIDENCE** для `66bbdda5`: сам N1/C1 закрыт, затронутые защитные проверки и независимый canonical CI прошли. Подтверждённого нового production-блокера нет. Итоговое APPROVED остановлено на обязательных источниках: нового developer ZIP и причин остановки двух его прогонов, прямой сверки managed 0361 и отсутствия 0386 в прежнем проекте контракта. Это не запрос на новый corrective sprint. Разрешения начать 0361 или выпускать релиз нет.

## 1. Предмет и идентичность

- Предыдущий предмет аудита: `4220006b8f01af6e58ee9789cc44ec72243a1c4b`.
- Implementation: `7f4d9b158a6f15b738ab7784d18854f3084d268f`.
- Frozen candidate: `66bbdda5c8f66c8ae58cc91d6d8f6267a2b222f9`, ровно два коммита после 4220006; implementation его непосредственный родитель.
- Frozen Git tree `5d238db3151e715fa784600bbfd4dedef9a21316`, src `7b6513a5dc572fbcde3ab9f0b39341f35f0b54ac`, dist `8aa266102be8e204f0926665f939479de5b3df4b`. Src/dist тождественны implementation commit. Закрывающий коммит меняет только карточку 0386 и docs/progress. [Corrective diff](https://github.com/HaidaDaniel/AgenticProjectKit/compare/4220006...66bbdda5) · [handoff](https://github.com/HaidaDaniel/AgenticProjectKit/blob/66bbdda5/docs/audits/v066-n1/README.md).
- Подтверждённый предыдущий аудит переиспользован. Синтетические прогоны в отдельных disposable checkout, без изменений production, состояния задач, release, GitHub refs или downstream.

## 2. N1/C1 и соседние гарантии

| Проверка | Результат |
|---|---|
| Тот же оригинальный C1, что упал на 4220006 | PASS 4/4 на Git 2.56.1 и 2.47.3, локальном диске и tmpfs, Node22.22.1, не root |
| Независимый исходный probe, повтор после возврата прав | PASS: фактически проверены сохранённый исходный .git, отсутствие sealed admin и рабочие права; cleanup убрал checkout, intent и workspace record |
| Новый штатный N1 | PASS 4/4 на той же матрице, в том числе отказ для чужого указателя, изменённых байтов, добавочного текста и symlink; правильные оригинальные байты затем проходят |
| Original C1 negative/positive | PASS: при сохранённой причине отказ, защищённые operator bytes, заменённая администрация и quarantine, конфликт/недоступность, отказ rollback после начала native. Штатное завершение при полной authority проходит |
| F02 late target writer | Два независимых контрольных прогона: late writer дошёл до guard и отказал, cleanup также отказал безопасно из-за смены witness, proof сохранился. Это не два успешных cleanup |
| Позитив recovery после churn | Отдельный benign replay: первый отказ до запуска Git (nativeStarted=false), поддерживаемый повтор завершил очистку; Historical Gate дал тот же proof |
| F03 конфликт третьего источника | Gate и cleanup отказали, workspace сохранился |
| F08 и связанные C1 проверки | 19/19 exact focused source, в том числе 16 F08 ownership/epoch/recovery и три C1 controls. Это не повтор исторического аудита всех F01–F09 |

Исправление узкое. До просмотра остатка код проверяет исходный seal, authority, quiescence, receipt и отсутствие или точное соответствие регистрации. Для регулярного одно-ссылочного .git принимаются только канонические абсолютные байты с LF по `intent.registration.path`; указатель не разыменовывается. Ошибочное требование живого admin path снято только здесь. Защита от подмены/чужой регистрации и заключительная повторная проверка остаются. [Сканирование остатка](https://github.com/HaidaDaniel/AgenticProjectKit/blob/66bbdda5/src/core/workspaces/index.ts#L3298-L3367) · [Recovery authority](https://github.com/HaidaDaniel/AgenticProjectKit/blob/66bbdda5/src/core/workspaces/index.ts#L3381-L3407).

Отдельно проверил настройку Git `worktree.useRelativePaths=true`: штатное создание managed worktree само отказывается раньше, на существующей проверке путей, сохраняет оставшиеся данные и сообщает о неполной записи. Этот код не менялся в 0386. Для подтверждённого managed envelope использовать канонические абсолютные указатели. Это не новая N1-регрессия и не повод ослаблять правило при очистке.

## 3. CI и source/dist

**PASS, exit 0**, неизменённая `pnpm quality:ci` на exact 66bbdda5, Node 22.22.1 / pnpm 10.28.1 / Git 2.56.1. Изолированные пустые system/global Git configs, marker-free tmpfs, frozen install из ранее наполненного store, около 12 мин 52 с вместе с установкой. **1315/1315 source, 38/38 docs**, typecheck, lint и docs consistency прошли. Coverage lines/statements 91.45%, functions 98.36%, branches 83.06%, 104 production sources / 1012 raw V8 files. Ни tracked drift, ни дополнительных тестовых отказов нет.

Отдельный `pnpm build` с pinned Node 22.22.1, pnpm 10.28.1 подтвердил 124 dist-файла: Git status с tracked/untracked/ignored проверкой завершился 0 с пустым выводом, tracked diff также пуст. Workflow API не показал runs на точном 66bbdda5; локальный CI не является hosted qualification.

У двух остановленных мной предварительных прогонов предыдущего `4220006` причина отдельно установлена: `GIT_CONFIG_NOSYSTEM=1` скрывал системный config witness. Я прервал их сам; квалификационный прогон после исправления окружения тогда дошёл до отдельного C1 failure. Это не те же прогоны, что отчёт разработчика по 0386.

Два остановленных прогона 0386 и последующий последовательный PASS 1315+38 описаны в опубликованном ранее handoff/статусе разработчика, но доступны не сырые termination metadata. Нельзя установить, был ли это внешний abort, ресурсный предел, таймаут или тестовая ошибка, и нельзя подтвердить флаги/покрытие строго того запуска. `scripts/test-source.mjs`, quality:ci и lockfile не изменены в corrective diff; tracked команда передаёт все test files в Node runner, без явного serial flag. Собственный неизменённый canonical run отличен от developer sequential run. Для последнего нужны оба stop logs с exit/signal и успешный полный log, pinned environment, exact args и SHA binding. Нельзя считать прежний отдельно опубликованный ENOENT одним из двух остановленных прогонов.

## 4. Исходный ENOENT

Не просто пересказ: проверены байты [first-proc-quality.log.gz](https://github.com/HaidaDaniel/AgenticProjectKit/blob/66bbdda5/docs/audits/v066-n1/evidence/first-proc-quality.log.gz). Распакованный SHA-256 `bfa902b4076a293b664a23a22bd49c5e2bd51c1abd7bb9bdd76c6087c34fb0e5` совпал с опубликованным индексом export. Log показывает один failure: reused-PID guardian test получил `lstat '/proc/32343' ENOENT` вместо ожидаемого отсутствия диагностического отказа. Это **безопасный отказ**, не неправильная авторизация, сигнал или потеря данных. Исчезновение PID между перечислением и внутренним stat согласуется с наблюдением, но точное событие не доказано. В коде явный stat отдельного PID обрабатывает ENOENT/ESRCH, внешний обход `opendir('/proc')` и его асинхронный итератор имеют общий fail-closed catch. Guardian source не изменён. Exact focused test reused PID отдельно прошёл 1/1 и вошёл в зелёный новый canonical CI. Зелёный повтор подтверждает преходящий характер конкретного тестового отказа, но не устраняет возможность повторения. Не снижать требования proof, не вводить ручной override.

## 5. ZIP, legacy, managed 0361

| Обязательство | Результат независимой проверки |
|---|---|
| Новый ZIP sha256 `8a0e078f4936feaeecce097f04b60a613f274025fb90310f9031326f4edf1e21` | BLOCKED: самого ZIP нет в этом чате, Библиотеке и доступной файловой среде. Published archive.json относится к **предыдущему** ZIP `17a9d26a…`. Содержимое опубликованных выгрузок проверено отдельно; manifest нового ZIP не подтверждён |
| 0354, 0355, 0356, 0362 | 4/4 опубликованных record bytes: line SHA-256 с/без LF, evidence IDs и полный JSONL `ec9144e79e5360018e9ad5c3c45d9eaf339e6896cf4f0f2d0ac7315e0cb5f77a` совпали с индексом и предложением. Нет completion-time policy snapshot. Historical Gate остаётся BLOCKED; оригинальный mutable journal и неизменность до intake не подтверждены |
| Applied amendment records | 6/6 выгруженных epoch lines и 6/6 preview bytes: SHA-256 и связки epoch, baseline, full approval/amendment digests сопоставлены. Среди них старый применённый 0361 `7f3d7b66…`, это не согласие на новый проект |
| 0361 primary и managed | Primary на frozen: todo/owner none, SHA файла `11456113c75727d89633e4ba04fafbd72ac0753ed6b6488d94ba20e798179ec5`. Managed snapshot от 08:31 UTC: doing, `[managed identifier redacted]`, HEAD `[managed identifier redacted]`, контракт через 0379, старый epoch `13b11b19…`. Managed HEAD и live journals недоступны для прямого независимого чтения; snapshot не доказывает актуальное состояние или отсутствие дальнейшего epoch |
| Предлагаемый контракт 0361 | Байты прежние: `c962691991a98cc230b540b7c93e111bfe174413fa6586cd6add63e6a438a031`. Дизайн pre-tag/post-tag, hosted exact SHA, legacy exception и отдельные полномочия сохраняют смысл. **Не актуален для применения без корректировки:** deps заканчиваются на 0385, отсутствует 0386 и привязка N1/C1 к новым acceptance/evidence. После локальной сверки нужен новый supported preview с 0386, отдельное подтверждение и managed authority; ничего не применял |

Проверенные экспорты: [legacy index](https://github.com/HaidaDaniel/AgenticProjectKit/blob/66bbdda5/docs/audits/v066-n1/evidence/legacy.json), [applied index](https://github.com/HaidaDaniel/AgenticProjectKit/blob/66bbdda5/docs/audits/v066-n1/evidence/amendments.json), [managed capture](https://github.com/HaidaDaniel/AgenticProjectKit/blob/66bbdda5/docs/audits/v066-n1/evidence/0361.json), [proposed contract](https://github.com/HaidaDaniel/AgenticProjectKit/blob/66bbdda5/docs/audits/v066-final-corrective/0361.proposed.md).

## 6. Оставшиеся ограничения и решения

- **Поддерживаемая среда:** одна совместимая версия, локальный Linux и доступная исходная identity/authority. Reboot/смена PID namespace/невозможность проверить native outcome могут оставить cleanup, в том числе другие cleanup того же repo, заблокированным. Это отдельная граница доступности, не повод обходить fail-closed. Принятие этой границы остаётся решением оператора.
- **Нагрузка:** прежняя typical A18 квалификация охватывает 0/24/100 archives и заданную paced-нагрузку. Насыщенная нагрузка, тяжёлая история и разные файловые системы не получают SLA автоматически. Повтор A18 с нуля для двух строк residue logic не нужен.
- **Документальные обязательства:** получить ZIP и проверить SHA/внутренний manifest, два остановленных лога и argv successful sequential; сверить исходный управляемый checkout и журналы на его машине. Подтвердить ограниченное legacy исключение четырёх exact completion records только отдельным решением; не синтезировать snapshot и не выставлять Historical PASS.
- **Переход к 0361:** обновить и отдельно согласовать новый preview с 0386 после сверки authority. Exact-SHA hosted Quality, операторское разрешение 0361 и разрешение публикации три разные вещи. Не запускались.

