# ISL — справочник команд

**ISL (Intent Specification Language)** — язык инструкций для CLC. Файлы: `*.isl` (UTF-8). Синтаксис: **строки команд**, одна команда на строку; аргументы разделены пробелами; строки в `"..."`; комментарии `#` до конца строки.

Порядок в файле не строгий, кроме: `MANIFEST` рекомендуется первым; `GOAL` должен быть объявлен до `VERIFY`, если используется автосборка.

---

## Мета и пакет

| Команда | Аргументы | Назначение |
|---------|-----------|------------|
| `MANIFEST` | `id` `version` | Идентификатор спецификации и версия (семантическая строка). |
| `REQUIRE` | `bundle@hash` | Требуемый Context Bundle (хеш или путь `file:...` в локальном режиме). |
| `TARGET` | `lang` [`backend`] | Целевой язык сборки (`typescript`, `rust`, …) и опционально имя backend. |
| `VERIFY` | `on` \| `off` | Включить проверку перед emit (по умолчанию `on`). |

**Пример:**

```isl
MANIFEST invoice-flow 0.1.0
REQUIRE bundle@sha256:abc123...
TARGET typescript default
```

---

## Намерение (логика)

| Команда | Аргументы | Назначение |
|---------|-----------|------------|
| `GOAL` | `id` `"predicate"` | Целевое состояние; `predicate` — выражение в мини-языке предикатов (см. ниже). |
| `INVARIANT` | `id` `"predicate"` | Условие, истинное во всех достижимых состояниях. |
| `FALLBACK` | `id` `action` | Детерминированное поведение при сбое: `halt`, `rollback`, или имя узла CFG. |

---

## Возможности и политика

| Команда | Аргументы | Назначение |
|---------|-----------|------------|
| `CAPABILITY` | `effect` … | Разрешённые классы эффектов: `pure`, `io:read`, `io:write`, `net`, `db`, `fs`, `exec`, или кастом `domain:action`. |
| `DENY` | `effect` … | Явный запрет (проверка: эффект шага ∉ deny, ⊆ capability). |
| `SHIELD` | `policy_id` | Именованный набор политик; `allow-<effect>` может ослабить `DENY` для governor. |

**Пример:**

```isl
CAPABILITY pure io:read fs:read
DENY net exec
```

---

## Модули и интерфейсы

| Команда | Аргументы | Назначение |
|---------|-----------|------------|
| `MODULE` | `name` | Начало модуля (контекст до следующего `MODULE` или `END`). |
| `END` | — | Закрыть текущий модуль. |
| `INTERFACE` | `name` | Имя экспортируемого интерфейса модуля. |
| `IMPORT` | `ref` [`as` `alias`] [`seal@hash`] | Символ из Context Bundle (`pkg.Type`, `file:path#Symbol`) или `module:<alias>/<export>` при compose; опционально `seal@` для пинning sealed субмодуля. |
| `IMPORT_MODULE` | `path` `seal@hash` [`as` `alias`] [`interface` `Name`] | Корневой уровень: подключить **sealed** субмодуль (верификация VCIR + совпадение SBP `seal`; путь относителен к compose-файлу). |
| `INTERFACE_BIND` | `alias` `Interface` [`effects` `eff` …] [`exports` `sym` …] | Проверка границы compose: эффекты и экспорт интерфейса субмодуля. |
| `EXPORT` | `symbol` … | Экспортируемые имена модуля. |

---

## CFG (управление)

| Команда | Аргументы | Назначение |
|---------|-----------|------------|
| `NODE` | `id` `kind` | Узел графа: `kind` = `start` \| `step` \| `choice` \| `merge` \| `end` \| `fallback`. |
| `EDGE` | `from` `to` [`when` `"pred"`] | Переход; опционально охранное условие. |
| `STEP` | `id` `effect` `ref` | Сокращение: узел `step` с эффектом и ссылкой на реализацию/slot. |
| `PRE` | `step_id` `"predicate"` | Предусловие шага. |
| `POST` | `step_id` `"predicate"` | Постусловие шага. |

**Модульная композиция (sealed VCIR):**

```isl
IMPORT_MODULE mod-a.isl seal@sha256:... as moda interface Greeter
IMPORT_MODULE mod-b.isl seal@sha256:... as modb interface Logger
INTERFACE_BIND moda Greeter effects pure exports greet
INTERFACE_BIND modb Logger effects io:write exports writeln

MODULE app
IMPORT module:moda/greet
STEP run pure module:moda/greet
END
```

