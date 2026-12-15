"""The committed spec, `services/admin/openapi.json`: `app.openapi()` (ADR 0031).

    .venv/bin/python -m insolvia_admin.openapi_doc [--check]

Deterministic (sorted keys, a trailing newline), so the committed file is the
review of every change to this service's wire: a renamed field is a diff
here, and the admin portal's types are generated from it. `--check` fails
when it is stale (scripts/dev-test.sh and admin-pr.yml run it). The app is
built with placeholder settings and memory adapters: the spec depends on the
routes and their models, never on the environment.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from insolvia_core.adapters.memory.firm_store import MemoryFirmStore
from insolvia_core.adapters.memory.user_directory import MemoryUserDirectory

from insolvia_admin.adapters.memory.audit_log import MemoryAuditLog
from insolvia_admin.api.app_factory import create_app
from insolvia_admin.api.dependencies import AdminDependencies
from insolvia_admin.core.config import AppConfig

OUT = Path(__file__).resolve().parents[2] / "openapi.json"


def generate() -> str:
    app = create_app(
        AdminDependencies(
            config=AppConfig(environment="local"),
            jwks_provider=None,
            firm_store=MemoryFirmStore(),
            user_directory=MemoryUserDirectory(),
            audit_log=MemoryAuditLog(),
        )
    )
    return json.dumps(app.openapi(), indent=2, sort_keys=True) + "\n"


def main() -> int:
    text = generate()
    if "--check" in sys.argv[1:]:
        if not OUT.exists() or OUT.read_text() != text:
            print(
                f"{OUT} is stale: run `.venv/bin/python -m insolvia_admin.openapi_doc`"
                " in services/admin",
                file=sys.stderr,
            )
            return 1
        return 0
    OUT.write_text(text)
    print(OUT)
    return 0


if __name__ == "__main__":
    sys.exit(main())
