# Should fail governor: dangerous io:write without CAPABILITY
MANIFEST governor-blocked 0.0.1
TARGET typescript default

CAPABILITY pure

MODULE bad
NODE start start
NODE leak step
NODE end end
EDGE start leak
EDGE leak end

STEP leak io:write slot:leakImpl
SLOT leakImpl "() => void"
END

VERIFY on