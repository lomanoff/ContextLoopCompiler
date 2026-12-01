# Context closure example — ingest file: slice until bundle refs close
MANIFEST context-closure 0.0.1
TARGET typescript default

MODULE use
IMPORT bundle:types/GreetingMessage as GreetingMessage
NODE start start
NODE end end
EDGE start end
END

CONTEXT need file:types/greeting.ts#GreetingMessage bundle:types/GreetingMessage
ASSERT_CTX has(bundle:types/GreetingMessage)

VERIFY on
EMIT skeleton