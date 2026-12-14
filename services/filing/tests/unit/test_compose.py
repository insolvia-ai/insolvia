"""compose()'s choice of keys and bucket: the KMS keys and S3 when the case
table is named, the development-only key adapters and the local S3 server
on a laptop without it — and never those on a deployed worker. Composing
opens no connection and makes no AWS call, so nothing here needs either."""

from __future__ import annotations

import pytest
from insolvia_core.adapters.aws.filing_credentials import KmsCredentialOpener
from insolvia_core.adapters.aws.tax_id_cipher import KmsTaxIdCipher
from insolvia_core.adapters.memory.filing_credentials import LocalCredentialOpener
from insolvia_core.adapters.memory.tax_id_cipher import LocalTaxIdCipher
from insolvia_filing.core.config import FilingConfig
from insolvia_filing.entrypoints.compose import compose

LOCAL = FilingConfig(
    environment="local",
    database_url="postgresql://filing@127.0.0.1:5432/insolvia",
    case_document_bucket="insolvia-local-case-documents",
    case_document_endpoint_url="http://127.0.0.1:9000",
)


@pytest.fixture(autouse=True)
def _region(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AWS_DEFAULT_REGION", "us-east-1")


def test_local_without_a_case_table_uses_the_development_keys_and_local_s3():
    deps = compose(LOCAL)
    assert isinstance(deps.opener, LocalCredentialOpener)
    assert isinstance(deps.tax_id_cipher, LocalTaxIdCipher)
    assert deps.blobs.client.meta.endpoint_url == "http://127.0.0.1:9000"


def test_what_the_local_api_seals_the_local_worker_opens():
    from insolvia_core.adapters.development_keys import development_key_adapters

    _, sealer = development_key_adapters("local")
    context = {"purpose": "filing-credential"}
    envelope = sealer.seal("not-a-real-password", context=context)
    assert compose(LOCAL).opener.open(envelope, context=context) == (
        "not-a-real-password"
    )


def test_a_named_case_table_uses_its_kms_keys():
    deps = compose(
        FilingConfig(
            environment="local",
            database_url=LOCAL.database_url,
            case_table_name="insolvia-dev-abc-cases",
            case_document_bucket="insolvia-dev-abc-documents",
        )
    )
    assert isinstance(deps.opener, KmsCredentialOpener)
    assert isinstance(deps.tax_id_cipher, KmsTaxIdCipher)


@pytest.mark.parametrize("environment", ["staging", "production"])
def test_a_deployed_worker_without_a_case_table_does_not_compose(environment):
    with pytest.raises(RuntimeError, match="CASE_TABLE_NAME"):
        compose(
            FilingConfig(
                environment=environment,
                database_url=LOCAL.database_url,
                case_document_bucket="b",
                kill_switch_parameter="/p",
            )
        )
