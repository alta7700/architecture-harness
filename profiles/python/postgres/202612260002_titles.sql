-- migrate:up
CREATE SCHEMA catalog;
CREATE TABLE catalog.titles (copy_id text PRIMARY KEY, title text NOT NULL);
-- migrate:down
DROP TABLE catalog.titles;
DROP SCHEMA catalog;