Перед compose получите `seal` для каждого субмодуля: `clc seal mod-a.isl` (путь в `IMPORT_MODULE` должен совпадать с аргументом `clc seal` — запускайте `seal` из той же рабочей директории, относительно которой задан путь в `IMPORT_MODULE`, обычно `examples/`).

### Modular compose workflow

Полный e2e по sealed субмодулям `mod-a` / `mod-b` / `mod-c` и корню `compose.isl` (пайплайн greet → format → log, `GOAL` / `INVARIANT`, `INTERFACE_BIND`):

```bash
npm install && npm run build
npm run compose-chain
```

По шагам (из корня репозитория):

```bash
# 1) Верификация leaf-модулей
node dist/cli.js verify examples/mod-a.isl
node dist/cli.js verify examples/mod-b.isl
node dist/cli.js verify examples/mod-c.isl

# 2) SBP seal (пути как в IMPORT_MODULE — из каталога examples/)
cd examples
node ../dist/cli.js seal mod-a.isl
node ../dist/cli.js seal mod-b.isl
node ../dist/cli.js seal mod-c.isl
cd ..

# 3) Вставьте seal@sha256:… в IMPORT_MODULE compose.isl, затем compose
node dist/cli.js verify examples/compose.isl
node dist/cli.js compose examples/compose.isl

# 4) TypeScript на субмодулях (корень compose — merge VCIR, emit-ts только для leaf)
cd examples
node ../dist/cli.js emit-ts mod-a.isl -o generated-compose
node ../dist/cli.js emit-ts mod-b.isl -o generated-compose
node ../dist/cli.js emit-ts mod-c.isl -o generated-compose
node ../dist/cli.js fill-ts mod-a.isl -o generated-compose --templates slots --skip-tsc
node ../dist/cli.js fill-ts mod-b.isl -o generated-compose --templates slots --skip-tsc
node ../dist/cli.js fill-ts mod-c.isl -o generated-compose --templates slots
```

Только verify + compose без emit:

```bash
npm run compose-example
```

**Пример:**

```isl
MODULE core
NODE start start
NODE load step
NODE done end
EDGE start load
EDGE load done
STEP load pure slot:loadData
PRE load "state == Init"
POST load "state == Loaded"
END
```

---

## Слоты (сборка кодом)

| Команда | Аргументы | Назначение |
|---------|-----------|------------|
| `SLOT` | `id` `"type_sig"` | Дыра для LLM/человека; сигнатура в стиле целевого языка или neutral types. |
| `FILL` | `slot_id` `strategy` | `llm` \| `template` \| `ref:path` — кто заполняет слот. |
| `ALLOW_IMPORT` | `slot_id` `ref` … | Разрешённые импорты из bundle при заполнении. |

**Пример:**

```isl
SLOT loadData "() => Promise<LoadedState>"
FILL loadData llm
ALLOW_IMPORT loadData bundle:types/LoadedState
```

---

## Контекст (Context Loop)

| Команда | Аргументы | Назначение |
|---------|-----------|------------|
| `CONTEXT` | `need` `ref` … | Запросить включение в bundle (файл, схема, символ). |
| `CONTEXT` | `freeze` | Зафиксировать текущий снимок контекста (при компиляции CLI). |
| `ASSERT_CTX` | `"predicate"` | Утверждение о bundle (например, символ существует). |

### Пара `file:types/...` и `bundle:types/<Name>`

В одной строке `CONTEXT need` можно указать пару: срез TypeScript-файла и слот bundle-типа с тем же именем символа:

```isl
CONTEXT need file:types/greeting.ts#GreetingMessage bundle:types/GreetingMessage
```

CLI (`clc context ingest` / `context closure`) при обработке `file:types/...#Name` регистрирует символ под ключом `types/Name`. Для `bundle:types/Name` ingest подтягивает тот же срез, если:

- в этом же `CONTEXT need` есть согласованная ссылка `file:types/...#Name`, или
- под `--root` в каталоге `types/` найден `.ts`-файл с экспортом `Name` (например `examples/types/greeting.ts` для `GreetingMessage`).

См. `examples/context-closure.isl` и `npm run closure-example`.

---

## Сборка и печать

