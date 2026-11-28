"""ContextVar propagation for HTTP request_id -> LLM span correlation."""

from contextvars import ContextVar, Token

_request_id_var: ContextVar[str | None] = ContextVar("apphealthtele_request_id", default=None)


def get_current_request_id() -> str | None:
    """Return the active request_id bound to the current async/thread context."""
    return _request_id_var.get()


def set_current_request_id(request_id: str | None) -> Token[str | None]:
    """Bind a request_id to the current execution context and return its reset token."""
    return _request_id_var.set(request_id)


def reset_current_request_id(token: Token[str | None]) -> None:
    """Restore the previous request_id context."""
    _request_id_var.reset(token)
