# Sealed submodule C — Formatter (pure)
MANIFEST mod-c 0.1.0
TARGET typescript default
CAPABILITY pure

MODULE format
INTERFACE Formatter
NODE start start
NODE format step
NODE end end
EDGE start format
EDGE format end
STEP format pure slot:formatCore
SLOT formatCore "(msg: string) => string"
EXPORT format
END

VERIFY on
EMIT vcir