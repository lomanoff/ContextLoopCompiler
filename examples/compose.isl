# Compose two sealed submodules + thin orchestrator module
MANIFEST compose-demo 0.1.0
TARGET typescript default
CAPABILITY pure io:write

IMPORT_MODULE mod-a.isl seal@sha256:c3600cb391d4e5d43b02ea85392ade2520e16ee9d69092fcf22f3849a49e2208 as moda interface Greeter
IMPORT_MODULE mod-b.isl seal@sha256:f46b069d04ffb6f37af310ee7b74f4bebc34c53dca24f56484815cb91b2f441f as modb interface Logger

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