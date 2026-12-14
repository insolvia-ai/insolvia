from __future__ import annotations

from dataclasses import replace

from insolvia_core.errors import ConflictError
from insolvia_core.portal_access import (
    REVOKED,
    PortalAccess,
    PortalCaseFacts,
)


class MemoryPortalAccessStore:
    """Ephemeral PortalAccessStore for tests and the plain development server.

    Holds the two conditions the Postgres constraints do — a client's row is
    only rewritten by an invitation when it is revoked, and one live access per
    login per firm — and checks them before writing anything.
    """

    def __init__(self) -> None:
        self.access: dict[tuple[str, str], PortalAccess] = {}
        self.facts: dict[tuple[str, str], PortalCaseFacts] = {}

    def invite(
        self, access: PortalAccess, *, end_shares_on: tuple[str, ...] = ()
    ) -> tuple[tuple[str, str], ...]:
        previous = self.access.get((access.firm_id, access.client_id))
        if previous is not None and previous.status != REVOKED:
            raise ConflictError("this client already has portal access")
        for row in self.access.values():
            if (
                row.firm_id == access.firm_id
                and row.subject == access.subject
                and row.client_id != access.client_id
                and row.live
            ):
                raise ConflictError("that login already has portal access")
        self.access[(access.firm_id, access.client_id)] = access
        ended = []
        for key, facts in sorted(self.facts.items()):
            case_id, client_id = key
            if (
                case_id in end_shares_on
                and client_id != access.client_id
                and facts.shared_login
            ):
                self.facts[key] = replace(facts, shared_login=False)
                ended.append(key)
        return tuple(ended)

    def update(self, access: PortalAccess) -> PortalAccess | None:
        key = (access.firm_id, access.client_id)
        if key not in self.access:
            return None
        self.access[key] = access
        return access

    def get(self, firm_id: str, client_id: str) -> PortalAccess | None:
        return self.access.get((firm_id, client_id))

    def find(self, subject: str) -> tuple[PortalAccess, ...]:
        return tuple(
            row for row in self.access.values() if row.subject == subject and row.live
        )

    def find_by_email(self, firm_id: str, email: str) -> tuple[PortalAccess, ...]:
        return tuple(
            row
            for row in self.access.values()
            if row.firm_id == firm_id and row.email == email.lower()
        )

    def case_facts(self, case_id: str) -> tuple[PortalCaseFacts, ...]:
        return tuple(
            facts for (case, _), facts in sorted(self.facts.items()) if case == case_id
        )

    def set_hidden(self, case_id: str, client_id: str, *, hidden: bool) -> None:
        current = self.facts.get(
            (case_id, client_id), PortalCaseFacts(case_id, client_id)
        )
        self.facts[(case_id, client_id)] = replace(current, hidden=hidden)

    def set_shared_login(self, case_id: str, client_id: str | None) -> None:
        for key, facts in list(self.facts.items()):
            if key[0] == case_id and facts.shared_login:
                self.facts[key] = replace(facts, shared_login=False)
        if client_id is not None:
            current = self.facts.get(
                (case_id, client_id), PortalCaseFacts(case_id, client_id)
            )
            self.facts[(case_id, client_id)] = replace(current, shared_login=True)

    def move(self, firm_id: str, from_client_id: str, to_client_id: str) -> None:
        moving = self.access.get((firm_id, from_client_id))
        staying = self.access.get((firm_id, to_client_id))
        if (
            moving is not None
            and moving.live
            and staying is not None
            and staying.live
            and moving.subject != staying.subject
        ):
            raise ConflictError("both clients have portal access with different logins")
        if moving is not None:
            del self.access[(firm_id, from_client_id)]
            if staying is None or not staying.live:
                self.access[(firm_id, to_client_id)] = replace(
                    moving, client_id=to_client_id
                )
        for (case_id, client_id), facts in list(self.facts.items()):
            if client_id == from_client_id:
                del self.facts[(case_id, client_id)]
                self.facts[(case_id, to_client_id)] = replace(
                    facts, client_id=to_client_id
                )
