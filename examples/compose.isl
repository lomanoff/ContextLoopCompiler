# Compose two sealed submodules + thin orchestrator module
MANIFEST compose-demo 0.1.0
TARGET typescript default
CAPABILITY pure io:write

IMPORT_MODULE mod-a.isl seal@sha256:eb600a2026faacce5c09758b4cc90a0161467681355be2d2ae8be3440c664dd2 as moda interface Greeter
IMPORT_MODULE mod-b.isl seal@sha256:a138a91a49dd2ed791e560de622547553e68e409f01341ccdc9d8a28275c64ad as modb interface Logger

INTERFACE_BIND moda Greeter effects pure exports greet
INTERFACE_BIND modb Logger effects io:write exports writeln

MODULE app
INTERFACE App
IMPORT module:moda/greet
IMPORT module:modb/writeln
NODE start start
NODE run step
NODE end end
EDGE start run
EDGE run end
STEP run pure module:moda/greet
EXPORT run_app
END

VERIFY on
EMIT vcir