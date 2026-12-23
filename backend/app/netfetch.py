"""Reading public web pages without becoming a way into private networks.

The address is resolved once, checked, and the connection goes to exactly that
address, so a second DNS answer cannot redirect it (DNS rebinding). Every
redirect is checked again. robots.txt is respected.
"""

import ipaddress
import socket
import ssl
import time
from collections.abc import Callable
from dataclasses import dataclass
from urllib.parse import urljoin, urlsplit
from urllib.robotparser import RobotFileParser

import httpcore

AGENT = "ProspectraBot/1.0 (+public business pages only)"
MAX_BYTES = 2_000_000


class Refused(Exception):
    """The page may not be read. Says why; nothing was sent to the target."""


class Unreachable(Exception):
    pass


@dataclass
class Page:
    url: str
    status: int
    body: bytes
    content_type: str
    seconds: float
    truncated: bool = False

    @property
    def text(self) -> str:
        return self.body.decode("utf-8", "replace")


def resolve(host: str, port: int) -> list[str]:
    try:
        return [i[4][0] for i in socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)]
    except (socket.gaierror, UnicodeError) as e:
        raise Unreachable("The domain does not resolve") from e


def public_address(address: str) -> bool:
    ip = ipaddress.ip_address(address.split("%")[0])
    # Addresses that carry an IPv4 address inside are judged by that address.
    for inner in ("ipv4_mapped", "sixtofour"):
        if getattr(ip, inner, None):
            return public_address(str(getattr(ip, inner)))
    if ip.version == 6 and ip in ipaddress.ip_network("64:ff9b::/96"):
        return public_address(str(ipaddress.ip_address(int(ip) & 0xFFFFFFFF)))
    return ip.is_global and not ip.is_multicast and not ip.is_reserved


class _Pinned(httpcore.NetworkBackend):
    def __init__(self, resolver, allowed):
        self._real = httpcore.SyncBackend()
        self._resolver, self._allowed = resolver, allowed

    def connect_tcp(self, host, port, timeout=None, local_address=None, socket_options=None):
        found = self._resolver(host, port)
        # One private answer among public ones is an attack, not a mistake.
        if not found or not all(self._allowed(a) for a in found):
            raise Refused("The address is not on the public internet")
        return self._real.connect_tcp(found[0], port, timeout, local_address, socket_options)

    def connect_unix_socket(self, *a, **k):
        raise Refused("Not a web address")

    def sleep(self, seconds):
        time.sleep(seconds)


class Fetcher:
    def __init__(
        self,
        resolver: Callable[[str, int], list[str]] = resolve,
        allowed: Callable[[str], bool] = public_address,
        ports: tuple[int, ...] = (80, 443),
        robots: bool = True,
    ):
        self._backend = _Pinned(resolver, allowed)
        self._ports, self._use_robots = ports, robots
        self._robots: dict[str, RobotFileParser] = {}

    def _check(self, url: str) -> tuple[str, str]:
        try:
            u = urlsplit(url)
            port = u.port or (443 if u.scheme == "https" else 80)
        except ValueError as e:
            raise Refused("Not a valid web address") from e
        if u.scheme not in ("http", "https") or not u.hostname or u.username or u.password:
            raise Refused("Only plain http and https addresses are read")
        if port not in self._ports:
            raise Refused("Only standard web ports are read")
        return f"{u.scheme}://{u.netloc}", (u.path or "/") + (f"?{u.query}" if u.query else "")

    def _get(self, url: str, limit: int) -> Page:
        self._check(url)
        started = time.monotonic()
        timeout = {"connect": 6.0, "read": 10.0, "write": 6.0, "pool": 6.0}
        try:
            with (
                httpcore.ConnectionPool(
                    ssl_context=ssl.create_default_context(), network_backend=self._backend
                ) as pool,
                pool.stream(
                    "GET", url,
                    headers={"User-Agent": AGENT, "Accept": "text/html,*/*;q=0.5", "Accept-Encoding": "identity"},
                    extensions={"timeout": timeout},
                ) as r,
            ):
                headers = {k.decode().lower(): v.decode("latin-1") for k, v in r.headers}
                body, cut = b"", False
                for chunk in r.iter_stream():
                    body += chunk
                    if len(body) > limit or time.monotonic() - started > 20:
                        body, cut = body[:limit], True
                        break
                page = Page(url, r.status, body, headers.get("content-type", ""), time.monotonic() - started, cut)
                page.location = headers.get("location")  # type: ignore[attr-defined]
                return page
        except (httpcore.NetworkError, httpcore.TimeoutException, httpcore.ProtocolError, ssl.SSLError, OSError) as e:
            raise Unreachable(type(e).__name__) from e

    def _follow(self, url: str, limit: int, check_robots: bool) -> Page:
        for _ in range(5):
            if check_robots and not self.permitted(url):
                raise Refused("The site asks robots not to read this page")
            page = self._get(url, limit)
            target = page.location  # type: ignore[attr-defined]
            if page.status in (301, 302, 303, 307, 308) and target:
                url = urljoin(url, target)
                continue
            return page
        raise Refused("Too many redirects")

    def permitted(self, url: str) -> bool:
        if not self._use_robots:
            return True
        origin, _ = self._check(url)
        if origin not in self._robots:
            rules = RobotFileParser()
            try:
                page = self._follow(origin + "/robots.txt", 200_000, False)
                if page.status in (401, 403) or page.status >= 500:
                    rules.disallow_all = True
                elif page.status >= 400:
                    rules.allow_all = True
                else:
                    rules.parse(page.text.splitlines())
            except Unreachable:
                rules.allow_all = True
            self._robots[origin] = rules
        return self._robots[origin].can_fetch("ProspectraBot", url)

    def get(self, url: str, limit: int = MAX_BYTES) -> Page:
        return self._follow(url, limit, True)
