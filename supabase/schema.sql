-- Supabase SQL Editor에서 전체 내용을 실행하세요.
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  title text not null unique,
  content text not null default '',
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.documents enable row level security;

drop policy if exists "Anyone can read documents" on public.documents;
create policy "Anyone can read documents" on public.documents for select to anon, authenticated using (true);

drop policy if exists "Authenticated users can create documents" on public.documents;
create policy "Authenticated users can create documents" on public.documents for insert to authenticated with check (auth.uid() = created_by);

drop policy if exists "Creators can update their documents" on public.documents;
create policy "Creators can update their documents" on public.documents for update to authenticated using (auth.uid() = created_by) with check (auth.uid() = created_by);

drop policy if exists "Creators can delete their documents" on public.documents;
create policy "Creators can delete their documents" on public.documents for delete to authenticated using (auth.uid() = created_by);

create index if not exists documents_title_idx on public.documents (title);