from __future__ import annotations

import uuid
from collections.abc import Mapping

from insolvia_core.errors import ConflictError, NotFoundError


class MemoryUserDirectory:
    """Ephemeral UserDirectory for tests and the plain development server.

    Mints a uuid4 where Cognito would mint a subject, and — the part that
    matters — refuses a duplicate address exactly as Cognito's
    `UsernameExistsException` does. A fake that happily created the same
    address twice would let a suite pass on code that attaches a firm-user row
    to somebody else's account.

    It sends no invitation, which is the honest local shape: there is no mail
    here. `subjects` is public so a test can read back what a route created.

    `existing` is the accounts the pool already holds (address to subject).
    The development server passes the shared dev pool's seeded people, so a
    re-invitation finds them as Cognito would — a conflict, then the login
    they already have — instead of minting a subject nobody can sign in as.
    """

    def __init__(self, existing: Mapping[str, str] | None = None) -> None:
        self.subjects: dict[str, str] = dict(existing or {})
        self.confirmed: set[str] = set()
        self.resent: list[str] = []

    def create_user(self, email: str) -> str:
        # Case-INSENSITIVE, because the real pool is: `infra/modules/auth` sets
        # `username_configuration { case_sensitive = false }` (issue #179), so
        # Cognito refuses `A@X.TEST` when `a@x.test` already exists. In
        # practice every address arrives lower-cased from
        # insolvia_core.firms._parse_email — the AWS adapter's docstring owns
        # that story — but an exact-match fake would still be weaker than
        # production for any caller that skips the parser.
        if any(existing.lower() == email.lower() for existing in self.subjects):
            raise ConflictError("that email address already has an Insolvia account")
        subject = str(uuid.uuid4())
        self.subjects[email] = subject
        return subject

    def resend_invite(self, email: str) -> None:
        """Mirrors the AWS adapter's two refusals. `confirmed` is public so a
        test can put an account past first sign-in; `resent` is public so a
        test can read back what a route re-sent."""
        if email not in self.subjects:
            raise NotFoundError("no account exists for that address")
        if email in self.confirmed:
            raise ConflictError(
                "that user has already completed first sign-in; "
                "the forgot-password flow is the way back in"
            )
        self.resent.append(email)
