"""SSRF URL validation and socket-layer IP-pinning HTTP transport for BYOK AI endpoints."""

import ipaddress
import socket
import ssl
from collections.abc import Iterable, Sequence
from urllib.parse import urlparse

import anyio
import httpcore
import httpx
from fastapi import HTTPException, status

_CGNAT_NET = ipaddress.ip_network("100.64.0.0/10")
_BLOCKED_HOST_SUFFIXES = (".localhost", ".local", ".internal")
_BLOCKED_HOSTNAMES = frozenset(
    {
        "localhost",
        "localhost.localdomain",
        "metadata.google.internal",
        "metadata",
        "host.docker.internal",
        "gateway.docker.internal",
    }
)


class SSRFBlockedError(Exception):
    """Raised when an outbound connection resolves to a disallowed IP address."""


def is_blocked_ip(ip_str: str) -> bool:
    """Return True if ip_str belongs to loopback, private, link-local, metadata, or reserved space."""
    ip = ipaddress.ip_address(ip_str)
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped

    if (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    ):
        return True
    if isinstance(ip, ipaddress.IPv4Address) and ip in _CGNAT_NET:
        return True
    return False


def _is_host_allowed_private(
    host: str, *, allow_private: bool, allowed_hosts: Sequence[str]
) -> bool:
    if allow_private:
        return True
    normalized = host.strip().lower().rstrip(".")
    allowed_set = {item.strip().lower().rstrip(".") for item in allowed_hosts if item.strip()}
    return normalized in allowed_set


def validate_ai_base_url(
    base_url: str | None,
    *,
    allow_private: bool = False,
    allowed_hosts: Sequence[str] = (),
) -> str:
    """Validate a custom AI base_url against scheme, credential, hostname, and IP rules."""
    cleaned = (base_url or "").strip()
    if not cleaned:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Custom OpenAI-compatible provider requires a valid base_url.",
        )

    parsed = urlparse(cleaned)
    scheme = parsed.scheme.lower()
    if scheme not in ("http", "https"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="AI base_url must use https:// (or http:// only when private hosts are allowed).",
        )

    if parsed.username or parsed.password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="AI base_url must not embed username/password credentials.",
        )

    hostname = (parsed.hostname or "").strip().lower().rstrip(".")
    if not hostname:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="AI base_url must include a valid hostname.",
        )

    try:
        _ = parsed.port
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="AI base_url contains an invalid port.",
        ) from exc

    private_permitted = _is_host_allowed_private(
        hostname, allow_private=allow_private, allowed_hosts=allowed_hosts
    )

    if not private_permitted:
        if scheme != "https":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="AI base_url must use https:// unless private/local AI hosts are explicitly enabled.",
            )
        if hostname in _BLOCKED_HOSTNAMES or any(
            hostname.endswith(suffix) for suffix in _BLOCKED_HOST_SUFFIXES
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="AI base_url hostname is not permitted.",
            )
        try:
            if is_blocked_ip(hostname):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="AI base_url IP address is not permitted.",
                )
        except ValueError:
            # Domain name (not an IP literal); DNS resolution is enforced at socket connect time.
            pass

    return cleaned


class SSRFGuardedNetworkBackend(httpcore.AnyIOBackend):
    """AnyIO network backend that resolves DNS once, blocks private IPs, and pins TCP connect.

    Because httpcore invokes start_tls(..., server_hostname=origin.host) using the original
    hostname independently of connect_tcp(), TLS SNI and X.509 certificate hostname checks
    continue to validate against the original domain name.
    """

    def __init__(
        self,
        *,
        allow_private: bool = False,
        allowed_hosts: Sequence[str] = (),
    ) -> None:
        super().__init__()
        self.allow_private = allow_private
        self.allowed_hosts = tuple(
            item.strip().lower().rstrip(".") for item in allowed_hosts if item.strip()
        )

    async def connect_tcp(
        self,
        host: str,
        port: int,
        timeout: float | None = None,
        local_address: str | None = None,
        socket_options: Iterable[httpcore._backends.base.SOCKET_OPTION] | None = None,
    ) -> httpcore.AsyncNetworkStream:
        """Resolve host once, reject any disallowed IP, and connect directly to the validated IP."""
        cleaned_host = host.strip().lower().rstrip(".")
        if _is_host_allowed_private(
            cleaned_host,
            allow_private=self.allow_private,
            allowed_hosts=self.allowed_hosts,
        ):
            return await super().connect_tcp(
                host=host,
                port=port,
                timeout=timeout,
                local_address=local_address,
                socket_options=socket_options,
            )

        if cleaned_host in _BLOCKED_HOSTNAMES or any(
            cleaned_host.endswith(suffix) for suffix in _BLOCKED_HOST_SUFFIXES
        ):
            raise SSRFBlockedError(f"Disallowed hostname: {host}")

        # Direct IP literal check
        try:
            ipaddress.ip_address(cleaned_host)
            if is_blocked_ip(cleaned_host):
                raise SSRFBlockedError(f"Disallowed IP address: {cleaned_host}")
            resolved_ips = [cleaned_host]
        except ValueError:
            try:
                addrinfos = await anyio.getaddrinfo(
                    host, port, type=socket.SOCK_STREAM
                )
            except OSError as exc:
                raise SSRFBlockedError(f"DNS resolution failed for {host}") from exc

            resolved_ips = []
            seen: set[str] = set()
            for _family, _socktype, _proto, _canonname, sockaddr in addrinfos:
                ip_str = str(sockaddr[0])
                if ip_str not in seen:
                    seen.add(ip_str)
                    resolved_ips.append(ip_str)

            if not resolved_ips:
                raise SSRFBlockedError(f"No IP addresses resolved for {host}")

            for ip_str in resolved_ips:
                if is_blocked_ip(ip_str):
                    raise SSRFBlockedError(
                        f"Host {host} resolved to disallowed IP address {ip_str}"
                    )

        return await super().connect_tcp(
            host=resolved_ips[0],
            port=port,
            timeout=timeout,
            local_address=local_address,
            socket_options=socket_options,
        )


class SSRFGuardedAsyncTransport(httpx.AsyncHTTPTransport):
    """httpx AsyncHTTPTransport backed by SSRFGuardedNetworkBackend."""

    def __init__(
        self,
        *,
        allow_private: bool = False,
        allowed_hosts: Sequence[str] = (),
        verify: ssl.SSLContext | str | bool = True,
    ) -> None:
        super().__init__(verify=verify, retries=0, trust_env=False)
        ssl_context = (
            verify
            if isinstance(verify, ssl.SSLContext)
            else ssl.create_default_context()
            if verify is True
            else None
        )
        self._pool = httpcore.AsyncConnectionPool(
            ssl_context=ssl_context,
            max_connections=10,
            max_keepalive_connections=0,
            http1=True,
            http2=False,
            retries=0,
            network_backend=SSRFGuardedNetworkBackend(
                allow_private=allow_private,
                allowed_hosts=allowed_hosts,
            ),
        )


def create_ssrf_guarded_httpx_client(
    *,
    allow_private: bool = False,
    allowed_hosts: Sequence[str] = (),
    timeout_s: float = 60.0,
) -> httpx.AsyncClient:
    """Construct a per-request httpx.AsyncClient with SSRF IP pinning and redirects disabled."""
    transport = SSRFGuardedAsyncTransport(
        allow_private=allow_private,
        allowed_hosts=allowed_hosts,
    )
    return httpx.AsyncClient(
        transport=transport,
        follow_redirects=False,
        trust_env=False,
        timeout=httpx.Timeout(timeout_s),
    )
