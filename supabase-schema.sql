-- Chạy đoạn SQL này trong Supabase Dashboard -> SQL Editor -> New query -> Run

create table if not exists public.reports (
  id text primary key,
  title text not null,
  cycle text not null default 'once' check (
    cycle in ('once', 'daily', 'weekly', 'monthly', 'quarterly', 'semiannual', 'yearly')
  ),
  deadline date not null,
  note text not null default '',
  done boolean not null default false,
  completed_at date null,
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at timestamptz not null default now()
);

create index if not exists idx_reports_deadline on public.reports (deadline);
create index if not exists idx_reports_done on public.reports (done);

-- Tự động cập nhật updated_at mỗi khi sửa dòng
create or replace function public.set_reports_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_reports_updated_at on public.reports;
create trigger trg_reports_updated_at
before update on public.reports
for each row
execute function public.set_reports_updated_at();

-- Cho phép web app (dùng anon key) đọc/ghi trực tiếp để đồng bộ nhanh cá nhân.
-- Lưu ý bảo mật: Nếu dùng cho nhiều người hoặc dữ liệu nhạy cảm,
-- hãy bật Supabase Auth và siết policy theo auth.uid().
alter table public.reports enable row level security;

drop policy if exists "Allow anon read reports" on public.reports;
create policy "Allow anon read reports"
  on public.reports for select
  to anon, authenticated
  using (true);

drop policy if exists "Allow anon insert reports" on public.reports;
create policy "Allow anon insert reports"
  on public.reports for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Allow anon update reports" on public.reports;
create policy "Allow anon update reports"
  on public.reports for update
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "Allow anon delete reports" on public.reports;
create policy "Allow anon delete reports"
  on public.reports for delete
  to anon, authenticated
  using (true);
