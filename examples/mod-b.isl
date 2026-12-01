# Sealed submodule B — Logger (io:write)
MANIFEST mod-b 0.1.0
TARGET typescript default
CAPABILITY pure io:write

MODULE logging
INTERFACE Logger
NODE start start
NODE log step
NODE end end
EDGE start log
EDGE log end
STEP log io:write slot:logCore
SLOT logCore "(msg: string) => void"
EXPORT writeln
END

VERIFY on
EMIT vcir