-- 러스트 클리너 2단계: 트레이너 원격 PT (러스트 클리너 전용 Supabase 프로젝트에서만 실행)
-- Roundcast·러프 클리너 프로젝트와 회원을 공유하지 않는다.
-- 1단계 앱은 이 표들을 아직 쓰지 않는다(관리자 전용으로 나중에 연결).

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  role text not null default 'member' check (role in ('member','coach')),
  plan text not null default 'free' check (plan in ('free','plus','coach')),
  created_at timestamptz not null default now()
);

create table if not exists public.coach_members (
  coach_id uuid not null references public.profiles(id) on delete cascade,
  member_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'invited' check (status in ('invited','active','ended')),
  created_at timestamptz not null default now(),
  primary key (coach_id, member_id)
);

-- 숙제(코치 → 회원)
create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.profiles(id) on delete cascade,
  member_id uuid not null references public.profiles(id) on delete cascade,
  exercise text not null check (exercise in ('squat','pushup','lunge','plank')),
  tempo text,              -- 예: '3-1-1'
  reps int, sets int, hold_sec int,
  due date, note text not null default '',
  created_at timestamptz not null default now()
);

-- 회원이 올린 결과 (영상은 Storage 'videos' 버킷, 본인 폴더)
create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.profiles(id) on delete cascade,
  assignment_id uuid references public.assignments(id) on delete set null,
  exercise text not null,
  result jsonb not null default '{}'::jsonb,   -- reps, holdSec, plank …
  video_path text,                              -- videos/{member_id}/{id}.mp4
  created_at timestamptz not null default now()
);

-- 코치 피드백(선·메모)
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions(id) on delete cascade,
  coach_id uuid not null references public.profiles(id) on delete cascade,
  shapes jsonb not null default '[]'::jsonb,
  note text not null default '',
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.coach_members enable row level security;
alter table public.assignments enable row level security;
alter table public.submissions enable row level security;
alter table public.feedback enable row level security;

create or replace function public.is_my_coach(member uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from coach_members cm
    where cm.member_id = member and cm.coach_id = auth.uid() and cm.status = 'active');
$$;

create policy "내 프로필 보기" on public.profiles for select using (id = auth.uid() or public.is_my_coach(id));
create policy "내 프로필 만들기" on public.profiles for insert with check (id = auth.uid());
create policy "내 프로필 고치기" on public.profiles for update using (id = auth.uid())
  with check (id = auth.uid());   -- plan·role 변경은 서버(서비스 키)에서만 하도록 앱에서 막는다

create policy "연결 보기" on public.coach_members for select using (coach_id = auth.uid() or member_id = auth.uid());
create policy "코치가 초대" on public.coach_members for insert with check (coach_id = auth.uid());
create policy "회원이 수락·종료" on public.coach_members for update using (member_id = auth.uid() or coach_id = auth.uid());

create policy "숙제 보기" on public.assignments for select using (member_id = auth.uid() or coach_id = auth.uid());
create policy "코치가 숙제 내기" on public.assignments for insert with check (coach_id = auth.uid() and public.is_my_coach(member_id));
create policy "코치가 숙제 고치기" on public.assignments for update using (coach_id = auth.uid());
create policy "코치가 숙제 지우기" on public.assignments for delete using (coach_id = auth.uid());

create policy "결과 보기" on public.submissions for select using (member_id = auth.uid() or public.is_my_coach(member_id));
create policy "회원이 결과 올리기" on public.submissions for insert with check (member_id = auth.uid());
create policy "회원이 결과 지우기" on public.submissions for delete using (member_id = auth.uid());

create policy "피드백 보기" on public.feedback for select using (
  coach_id = auth.uid() or exists (select 1 from submissions s where s.id = submission_id and s.member_id = auth.uid()));
create policy "코치가 피드백 쓰기" on public.feedback for insert with check (
  coach_id = auth.uid() and exists (select 1 from submissions s where s.id = submission_id and public.is_my_coach(s.member_id)));

-- 영상 저장소: 비공개 버킷, 자기 폴더만 쓰기, 담당 코치는 읽기
insert into storage.buckets (id, name, public) values ('videos', 'videos', false) on conflict (id) do nothing;
create policy "내 폴더에 영상 올리기" on storage.objects for insert
  with check (bucket_id = 'videos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "내 영상·담당 회원 영상 보기" on storage.objects for select
  using (bucket_id = 'videos' and ((storage.foldername(name))[1] = auth.uid()::text
    or public.is_my_coach(((storage.foldername(name))[1])::uuid)));
create policy "내 영상 지우기" on storage.objects for delete
  using (bucket_id = 'videos' and (storage.foldername(name))[1] = auth.uid()::text);
