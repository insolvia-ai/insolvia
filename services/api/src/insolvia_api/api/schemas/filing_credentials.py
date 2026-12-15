"""The attorney's own CM/ECF credential and the written authorization (ADR
0024, guardrails 2 and 3) under `/v1/me`.

SNAKE_CASE ON THE WIRE, as core's `credential_json`/`authorization_json`
send it and its parsers read it.

NO RESPONSE MODEL HERE HAS A SECRET IN IT. `FilingCredential` is
`credential_json`'s pinned key set — no password, no seed, no envelope. The
password and the seed appear only in the ENROLMENT request, declared
`writeOnly` and kept out of the model's repr, so a traceback or a log of
the model cannot print them.
"""

from __future__ import annotations

from pydantic import Field
from pydantic.config import JsonDict

from insolvia_api.api.schemas.base import SnakeWireModel

_SECRET: JsonDict = {"writeOnly": True, "format": "password"}


class FilingCredential(SnakeWireModel):
    """The status view of one stored login — and the only shape a client
    ever receives."""

    id: str
    login: str
    courts: list[str]
    status: str
    created_at: str
    updated_at: str


class FilingCredentials(SnakeWireModel):
    credentials: list[FilingCredential]


class FilingCredentialEnrolment(SnakeWireModel):
    """`{login, password, totp_seed, courts?}`. Core's parser is the rule
    (and never echoes a value in its messages)."""

    login: str | None = None
    password: str | None = Field(default=None, repr=False, json_schema_extra=_SECRET)
    totp_seed: str | None = Field(default=None, repr=False, json_schema_extra=_SECRET)
    courts: list[str] | None = None


class AuthorizationText(SnakeWireModel):
    """The text an attorney signs, and the pair they post back."""

    version: str
    digest: str
    text: str


class AuthorizationSignature(SnakeWireModel):
    id: str
    text_version: str
    text_digest: str
    signed_at: str


class FilingAuthorization(SnakeWireModel):
    """The text as it ships, and the caller's signature (`null` when none),
    `current` saying whether it is over that text."""

    text: AuthorizationText
    current_version: str
    current: bool
    signature: AuthorizationSignature | None


class AuthorizationSigning(SnakeWireModel):
    """`{text_version, text_digest}` — the pair the client rendered."""

    text_version: str | None = None
    text_digest: str | None = None


class AuthorizationWithdrawal(SnakeWireModel):
    """How many stored logins withdrawing destroyed."""

    credentials_revoked: int
