-- App data for cloud sync. Users and sessions are managed by Neon Auth (neon_auth schema).
-- Safe to run repeatedly.

create sequence if not exists sync_rev;

create table if not exists sync_records (
  user_id    text   not null,
  kind       text   not null check (kind in ('programs', 'cycles', 'sessions', 'settings', 'measurements', 'expenses')),
  id         text   not null,
  data       jsonb,                 -- null marks a deleted record
  updated_at bigint not null,       -- when the edit was made (epoch ms); newest wins
  rev        bigint not null,       -- server order; clients pull everything after their cursor
  primary key (user_id, kind, id)
);

-- Databases created before expenses existed
alter table sync_records drop constraint if exists sync_records_kind_check;
alter table sync_records add constraint sync_records_kind_check
  check (kind in ('programs', 'cycles', 'sessions', 'settings', 'measurements', 'expenses'));

create index if not exists sync_records_user_rev on sync_records (user_id, rev);

-- Keep a durable deletion request across failures in Neon Auth or Postgres.
create table if not exists account_deletions (
  user_id text primary key,
  requested_at timestamptz not null default now(),
  completed_at timestamptz
);
