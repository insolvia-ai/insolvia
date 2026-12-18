-- The lifecycle history (#506, ADR 0027 row 2): one ordered series of
-- events per case replaces the status-change rows. insolvia_core.cases owns
-- the event shape (`lifecycle_event_item`) and its one writer
-- (`lifecycle_event`); `item` is that shape minus its keys.
--
-- Keyed by instant, as the status rows were: two events of one case at the
-- same microsecond collide and the second write is refused. `kind` is a
-- column for the CHECK; everything else lives in `item`.
CREATE TABLE lifecycle_events (
    case_id     text        NOT NULL,
    recorded_at timestamptz NOT NULL,
    firm_id     text        NOT NULL,
    kind        text        NOT NULL CHECK (
        kind IN ('status', 'conversion', 'confirmation', 'confirmation_denied')
    ),
    item        jsonb       NOT NULL,
    PRIMARY KEY (case_id, recorded_at),
    FOREIGN KEY (case_id, firm_id) REFERENCES cases (id, firm_id)
);

-- Pre-launch, so environments are reseeded, but a developer's own cases keep
-- their history: each status row becomes a `status` event. The court's date
-- is the petition date on the move into `filed`, else the day it was
-- recorded; the chapter is the case's current one (no conversion was
-- recordable before this table).
INSERT INTO lifecycle_events (case_id, recorded_at, firm_id, kind, item)
SELECT s.case_id, s.changed_at, s.firm_id, 'status',
       jsonb_strip_nulls(jsonb_build_object(
           'kind', 'status',
           'effectiveOn', CASE
               WHEN s.to_status = 'filed' AND s.from_status IN ('intake', 'ready_to_file')
                    AND c.filed_at IS NOT NULL THEN to_char(c.filed_at, 'YYYY-MM-DD')
               ELSE to_char(s.changed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD')
           END,
           'recordedAt', to_char(s.changed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
           'recordedBy', s.changed_by,
           'provenance', CASE WHEN s.changed_by = 'filing-worker'
                              THEN 'filing-worker' ELSE 'manual' END,
           'fromStatus', s.from_status,
           'toStatus', s.to_status,
           'chapter', c.chapter,
           'filingId', s.filing_id
       ))
FROM case_status_changes s JOIN cases c ON c.id = s.case_id;

DROP TABLE case_status_changes;

-- Every domain table's grant (0003): read and write for every service.
GRANT SELECT, INSERT, UPDATE, DELETE ON lifecycle_events
    TO api, worker, admin, mcp, filing;
