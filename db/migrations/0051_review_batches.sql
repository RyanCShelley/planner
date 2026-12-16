-- The Weekly Review's Batch step now uses the Tasks page batches (task_batches, 0050) instead of free-form
-- headings in items.chunk. Headings already put on tasks outside a project become batches, so nothing is lost.
-- (items.chunk stays the project "part" for tasks inside a project.)

-- People with such headings but no batches yet get the four defaults first, as the Tasks page would make them.
insert into public.task_batches (user_id, name, subtitle, color, sort_order, is_default)
select u.user_id, d.name, d.subtitle, d.color, d.sort_order, true
from (select distinct user_id from public.items
      where project_id is null and batch_id is null and nullif(trim(chunk), '') is not null) u
cross join (values ('Home & Errands', null, '#009E91', 1), ('Family', 'Husband · Father', '#8063BC', 2),
                   ('Money & Admin', null, '#E0A800', 3), ('Personal Growth', 'Faith · Fortitude', '#2474C6', 4))
  as d(name, subtitle, color, sort_order)
where not exists (select 1 from public.task_batches b where b.user_id = u.user_id);

-- One batch per heading not already a batch (matched without regard to case).
insert into public.task_batches (user_id, name, color, sort_order)
select h.user_id, h.name, '#526575',
       coalesce((select max(b.sort_order) from public.task_batches b where b.user_id = h.user_id), 0)
         + row_number() over (partition by h.user_id order by h.name)
from (select distinct on (i.user_id, lower(trim(i.chunk))) i.user_id, left(trim(i.chunk), 40) as name
      from public.items i
      where i.project_id is null and i.batch_id is null and nullif(trim(i.chunk), '') is not null
      order by i.user_id, lower(trim(i.chunk)), i.created_at) h
where not exists (select 1 from public.task_batches b where b.user_id = h.user_id and lower(b.name) = lower(h.name));

update public.items i
set batch_id = b.id, chunk = null
from public.task_batches b
where i.project_id is null and i.batch_id is null and nullif(trim(i.chunk), '') is not null
  and b.user_id = i.user_id and lower(b.name) = lower(left(trim(i.chunk), 40));
