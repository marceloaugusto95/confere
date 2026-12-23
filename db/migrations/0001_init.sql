-- One visitor, one area. Everything else belongs to an area and goes away with it.
create table workspaces (
  id           integer generated always as identity primary key,
  -- The address of the area. Whoever knows it can enter.
  slug         text not null unique,
  -- The sample and its answer key are built again from this number.
  seed         integer not null,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '24 hours',
  -- Written once, when the statement is reconciled.
  report       jsonb
);

-- The bank statement, and what became of each entry.
create table entries (
  workspace_id     integer not null references workspaces on delete cascade,
  line             integer not null check (line > 0),
  fit_id           text not null,
  posted_on        date not null,
  cents            integer not null check (cents <> 0),
  memo             text not null,

  status           text not null,
  -- Why the system did not settle it.
  reason           text check (reason in (
                     'paid_twice', 'different_amount', 'card_mismatch',
                     'several_options', 'name_unsure', 'no_sale')),
  -- How the system settled it.
  rule             text check (rule in (
                     'not_sale', 'reference', 'late', 'card', 'payer', 'payer_sum')),
  -- Empty means that it pays sales.
  not_sale         text check (not_sale in (
                     'bank_fee', 'own_transfer', 'paid_twice', 'other')),
  -- The entry minus what its sales should bring in.
  difference_cents integer not null default 0,
  decided_by       text check (decided_by in ('system', 'analyst')),
  approved_by      text check (approved_by = 'manager'),
  note             text,
  noted_at         timestamptz,
  -- Whether the answer key agrees with the outcome.
  is_right         boolean,

  primary key (workspace_id, line),
  unique (workspace_id, fit_id),

  constraint entries_status check (
    case status
      when 'review' then
        num_nonnulls(decided_by, approved_by, rule, not_sale, is_right) = 0
        and difference_cents = 0
        and num_nonnulls(reason, note) > 0
      when 'waiting' then
        decided_by is not distinct from 'analyst'
        and approved_by is null
        and rule is null
      when 'settled' then
        decided_by is not null
        and (decided_by = 'system') = (rule is not null)
      else false
    end
  ),

  constraint entries_need_approval check (
    status <> 'settled'
    or decided_by = 'system'
    or approved_by is not null
    or (
      difference_cents = 0
      and abs(cents) <= 100000
      and (not_sale is null or cents < 0)
    )
  )
);

create table sales (
  workspace_id integer not null references workspaces on delete cascade,
  number       integer not null,
  sold_on      date not null,
  customer_id  integer not null,
  customer     text not null,
  method       text not null check (method in ('pix', 'boleto', 'card')),
  cents        integer not null check (cents > 0),
  fee_cents    integer not null default 0 check (fee_cents between 0 and cents),
  -- Only for boletos.
  due_on       date,
  -- Only for cards.
  acquirer     text,
  deposit_on   date,
  -- A single column, so a sale can never be paid by two entries.
  paid_by      integer,

  primary key (workspace_id, number),
  foreign key (workspace_id, paid_by) references entries (workspace_id, line)
);

create index sales_by_payment on sales (workspace_id, paid_by);

-- An area is born with thousands of rows at once. Statistics only know the older
-- areas, so Postgres would plan the queries of a new one as if it were empty, and
-- compare every sale with every entry. Without them, it takes for granted that the
-- table has 200 areas of the same size, and so it expects many rows instead of one.
alter table entries alter column workspace_id set statistics 0;
alter table sales alter column workspace_id set statistics 0;

create table events (
  id           bigint generated always as identity primary key,
  workspace_id integer not null references workspaces on delete cascade,
  at           timestamptz not null default now(),
  actor        text not null check (actor in ('system', 'analyst', 'manager')),
  action       text not null check (action in (
                 'reconciled', 'decided', 'noted', 'approved', 'sent_back', 'reopened')),
  line         integer,
  details      jsonb not null default '{}',

  check ((action = 'reconciled') = (line is null))
);

create index events_by_area on events (workspace_id, id);

-- Every transaction of the app trades the rights of the owner for this role, and
-- says in which area it is and who is acting. From there on, what the role was not
-- granted is refused, and what is outside the policies does not exist.
do $$
begin
  if not exists (select from pg_roles where rolname = 'confere_app') then
    create role confere_app nologin;
  end if;
