"""The Flask app, for the route groups not yet on FastAPI (ADR 0031).

`app_factory.create_app` mounts it under the FastAPI app through a2wsgi, so a
path no FastAPI route claims lands here. It is blueprints and error handlers
and nothing else: CORS, the request log and timing run once, on the ASGI side,
for both. A group's migration deletes its blueprint from this list; the last
one deletes this module.
"""

from __future__ import annotations

import logging

from flask import Flask, jsonify
from flask.typing import ResponseReturnValue
from insolvia_core.errors import ApiError
from werkzeug.exceptions import HTTPException

from insolvia_api.api.dependencies import ApiDependencies
from insolvia_api.api.errors import INTERNAL, body_json, error_response
from insolvia_api.api.routes.creditor_matrix import (
    blueprint as creditor_matrix_blueprint,
)
from insolvia_api.api.routes.document_requests import (
    blueprint as document_requests_blueprint,
)
from insolvia_api.api.routes.documents import blueprint as documents_blueprint
from insolvia_api.api.routes.extraction_review import (
    blueprint as extraction_review_blueprint,
)
from insolvia_api.api.routes.filing_approval import (
    blueprint as filing_approval_blueprint,
)
from insolvia_api.api.routes.filing_credentials import (
    blueprint as filing_credentials_blueprint,
)
from insolvia_api.api.routes.filing_set import blueprint as filing_set_blueprint
from insolvia_api.api.routes.forms_hub import blueprint as forms_hub_blueprint
from insolvia_api.api.routes.jobs import blueprint as jobs_blueprint
from insolvia_api.api.routes.liens import blueprint as liens_blueprint
from insolvia_api.api.routes.packets import blueprint as packets_blueprint
from insolvia_api.api.routes.portal_documents import (
    blueprint as portal_documents_blueprint,
)

logger = logging.getLogger(__name__)


def create_flask_app(dependencies: ApiDependencies) -> Flask:
    app = Flask(__name__)
    app.extensions["insolvia_api_dependencies"] = dependencies
    app.register_blueprint(liens_blueprint)
    # The attorney's own CM/ECF credential (ADR 0024, guardrail 3) —
    # under /v1/me because the owner is always the token's subject.
    app.register_blueprint(filing_credentials_blueprint)
    app.register_blueprint(documents_blueprint)
    # /v1/firm/document-checklist and /v1/cases/<id>/document-requests (ADR
    # 0023 PR 5) — the client's side is portal_documents_blueprint.
    app.register_blueprint(document_requests_blueprint)
    app.register_blueprint(creditor_matrix_blueprint)
    # /v1/cases/<id>/jobs — a static segment, so it always beats
    # /<collection> for the same Werkzeug-ranking reason debtors does.
    app.register_blueprint(jobs_blueprint)
    # /v1/cases/<id>/packets — same static-segment argument.
    app.register_blueprint(packets_blueprint)
    # /v1/cases/<id>/forms[/<form>/preview] — same static-segment argument
    # (issue 13.2 / #343).
    app.register_blueprint(forms_hub_blueprint)
    # /v1/cases/<id>/filing-set — the hand-off checklist (ADR 0024 PR 3).
    app.register_blueprint(filing_set_blueprint)
    # The per-filing approval (ADR 0024, guardrail 1) — the one producer of
    # a filing job.
    app.register_blueprint(filing_approval_blueprint)
    # /v1/cases/<id>/extraction/... — same static-segment argument (8.9).
    app.register_blueprint(extraction_review_blueprint)
    app.register_blueprint(portal_documents_blueprint)

    @app.errorhandler(ApiError)
    def api_error(error: ApiError) -> ResponseReturnValue:
        # One map for both apps (api/errors.py), most specific first.
        status, body = error_response(error)
        return jsonify(body_json(body)), status

    @app.errorhandler(Exception)
    def unexpected_error(error: Exception) -> ResponseReturnValue:
        if isinstance(error, HTTPException):
            return error
        logger.exception("unexpected Insolvia API failure")
        return jsonify(body_json(INTERNAL)), 500

    return app
