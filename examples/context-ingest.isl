# Ingest fixture — CONTEXT need with file: slice under examples/
MANIFEST ingest-fixture 0.0.1
TARGET typescript default

MODULE fixture
NODE start start
NODE end end
EDGE start end
END

CONTEXT need file:types/greeting.ts#GreetingMessage bundle:types/GreetingMessage

VERIFY off
EMIT skeleton