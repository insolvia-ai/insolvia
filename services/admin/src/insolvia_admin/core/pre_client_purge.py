"""Which case partitions are pre-client data — ADR 0022's one release-time
deletion, decided here, purely, so the rule is readable and tested apart from
the table it runs against.

## The rule, and what it can never do

ADR 0022 wrote no migration: the product is not live, so the cases opened
before `POST /v1/cases` required clients are deleted rather than upgraded.
"Pre-client" is decided per case partition from its own items:

    A case is pre-client  ⇔  its partition holds a case root (SK META)
                             AND no debtor item (SK DEBTOR#…) in it carries a
                             `clientId`.

A case opened for a client has a Debtor 1 naming that client from the
moment it exists (one transaction — `CaseStore.create`), so it can never
satisfy the rule. The rule looks at nothing else: not the fixture version,
not who opened it, not its age. A partition with no META (a half-written
row nobody can reach) is never touched either — "and nothing else" is the
ADR's phrase, and a partition this rule cannot identify as a case is
something else.

The DELETE is fenced a second time, at the item, by the adapter: every
debtor is deleted only while it names no client, so a client
linked between the plan and the write stops that partition rather than
being deleted with it. The case root goes last, so a stopped partition is
still a case the next run re-decides.

## What goes with a partition

Every row keyed by the case — the root, assignments, debtors, sealed tax
ids, collection items, documents' rows, jobs, filings and the per-case
portal facts. Portal access itself is keyed to a client record (#501), and
a pre-client case has none.

NOT deleted: the case's rows in the access log (append-only by design; the
API cannot even read them), and its documents' bytes in the case-documents
bucket. Both outlive the rows by intent or by grant; see the entrypoint.

Pure: no database.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from typing import Final, Protocol

CASE_PREFIX: Final = "CASE#"
META: Final = "META"
DEBTOR_PREFIX: Final = "DEBTOR#"


@dataclass(frozen=True)
class PurgePlan:
    """What one run will delete, and what it decided to keep."""

    doomed: tuple[str, ...]
    kept_with_client: int

    @property
    def empty(self) -> bool:
        return not self.doomed


def case_id_of(pk: str) -> str | None:
    return pk[len(CASE_PREFIX) :] if pk.startswith(CASE_PREFIX) else None


def plan(summaries: Iterable[Mapping[str, object]]) -> PurgePlan:
    """The pre-client cases among `summaries` — one row per item, carrying at
    least `PK`, `SK` and, on a debtor that names a client, `clientId`.

    Order is the scan's; the result is sorted so a report reads the same
    twice."""
    roots: set[str] = set()
    with_client: set[str] = set()
    for row in summaries:
        case_id = case_id_of(str(row.get("PK", "")))
        if case_id is None:
            continue
        sort_key = str(row.get("SK", ""))
        if sort_key == META:
            roots.add(case_id)
        elif sort_key.startswith(DEBTOR_PREFIX) and row.get("clientId"):
            with_client.add(case_id)
    return PurgePlan(
        doomed=tuple(sorted(roots - with_client)),
        kept_with_client=len(roots & with_client),
    )


def still_pre_client(items: Iterable[Mapping[str, object]]) -> bool:
    """Re-decided on the partition's CURRENT items, read consistently just
    before deleting it: a client linked since the scan saves the case."""
    rows = list(items)
    has_root = any(row.get("SK") == META for row in rows)
    has_client = any(
        str(row.get("SK", "")).startswith(DEBTOR_PREFIX) and row.get("clientId")
        for row in rows
    )
    return has_root and not has_client


def deletion_order(items: Iterable[Mapping[str, object]]) -> list[Mapping[str, object]]:
    """Every item but the root first, the root last — a partition stopped
    part-way is still a case the next run finds and re-decides."""
    rows = list(items)
    return [row for row in rows if row.get("SK") != META] + [
        row for row in rows if row.get("SK") == META
    ]


# ── The run, over a port ────────────────────────────────────────────


class CaseTableRows(Protocol):
    """The case table as the purge sees
    them. Implemented in adapters/postgres and adapters/memory (tests)."""

    def summaries(self) -> Iterable[Mapping[str, object]]:
        """Every case-table item's `PK`, `SK` and, where set, `clientId`."""
        ...

    def partition(self, case_id: str) -> list[Mapping[str, object]]:
        """Every item in one case partition, as it is now."""
        ...

    def delete(self, item: Mapping[str, object]) -> bool:
        """Delete one case-table item by its keys. A DEBTOR# item is deleted
        only while it names no client; False when that condition refused."""
        ...


@dataclass(frozen=True)
class PurgeReport:
    planned: tuple[str, ...]
    deleted: tuple[str, ...]
    stopped: tuple[str, ...]
    items_deleted: int
    kept_with_client: int


def purge(rows: CaseTableRows, *, apply: bool) -> PurgeReport:
    """Plan, then — with `apply` — delete each planned partition after
    re-reading it. Without `apply` nothing is written: the report is the
    plan. Idempotent by construction: a deleted partition has no root, so a
    second run plans nothing."""
    decided = plan(rows.summaries())
    if not apply:
        return PurgeReport(
            planned=decided.doomed,
            deleted=(),
            stopped=(),
            items_deleted=0,
            kept_with_client=decided.kept_with_client,
        )
    deleted: list[str] = []
    stopped: list[str] = []
    items_deleted = 0
    for case_id in decided.doomed:
        items = rows.partition(case_id)
        if not still_pre_client(items):
            stopped.append(case_id)
            continue
        complete = True
        for item in deletion_order(items):
            if not rows.delete(item):
                # A debtor gained a client since the re-read: stop here, root
                # still in place, and leave the rest to the next run's plan.
                complete = False
                break
            items_deleted += 1
        if not complete:
            stopped.append(case_id)
            continue
        deleted.append(case_id)
    return PurgeReport(
        planned=decided.doomed,
        deleted=tuple(deleted),
        stopped=tuple(stopped),
        items_deleted=items_deleted,
        kept_with_client=decided.kept_with_client,
    )
