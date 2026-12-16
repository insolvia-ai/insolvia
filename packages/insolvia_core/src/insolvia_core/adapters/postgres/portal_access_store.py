"""PortalAccessStore over Postgres (#501, migration 0004).

`portal_access` is one row per client per firm, indexed by subject;
`portal_case_access` holds the two per-case facts. An invitation that ends
shared logins does both in one transaction.
"""

from __future__ import annotations

from dataclasses import replace
from typing import Any

import psycopg
from psycopg.abc import Params

from insolvia_core.adapters.postgres.connection import connect
from insolvia_core.adapters.postgres.queries import document, require_rows
from insolvia_core.errors import ConflictError
from insolvia_core.portal_access import (
    REVOKED,
    PortalAccess,
    PortalCaseFacts,
    access_from_item,
    access_item,
)

_UPSERT = (
    "INSERT INTO portal_access (firm_id, client_id, subject, status, item)"
    " VALUES (%s, %s, %s, %s, %s)"
    " ON CONFLICT (firm_id, client_id) DO UPDATE"
    " SET subject = EXCLUDED.subject, status = EXCLUDED.status, item = EXCLUDED.item"
)


def _row(access: PortalAccess) -> tuple[Any, ...]:
    return (
        access.firm_id,
        access.client_id,
        access.subject,
        access.status,
        document(access_item(access)),
    )


class PostgresPortalAccessStore:
    """PortalAccessStore backed by Postgres (one connection per call, as
    `PostgresFirmStore`)."""

    def __init__(self, database_url: str) -> None:
        self.database_url = database_url

    # ── the access row ──────────────────────────────────────────────

    def invite(
        self, access: PortalAccess, *, end_shares_on: tuple[str, ...] = ()
    ) -> tuple[tuple[str, str], ...]:
        try:
            with connect(self.database_url) as conn, conn.transaction():
                # A revoked row may be re-invited; a live one may not.
                require_rows(
                    conn.execute(
                        _UPSERT + " WHERE portal_access.status = %s",
                        (*_row(access), REVOKED),
                    ),
                    ConflictError("this client already has portal access"),
                )
                ended = conn.execute(
                    "UPDATE portal_case_access SET shared_login = false"
                    " WHERE case_id = ANY(%s) AND client_id <> %s AND shared_login"
                    " RETURNING case_id, client_id",
                    (list(end_shares_on), access.client_id),
                ).fetchall()
        except psycopg.errors.UniqueViolation as error:
            # portal_access_one_live_login_per_firm
            raise ConflictError("that login already has portal access") from error
        return tuple(sorted((row["case_id"], row["client_id"]) for row in ended))

    def update(self, access: PortalAccess) -> PortalAccess | None:
        with connect(self.database_url) as conn:
            written = conn.execute(
                "UPDATE portal_access SET subject = %s, status = %s, item = %s"
                " WHERE firm_id = %s AND client_id = %s",
                (
                    access.subject,
                    access.status,
                    document(access_item(access)),
                    access.firm_id,
                    access.client_id,
                ),
            ).rowcount
        return access if written else None

    def _access(self, query: str, params: Params) -> tuple[PortalAccess, ...]:
        with connect(self.database_url) as conn:
            return tuple(
                access_from_item(row["item"]) for row in conn.execute(query, params)
            )

    def get(self, firm_id: str, client_id: str) -> PortalAccess | None:
        found = self._access(
            "SELECT item FROM portal_access WHERE firm_id = %s AND client_id = %s",
            (firm_id, client_id),
        )
        return found[0] if found else None

    def find(self, subject: str) -> tuple[PortalAccess, ...]:
        return self._access(
            "SELECT item FROM portal_access WHERE subject = %s AND status <> %s"
            " ORDER BY firm_id",
            (subject, REVOKED),
        )

    def find_by_email(self, firm_id: str, email: str) -> tuple[PortalAccess, ...]:
        return self._access(
            "SELECT item FROM portal_access WHERE firm_id = %s"
            " AND item ->> 'email' = %s ORDER BY client_id",
            (firm_id, email.lower()),
        )

    # ── the per-case facts ──────────────────────────────────────────

    def case_facts(self, case_id: str) -> tuple[PortalCaseFacts, ...]:
        with connect(self.database_url) as conn:
            return tuple(
                PortalCaseFacts(
                    case_id=row["case_id"],
                    client_id=row["client_id"],
                    hidden=row["hidden"],
                    shared_login=row["shared_login"],
                )
                for row in conn.execute(
                    "SELECT case_id, client_id, hidden, shared_login"
                    " FROM portal_case_access WHERE case_id = %s ORDER BY client_id",
                    (case_id,),
                )
            )

    def set_hidden(self, case_id: str, client_id: str, *, hidden: bool) -> None:
        with connect(self.database_url) as conn:
            conn.execute(
                "INSERT INTO portal_case_access (case_id, client_id, hidden)"
                " VALUES (%s, %s, %s) ON CONFLICT (case_id, client_id)"
                " DO UPDATE SET hidden = EXCLUDED.hidden",
                (case_id, client_id, hidden),
            )

    def set_shared_login(self, case_id: str, client_id: str | None) -> None:
        with connect(self.database_url) as conn, conn.transaction():
            conn.execute(
                "UPDATE portal_case_access SET shared_login = false"
                " WHERE case_id = %s AND shared_login",
                (case_id,),
            )
            if client_id is not None:
                conn.execute(
                    "INSERT INTO portal_case_access (case_id, client_id, shared_login)"
                    " VALUES (%s, %s, true) ON CONFLICT (case_id, client_id)"
                    " DO UPDATE SET shared_login = true",
                    (case_id, client_id),
                )

    # ── merge ───────────────────────────────────────────────────────

    def move(self, firm_id: str, from_client_id: str, to_client_id: str) -> None:
        with connect(self.database_url) as conn, conn.transaction():
            rows = {
                row["client_id"]: access_from_item(row["item"])
                for row in conn.execute(
                    "SELECT client_id, item FROM portal_access"
                    " WHERE firm_id = %s AND client_id = ANY(%s) FOR UPDATE",
                    (firm_id, [from_client_id, to_client_id]),
                )
            }
            moving = rows.get(from_client_id)
            staying = rows.get(to_client_id)
            if (
                moving is not None
                and moving.live
                and staying is not None
                and staying.live
                and moving.subject != staying.subject
            ):
                raise ConflictError(
                    "both clients have portal access with different logins"
                )
            if moving is not None:
                conn.execute(
                    "DELETE FROM portal_access WHERE firm_id = %s AND client_id = %s",
                    (firm_id, from_client_id),
                )
                if staying is None or not staying.live:
                    conn.execute(_UPSERT, _row(replace(moving, client_id=to_client_id)))
            conn.execute(
                "UPDATE portal_case_access SET client_id = %s WHERE client_id = %s",
                (to_client_id, from_client_id),
            )
