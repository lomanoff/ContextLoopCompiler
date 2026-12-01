# ISL command reference (CLC repo excerpt)

Full project docs live in the AI-VCI Context store. This file tracks **CLC-visible** commands only.

## Capabilities and policy

| Command | Purpose |
|---------|---------|
| `CAPABILITY` | Allowed step effects (`pure`, `io:write`, `net`, `db`, `exec`, …) |
| `DENY` | Explicitly forbidden effects |
| `SHIELD` | Named governor policy id; `allow-<effect>` shields can stage exceptions with `DENY` |

## Semantic Governor

Before **dangerous** effects (`net`, `exec`, `db`, `io:write` — configurable in `src/governor/policy.ts`), the verifier runs **governStep**:

- Dangerous effect not covered by `CAPABILITY` → verify error `governor.capability`
- Dangerous effect on `DENY` (no matching `SHIELD allow-<effect>`) → `governor.deny`

Non-dangerous effects still use verifier v0 `effect.capability` checks.

### CLI

```bash
clc governor check <file.isl> [--bundle path]
```

Prints JSON: `{ ok, dangerousEffects, steps: [{ module, stepId, effect, dangerous, allowed, code?, reason? }] }`.

Examples: `examples/governor-demo.isl`, `examples/governor-blocked.isl`.