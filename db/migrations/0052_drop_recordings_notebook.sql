-- Ryan, 2026-12-16: remove the Recordings notebook. The recordings themselves stay: their notes lose the
-- notebook (on delete set null) and show under "Other notes", which Helm's AI does not read, same as before.
-- Plaud recordings filed later land there too (the MCP files into Recordings only when it exists).

create or replace function public.seed_notebooks_for(uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('seed_notebooks:' || uid::text));
  if exists (select 1 from public.notebooks where user_id = uid) then return; end if;
  insert into public.notebooks (user_id, key, name, icon, prompts, ai_read, find_commitments, sort) values
    (uid, 'devotional', 'Devotional', '✝️',
      array['What did I just read?', 'What stuck out?', 'What do I need to change?', 'Prayer'], true, false, 1),
    (uid, 'growth', 'Personal development', '🌱',
      array['What did I read, hear or practice?', 'Key idea', 'How I''ll use it'], true, false, 2),
    (uid, 'coaching', 'Coaching', '🧭',
      array['What came up', 'What I''m taking away', 'Commitments'], true, true, 3);
end $$;
revoke execute on function public.seed_notebooks_for(uuid) from public, anon, authenticated;

delete from public.notebooks where key = 'recordings';
