# CLC MVP example — hello module with one slot
MANIFEST hello-clc 0.0.1
REQUIRE bundle@sha256:fixture-hello
TARGET typescript default

CAPABILITY pure io:write

GOAL main "state == Done"
INVARIANT safe "!has(uncommitted_net)"

MODULE hello
INTERFACE Greeter
IMPORT bundle:types/GreetingMessage as GreetingMessage

NODE start start
NODE greet step
NODE end end
EDGE start greet
EDGE greet end

STEP greet io:write slot:greetImpl
SLOT greetImpl "(name: string) => void"
FILL greetImpl llm
ALLOW_IMPORT greetImpl bundle:types/GreetingMessage

EXPORT greetImpl run_hello
END

CONTEXT need bundle:types/GreetingMessage bundle:policies/safe-io

FALLBACK on_fail halt
VERIFY on
EMIT skeleton