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
| `SHIELD` | `policy_id` | Именованный набор политик (ссылка на bundle `policies/<id>`). |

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
| `IMPORT` | `ref` [`as` `alias`] | Символ из Context Bundle (`pkg.Type`, `file:path#Symbol`). |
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

---

## Сборка и печать

| Команда | Аргументы | Назначение |
|---------|-----------|------------|
| `EMIT` | `what` | `vcir` \| `skeleton` \| `sbp` — что выдать на этапе CLI. |
| `SEAL` | — | Флаг в ISL: спецификация ожидает SBP-seal после verify. CLI: `clc seal <file.isl> [--bundle path]` выводит JSON (`bundleHash`, `islPathHash`, `vcirHash`, `verifierVersion`, `seal`). |

---

## Предикаты (мини-язык)

Используются в `GOAL`, `INVARIANT`, `PRE`, `POST`, `EDGE when`:

- Идентификаторы состояния: `state`, поля `state.field`
- Литералы: строки, числа, `true` / `false`
- Операторы: `==`, `!=`, `&&`, `||`, `!`, `in`
- Вызовы: `has(symbol)`, `effect(step) == "pure"`

Полный SMT не обязателен в v0; verifier может проверять подмножество синтаксиса.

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

## CLI (CLC)

| Команда shell | Действие |
|---------------|----------|
| `clc parse <file.isl>` | Разбор и ошибки синтаксиса |
| `clc verify <file.isl> [--bundle path]` | Verify v0 |
| `clc seal <file.isl> [--bundle path]` | Verify + JSON SBP seal |
| `clc emit-ts <file.isl> [-o dir]` | Скелет TypeScript |
| `clc vcir <file.isl>` | Вывести VCIR JSON |
| `clc context plan <file.isl>` | Список `CONTEXT need` для loop |
| `clc context ingest <file.isl> --bundle path --root dir` | Влить `file:` срезы в Context Bundle (идемпотентно, `meta.ingest`) |

---

## Версионирование языка

Текущая версия справочника: **ISL 0.1** (2026-12-01). Несовместимые изменения поднимают `MANIFEST` / версию в `clc` package.

См. также: [context-loop-compiler.md](context-loop-compiler.md), [vic-pattern.md](vic-pattern.md).