end
$$;
grant confere_app to current_user;

create function current_workspace() returns integer
  stable language sql
  return nullif(current_setting('app.workspace', true), '')::integer;

create function current_actor() returns text
  stable language sql
  return nullif(current_setting('app.role', true), '');

-- Nothing can be deleted, and the statement, the sales and the history cannot be
-- rewritten. The time of an event and the difference of a decision are not taken
-- from the app: they come from the clock and from the sum below.
grant select on workspaces, entries, sales, events to confere_app;
grant insert on entries, sales to confere_app;
grant insert (workspace_id, actor, action, line, details) on events to confere_app;
grant update (report) on workspaces to confere_app;
grant update (paid_by) on sales to confere_app;
grant update (
  status, reason, rule, not_sale,
  decided_by, approved_by, note, noted_at, is_right
) on entries to confere_app;

alter table workspaces enable row level security;
alter table entries enable row level security;
alter table sales enable row level security;
alter table events enable row level security;

create policy own_area on workspaces for select
  using (id = current_workspace());
create policy own_area on entries for select
  using (workspace_id = current_workspace());
create policy own_area on sales for select
  using (workspace_id = current_workspace());
create policy own_area on events for select
  using (workspace_id = current_workspace());

-- The automatic reconciliation brings everything in, once.
create policy system_reports on workspaces for update
  using (id = current_workspace() and current_actor() = 'system');
create policy system_imports on entries for insert
  with check (workspace_id = current_workspace() and current_actor() = 'system');
create policy system_imports on sales for insert
  with check (workspace_id = current_workspace() and current_actor() = 'system');

-- Sales only change hands while their entry is in the queue: before the analyst
-- decides, and after the manager puts it back.
create function is_in_queue(entry integer) returns boolean
  stable language sql
  return exists (
    select from entries
     where workspace_id = current_workspace() and line = entry and status = 'review'
  );

-- The analyst works on what is in the queue, and never approves. What the system
-- settles needs no approval, so nobody else can sign as the system.
create policy analyst_decides on entries for update
  using (
    workspace_id = current_workspace() and current_actor() = 'analyst'
    and status = 'review'
  )
  with check (
    workspace_id = current_workspace() and current_actor() = 'analyst'
    and approved_by is null
    and decided_by is distinct from 'system'
  );
create policy analyst_holds on sales for update
  using (
    workspace_id = current_workspace() and current_actor() = 'analyst'
    and paid_by is null
  )
  with check (
    workspace_id = current_workspace() and current_actor() = 'analyst'
    and is_in_queue(paid_by)
  );

-- The manager approves, or puts it back in the queue.
create policy manager_answers on entries for update
  using (
    workspace_id = current_workspace() and current_actor() = 'manager'
    and status in ('waiting', 'settled')
  )
  with check (
    workspace_id = current_workspace() and current_actor() = 'manager'
    and (status = 'review' or approved_by is not null)
  );
create policy manager_releases on sales for update
  using (
    workspace_id = current_workspace() and current_actor() = 'manager'
    and is_in_queue(paid_by)
  )
  with check (
    workspace_id = current_workspace() and current_actor() = 'manager'
    and paid_by is null
  );

-- What the policies cannot see, because it takes the sales or the row as it was.
create function check_decision() returns trigger language plpgsql as $check$
begin
  if new.status = 'review' then
    new.difference_cents := 0;
  elsif current_actor() = 'analyst' then
    -- A difference asks for a second person, so it is added up here and not informed.
    new.difference_cents :=
      case when new.not_sale is null then new.cents else 0 end - (
        select coalesce(sum(cents - fee_cents), 0) from sales
         where workspace_id = new.workspace_id and paid_by = new.line
      );
  elsif old.status <> 'waiting'
     or to_jsonb(new) - '{status,approved_by}'::text[]
        <> to_jsonb(old) - '{status,approved_by}'::text[] then
    raise insufficient_privilege
      using message = 'the manager approves what waits, exactly as it was decided';
  end if;
  return new;
end
$check$;
create trigger check_decision before update on entries
  for each row when (current_actor() in ('analyst', 'manager'))
  execute function check_decision();

-- Whoever acts signs with their own name. The auditor does not act.
create policy own_name on events for insert
  with check (workspace_id = current_workspace() and actor = current_actor());
