# Order cancel / refund — verifier v0.3 e2e (GOAL + INVARIANT predicates)
MANIFEST order-cancel 0.0.1
REQUIRE bundle@sha256:fixture-order
TARGET typescript default

CAPABILITY pure io:write

GOAL completed "state == Done"
INVARIANT no_net "!effect:net"
INVARIANT types_bound "has(types/OrderRef)"

MODULE order
INTERFACE OrderFlow
IMPORT bundle:types/OrderRef as OrderRef

NODE start start
NODE validate step
NODE cancel step
NODE refund step
NODE done end
EDGE start validate
EDGE validate cancel
EDGE cancel refund
EDGE refund done

STEP validate pure slot:validateOrder
STEP cancel io:write slot:cancelOrder
STEP refund pure slot:refundOrder

SLOT validateOrder "(orderId: string) => boolean"
SLOT cancelOrder "(orderId: string) => void"
SLOT refundOrder "(orderId: string) => void"
FILL validateOrder llm
FILL cancelOrder llm
FILL refundOrder llm

EXPORT run_cancel_refund
END

CONTEXT need bundle:types/OrderRef bundle:policies/safe-io

FALLBACK on_fail halt
VERIFY on
EMIT skeleton