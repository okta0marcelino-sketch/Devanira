"""Operator commands: python -m app.cli <command>."""

import argparse
import getpass
import json
import sys
from uuid import uuid4

from sqlalchemy import select

from .db import now, system_tx
from .governance import audit
from .models import User
from .security import hash_password


def seed(_):
    from .seed import reference

    with system_tx() as db:
        reference(db)
    print("Reference data is in place.")


def create_admin(a):
    # A phone keyboard over a remote console is easy to get wrong, so a password
    # can also be made here.
    from secrets import token_urlsafe

    password = token_urlsafe(12) if a.generate else getpass.getpass("Password (10+ characters): ")
    if len(password) < 10:
        sys.exit("Use at least 10 characters.")
    with system_tx() as db:
        u = db.scalar(select(User).where(User.email == a.email.lower()))
        if u:
            u.password_hash = hash_password(password)
        else:
            u = User(id=uuid4(), email=a.email.lower(), name=a.name, password_hash=hash_password(password))
            db.add(u)
        u.verified_at, u.is_admin, u.disabled = u.verified_at or now(), True, False
        audit(db, "cli", "admin_created", u.id)
    print("Administrator ready.")
    if a.generate:
        print("Password:", password)


def check(_):
    """What is configured and what still blocks live use. No values are shown."""
    from .ai import ready as ai_ready
    from .billing import ready
    from .config import settings
    from .discovery import available

    s = settings()
    print(json.dumps({"env": s.env, "origin": s.origin, "outbound_live": s.outbound_live, "signup_open": s.signup_open,
                      "account_mail": s.mail_ready, "ai": ai_ready(), "billing": ready(), "sources": available(),
                      "push": bool(s.fcm_service_account)}, indent=2))


def main():
    p = argparse.ArgumentParser(prog="prospectra")
    sub = p.add_subparsers(required=True)
    sub.add_parser("seed").set_defaults(run=seed)
    sub.add_parser("check").set_defaults(run=check)
    c = sub.add_parser("create-admin")
    c.add_argument("email")
    c.add_argument("--name", default="Administrator")
    c.add_argument("--generate", action="store_true")
    c.set_defaults(run=create_admin)
    a = p.parse_args()
    a.run(a)


if __name__ == "__main__":
    main()