| Команда | Аргументы | Назначение |
|---------|-----------|------------|
| `EMIT` | `what` | `vcir` \| `skeleton` \| `sbp` — что выдать на этапе CLI. |
| `SEAL` | — | Флаг в ISL: спецификация ожидает SBP-seal после verify. CLI: `clc seal <file.isl> [--bundle path]` выводит JSON (`bundleHash`, `islPathHash`, `vcirHash`, `verifierVersion`, `seal`). |

---

## Предикаты (мини-язык)

Используются в `GOAL`, `INVARIANT`, `PRE`, `POST`, `EDGE when`, `ASSERT_CTX`.

**Verifier v0.3** исполняет подмножество (не SMT): разбор предиката, проверка при `clc verify` / `verifyVcir`. При сбое коды `pred.parse`, `pred.goal`, `pred.invariant`; в CLI опционально строка `hint:` с подсказкой counterexample.

### Конструкции v0.3

| Форма | Смысл |
|-------|--------|
| `reachable` | В каждом модуле CFG есть путь `start` → `end`. |
| `step:<id>` | Шаг объявлен и его узел достижим из `start`. |
| `effect:<name>` | Существует достижимый шаг с эффектом `<name>` (например `effect:io:write`). |
| `!effect:<name>` | Инвариант: ни один достижимый шаг не имеет этот эффект. |
| `effect:<name> == false` | Нет достижимого шага с таким эффектом. |
| `effect(stepId) == "pure"` | Эффект шага сравнивается со строковым литералом. |
| `has(symbol)` | Символ есть в Context Bundle (`types/...`, короткое имя). |
| `state == Done` | GOAL: абстрактное состояние `Done`, когда все модули достигают `end`. |
| Литералы | `true`, `false`, числа, строки в `"..."`. |
| Операторы | `==`, `!=`, `&&`, `||`, `!`, скобки. |

### INVARIANT (секция намерения)

`INVARIANT id "predicate"` должно оставаться истинным при статическом анализе достижимых шагов VCIR. Типичные шаблоны:

```isl
INVARIANT no_net "!effect:net"
INVARIANT types_bound "has(types/OrderRef)"
GOAL completed "state == Done"
```

`VERIFY off` отключает проверку предикатов вместе с остальными проверками verify.

Пример e2e: `examples/order-cancel.isl` + `npm run order-chain`.

Полный SMT для всех выражений не требуется; неподдержанный синтаксис даёт `pred.parse`.

---

## Полный минимальный пример

```isl
MANIFEST hello-clc 0.0.1
TARGET typescript default
CAPABILITY pure io:write

GOAL main "state == Done"
INVARIANT safe "!has(uncommitted_net)"

MODULE hello
INTERFACE Greeter
NODE start start
NODE greet step
NODE end end
EDGE start greet
EDGE greet end

STEP greet io:write slot:greetImpl
SLOT greetImpl "(name: string) => void"
FILL greetImpl llm

FALLBACK on_fail halt
VERIFY on
EMIT sbp
```

---

## Refinement Ledger

**Refinement Ledger** — JSON-журнал сужения намерения: `L0_nl` → `L1_cases` → `L2_sketch` → `L3_isl` (утверждённый ISL). Каждая запись: `id`, `level`, `content` (строка или JSON), `parentId`, `hash` (sha256 канонического payload), опционально `createdAt`. Файл: `refinement-ledger/0.1`, поле `chainHash` над цепочкой `hash` записей, `anchor.entryId` указывает на якорь `L3_isl`.

Схема: `src/schemas/ledger.ts`. Хеши — те же правила, что у SBP (`stableStringify` + `sha256:`).

| Уровень | Содержимое |
|---------|------------|
| `L0_nl` | Черновик на естественном языке |
| `L1_cases` | Кейсы; в JSON можно передать `effects: [...]` для проверки сужения |
| `L2_sketch` | Эскиз CFG / шагов (текст или ISL-подобные строки) |
| `L3_isl` | Полный текст ISL (якорь после human sign-off) |

**Сужение (MVP):** `clc refine narrow` сравнивает явные `CAPABILITY` / `STEP` и опциональный массив `effects` в JSON с эффектами якорного `L3_isl`; шаг не должен **расширять** набор относительно утверждённого ISL. Эвристика без NLP.

