# Sealed submodule A — Greeter (pure)
MANIFEST mod-a 0.1.0
TARGET typescript default
CAPABILITY pure

MODULE core
INTERFACE Greeter
NODE start start
NODE greet step
NODE end end
EDGE start greet
EDGE greet end
STEP greet pure slot:greetCore
SLOT greetCore "(name: string) => string"
EXPORT greet
END

VERIFY on
EMIT vcir