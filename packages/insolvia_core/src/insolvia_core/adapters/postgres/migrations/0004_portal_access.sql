-- Portal access keyed to the client record (#501; the spec is #489's
-- resolution, ADR 0023 § 2026-10-25). insolvia_core.portal_access owns the
-- shapes and why.
--
-- No data is carried over: this lands before first real data, and every
-- environment is wiped and reseeded through seeds/ (the pre-launch rule).

-- The per-case binding and its role claims are gone: a case reaches a client
-- through its debtors' client_id (ADR 0022), whose own unique index already
-- makes "one client per role per case" structural.
DROP TABLE client_role_claims;
DROP TABLE client_bindings;

-- One row per client per firm. `status` is a column (not only in `item`) so
-- the partial unique index can say "one LIVE access per login per firm";
-- `subject` is indexed because a portal token finds its firm through it.
CREATE TABLE portal_access (
    firm_id   text  NOT NULL REFERENCES firms (id),
    client_id text  NOT NULL,
    subject   text  NOT NULL,
    status    text  NOT NULL CHECK (status IN ('invited', 'active', 'revoked')),
    item      jsonb NOT NULL,
    PRIMARY KEY (firm_id, client_id)
);
CREATE INDEX portal_access_by_subject ON portal_access (subject);
CREATE UNIQUE INDEX portal_access_one_live_login_per_firm
    ON portal_access (firm_id, subject) WHERE status IN ('invited', 'active');

-- The two per-case facts: hidden for this client, and the shared login on a
-- joint case. A row with both false means the same as no row.
CREATE TABLE portal_case_access (
    case_id      text    NOT NULL REFERENCES cases (id) ON DELETE CASCADE,
    client_id    text    NOT NULL,
    hidden       boolean NOT NULL DEFAULT false,
    shared_login boolean NOT NULL DEFAULT false,
    PRIMARY KEY (case_id, client_id)
);
-- At most one client answers for both roles on a case.
CREATE UNIQUE INDEX portal_case_access_one_shared_login
    ON portal_case_access (case_id) WHERE shared_login;

-- Every domain table's grant (0003): read and write for every service.
GRANT SELECT, INSERT, UPDATE, DELETE ON portal_access, portal_case_access
    TO api, worker, admin, mcp, filing;
