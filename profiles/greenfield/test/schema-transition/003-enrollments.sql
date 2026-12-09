-- Up Migration
CREATE TABLE public.enrollments (
  id integer PRIMARY KEY,
  pass_id integer NOT NULL REFERENCES public.passes(id),
  closed boolean NOT NULL DEFAULT false
);