```bash
clc refine init ledger.json --isl examples/hello-module.isl
clc refine add ledger.json --level L1_cases --json '{"cases":[...],"effects":["pure","io:write"]}'
clc refine show ledger.json
clc refine narrow ledger.json
```

Пример: `examples/refinement/hello.ledger.json` → `examples/hello-module.isl`.

**Compile gate (opt-in):** флаг `--ledger path.json` у `clc verify`, `clc seal`, `clc emit-ts`, `clc emit-rust`, `clc fill-ts` перед компиляцией вызывает ту же проверку, что `clc refine narrow`: `anchor.islPath` (относительно текущего каталога) должен совпадать с компилируемым ISL; при нарушении выход с кодом **`refine.narrow`**. Без `--ledger` поведение прежнее.

```bash
clc verify examples/hello-module.isl --bundle examples/bundle.json \
  --ledger examples/refinement/hello.ledger.json
npm run refined-hello-chain
```

---

## CLI (CLC)

| Команда shell | Действие |
|---------------|----------|
| `clc parse <file.isl>` | Разбор и ошибки синтаксиса |
| `clc verify <file.isl> [--bundle path] [--ledger path]` | Verifier v0.3 (GOAL/INVARIANT) + v1 при `IMPORT_MODULE`; опционально narrow gate |
| `clc compose <file.isl> [--bundle path]` | Seal-check субмодулей, merge VCIR JSON, verifier v1 |
| `clc seal <file.isl> [--bundle path] [--ledger path]` | Verify + JSON SBP seal |
| `clc emit-ts <file.isl> [-o dir] [--ledger path]` | Скелет TypeScript |
| `clc emit-rust <file.isl> [-o dir] [--bundle path] [--ledger path]` | Скелет Rust (`Cargo.toml`, те же slots из VCIR) |
| `clc fill-ts <file.isl> [-o dir] [--bundle path] [--ledger path] [--templates dir]` | Заполнить слоты + `tsc --noEmit` |
| `clc fill-rust <file.isl> [-o dir] [--bundle path] [--templates dir] [--skip-cargo]` | Заполнить `unimplemented!` + `cargo check` |
| `clc vcir <file.isl>` | Вывести VCIR JSON |
| `clc context plan <file.isl>` | Список `CONTEXT need` для loop |
| `clc context ingest <file.isl> --bundle path --root dir` | Влить `file:` срезы в Context Bundle (идемпотентно, `meta.ingest`) |
| `clc context closure <file.isl> [--bundle path] [--root dir] [--max-rounds N]` | Цикл plan→ingest, пока ссылки bundle в ISL не закроются; JSON `{ closed, rounds, remainingNeeds[], bundlePath?, bundleHash? }` |
| `clc refine init <ledger.json> --isl <file.isl>` | Якорь `L3_isl` из ISL |
| `clc refine add <ledger.json> --level L* [--text \| --json] [--parent id]` | Новая запись + пересчёт `chainHash` |
| `clc refine show <ledger.json>` | JSON журнала |
| `clc refine narrow <ledger.json>` | Проверка сужения vs якорь L3 |

**Context Bundle (closure):** обязательны `version` и `symbols`; для идемпотентного ingest — `meta.ingest[]` с `{ ref, contentHash }`; после ingest — `hash` (sha256 контента без поля hash). Старые `examples/bundle.json` и `bundle-order.json` без `meta` остаются валидными.

При неполном closure `clc verify` по-прежнему выдаёт `ref.unresolved`, `ref.import`, `assert_ctx` для отсутствующих символов.

```bash
npm run closure-example
clc verify examples/context-closure.isl --bundle examples/closure-bundle.json
```

---

## Версионирование языка

Текущая версия справочника: **ISL 0.1** (2026-12-01). Несовместимые изменения поднимают `MANIFEST` / версию в `clc` package.

## Semantic Governor

Опасные эффекты (`net`, `exec`, `db`, `io:write`, см. `src/governor/policy.ts`) проверяются **до** исполнения: нет в `CAPABILITY` → `governor.capability`; есть в `DENY` без `SHIELD allow-<effect>` → `governor.deny`.

```bash
clc governor check <file.isl> [--bundle path]
```

Примеры: `examples/governor-demo.isl`, `examples/governor-blocked.isl`.

---

См. также: [context-loop-compiler.md](context-loop-compiler.md), [vic-pattern.md](vic-pattern.md).
