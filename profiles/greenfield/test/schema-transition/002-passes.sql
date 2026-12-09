-- Up Migration
CREATE TABLE public.passes (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entry_id integer NOT NULL REFERENCES public.entries(id),
  copies integer NOT NULL DEFAULT 1 CHECK (copies > 0),
  label text UNIQUE
);
CREATE INDEX passes_entry ON public.passes (entry_id);
