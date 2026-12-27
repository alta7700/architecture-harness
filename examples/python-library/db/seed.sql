BEGIN;
INSERT INTO lending.permissions VALUES ('ada', true), ('ben', true), ('cy', false);
INSERT INTO lending.copies VALUES ('book'), ('other');
COMMIT;
