-- migrate:up
CREATE SCHEMA lending;

CREATE TABLE lending.permissions (
    reader text PRIMARY KEY,
    eligible boolean NOT NULL
);
CREATE TABLE lending.copies (copy_id text PRIMARY KEY);
CREATE TABLE lending.loans (
    loan_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    reader text NOT NULL REFERENCES lending.permissions,
    copy_id text NOT NULL REFERENCES lending.copies,
    issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    returned_at timestamptz,
    UNIQUE (loan_id, reader, copy_id, issued_at)
);
CREATE UNIQUE INDEX one_active_loan ON lending.loans (copy_id) WHERE returned_at IS NULL;

CREATE TABLE lending.attempts (
    reader text NOT NULL,
    operation text NOT NULL,
    request_key text NOT NULL,
    copy_id text NOT NULL,
    loan_id bigint,
    issued_at timestamptz,
    PRIMARY KEY (reader, operation, request_key),
    CHECK ((loan_id IS NULL) = (issued_at IS NULL)),
    FOREIGN KEY (loan_id, reader, copy_id, issued_at)
        REFERENCES lending.loans (loan_id, reader, copy_id, issued_at),
    UNIQUE (reader, operation, request_key, loan_id)
);
CREATE TABLE lending.outbox (
    reader text NOT NULL,
    operation text NOT NULL,
    request_key text NOT NULL,
    loan_id bigint NOT NULL,
    copy_id text NOT NULL,
    issued_at timestamptz NOT NULL,
    kind text NOT NULL,
    PRIMARY KEY (reader, operation, request_key),
    FOREIGN KEY (reader, operation, request_key, loan_id)
        REFERENCES lending.attempts (reader, operation, request_key, loan_id),
    FOREIGN KEY (loan_id, reader, copy_id, issued_at)
        REFERENCES lending.loans (loan_id, reader, copy_id, issued_at)
);

-- migrate:down
DO $$ BEGIN
    RAISE EXCEPTION 'No destructive downgrade. Discard the disposable test cluster.';
END $$;
