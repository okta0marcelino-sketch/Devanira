"""Passwords, tokens and encryption of stored credentials."""

import base64
import hashlib
import hmac
import secrets
from uuid import UUID

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.hashes import SHA256
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from .config import settings

_hasher = PasswordHasher()
# Compared against when an address is unknown, so timing does not reveal it.
_NOBODY = _hasher.hash(secrets.token_urlsafe(16))


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def check_password(stored: str | None, password: str) -> bool:
    try:
        return _hasher.verify(stored or _NOBODY, password) and stored is not None
    except (VerificationError, InvalidHashError):
        return False


def new_token() -> str:
    return secrets.token_urlsafe(32)


def _key(purpose: str, source: str | None = None) -> bytes:
    raw = (source or settings().secret).encode()
    return HKDF(SHA256(), 32, b"prospectra", purpose.encode()).derive(raw)


def digest(token: str) -> str:
    return hmac.new(_key("token"), token.encode(), hashlib.sha256).hexdigest()


def address_hash(address: str) -> str:
    """Suppression and permission lists hold this instead of the address."""
    key = _key("address", settings().data_key or settings().secret)
    return hmac.new(key, address.strip().lower().encode(), hashlib.sha256).hexdigest()


def seal(value: str, context: str) -> str:
    nonce = secrets.token_bytes(12)
    key = _key("seal", settings().data_key or settings().secret)
    return base64.b64encode(nonce + AESGCM(key).encrypt(nonce, value.encode(), context.encode())).decode()


def unseal(value: str, context: str) -> str:
    raw = base64.b64decode(value)
    key = _key("seal", settings().data_key or settings().secret)
    try:
        return AESGCM(key).decrypt(raw[:12], raw[12:], context.encode()).decode()
    except InvalidTag as e:
        raise ValueError("The stored credential cannot be read with this data key") from e


def unsubscribe_token(message: UUID, tenant: UUID) -> str:
    body = base64.urlsafe_b64encode(message.bytes + tenant.bytes).decode().rstrip("=")
    mac = hmac.new(_key("unsubscribe"), body.encode(), hashlib.sha256).digest()[:16]
    return body + "." + base64.urlsafe_b64encode(mac).decode().rstrip("=")


def read_unsubscribe(token: str) -> tuple[UUID, UUID] | None:
    try:
        body, mac = token.split(".")
        want = hmac.new(_key("unsubscribe"), body.encode(), hashlib.sha256).digest()[:16]
        if not hmac.compare_digest(base64.urlsafe_b64decode(mac + "=="), want):
            return None
        raw = base64.urlsafe_b64decode(body + "=" * (-len(body) % 4))
        return UUID(bytes=raw[:16]), UUID(bytes=raw[16:])
    except ValueError:
        return None


def signed(secret: str, body: bytes, signature: str) -> bool:
    if not secret:
        return False
    want = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(want, signature)
