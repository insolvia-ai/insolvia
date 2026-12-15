"""The committed spec, `services/api/openapi.json`: `app.openapi()` (ADR 0031).

    .venv/bin/python -m insolvia_api.openapi_doc [--check]

Deterministic (sorted keys, a trailing newline), so the committed file is the
review of every change to the API: a renamed field is a diff here. `--check`
fails when it is stale (scripts/dev-test.sh and api-pr.yml run it). The app is
built with placeholder settings and memory adapters: the spec depends on the
routes and their models, never on the environment.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from insolvia_api.adapters.memory.mailer_client import InMemoryMailerClient
from insolvia_api.adapters.memory.waitlist_store import MemoryWaitlistStore
from insolvia_api.api.app_factory import create_app
from insolvia_api.api.dependencies import ApiDependencies
from insolvia_api.core.config import load_config

OUT = Path(__file__).resolve().parents[2] / "openapi.json"


def generate() -> str:
    app = create_app(
        ApiDependencies(
            config=load_config({"INSOLVIA_ENV": "local"}),
            waitlist_store=MemoryWaitlistStore(),
            mailer=InMemoryMailerClient(),
        )
    )
    return json.dumps(app.openapi(), indent=2, sort_keys=True) + "\n"


def main() -> int:
    text = generate()
    if "--check" in sys.argv[1:]:
        if not OUT.exists() or OUT.read_text() != text:
            print(
                f"{OUT} is stale: run `.venv/bin/python -m insolvia_api.openapi_doc`"
                " in services/api",
                file=sys.stderr,
            )
            return 1
        return 0
    OUT.write_text(text)
    print(OUT)
    return 0


if __name__ == "__main__":
    sys.exit(main())
