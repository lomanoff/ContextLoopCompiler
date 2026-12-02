# Compose three sealed submodules — greet → format → log orchestrator
MANIFEST compose-demo 0.1.0
TARGET typescript default
CAPABILITY pure io:write

GOAL pipeline_done "state == Done"
INVARIANT no_net "!effect:net"

IMPORT_MODULE mod-a.isl seal@sha256:eb600a2026faacce5c09758b4cc90a0161467681355be2d2ae8be3440c664dd2 as moda interface Greeter
IMPORT_MODULE mod-b.isl seal@sha256:a138a91a49dd2ed791e560de622547553e68e409f01341ccdc9d8a28275c64ad as modb interface Logger
IMPORT_MODULE mod-c.isl seal@sha256:fe5545a51482e279a055e1892e8cf6b4e86ae8437349b3b6697ee5ae3f7c36ba as modc interface Formatter

INTERFACE_BIND moda Greeter effects pure exports greet
INTERFACE_BIND modb Logger effects io:write exports writeln
INTERFACE_BIND modc Formatter effects pure exports format

MODULE app
INTERFACE App
IMPORT module:moda/greet
IMPORT module:modc/format
IMPORT module:modb/writeln
NODE start start
NODE greet step
NODE format step
NODE log step
NODE end end
EDGE start greet
EDGE greet format
EDGE format log
EDGE log end
STEP greet pure module:moda/greet
STEP format pure module:modc/format
STEP log io:write module:modb/writeln
EXPORT run_pipeline
END

VERIFY on
EMIT vcir