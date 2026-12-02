-- migrate:up
CREATE TABLE edition (id integer PRIMARY KEY);
-- migrate:down
DROP TABLE edition;
