-- Support triage copilot: vector store setup for Supabase.
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- Safe to run again.

-- 1. pgvector extension (stores embeddings and compares them).
create extension if not exists vector with schema extensions;

-- 2. One row per knowledge-base section.
--    768 must match EMBEDDING_DIMENSIONS in src/embed.ts.
create table if not exists public.kb_sections (
  id              text primary key,             -- e.g. EXP-01#format-entitlement
  doc_id          text not null,                -- e.g. EXP-01
  doc_title       text not null,
  section_title   text not null,
  status          text not null check (status in ('current', 'archived')),
  content         text not null,
  embedding       extensions.vector(768) not null,
  embedding_model text not null,
  updated_at      timestamptz not null default now()
);

-- 3. Row level security on, with no policies: the public (anon) key can read
--    nothing. The app uses the secret key on the server only.
alter table public.kb_sections enable row level security;

-- 3b. Explicit permissions. Newer Supabase projects do not grant API roles
--     access to tables created in the SQL Editor, which shows up as
--     "permission denied for table kb_sections". Only the server-side
--     secret key (service_role) may read and write; anon gets nothing.
grant usage on schema public to service_role;
grant select, insert, update, delete on table public.kb_sections to service_role;
revoke all on table public.kb_sections from anon, authenticated;

-- 4. Search: the closest sections to a ticket's embedding.
--    Archived (superseded) documents are excluded unless asked for.
create or replace function public.match_kb_sections(
  query_embedding  extensions.vector(768),
  match_count      int default 4,
  include_archived boolean default false
)
returns table (
  id            text,
  doc_id        text,
  doc_title     text,
  section_title text,
  status        text,
  content       text,
  similarity    double precision
)
language sql
stable
set search_path = public, extensions
as $$
  select
    s.id,
    s.doc_id,
    s.doc_title,
    s.section_title,
    s.status,
    s.content,
    1 - (s.embedding <=> query_embedding) as similarity   -- cosine similarity
  from public.kb_sections s
  where include_archived or s.status = 'current'
  order by s.embedding <=> query_embedding
  limit match_count;
$$;

-- 5. Only the server may call the search function.
revoke execute on function public.match_kb_sections(extensions.vector, int, boolean) from public, anon, authenticated;
grant execute on function public.match_kb_sections(extensions.vector, int, boolean) to service_role;
