# Semantic Governor demo — DENY + SHIELD staged net, allowed io:write
MANIFEST governor-demo 0.0.1
TARGET typescript default

CAPABILITY pure io:write net
DENY net
SHIELD allow-net

GOAL main "state == Done"
INVARIANT safe "!has(uncommitted_net)"

MODULE staging_call
INTERFACE Caller
NODE start start
NODE ping step
NODE write step
NODE end end
EDGE start ping
EDGE ping write
EDGE write end

STEP ping net bundle:api/ping
STEP write io:write slot:logImpl
SLOT logImpl "() => void"
FILL logImpl template

EXPORT run_staging
END

FALLBACK on_fail halt
VERIFY on
EMIT skeleton