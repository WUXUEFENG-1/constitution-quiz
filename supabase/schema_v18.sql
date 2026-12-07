-- ============================================================================
-- schema_v18：报名开放时间 / 结束时间
--   competitions 增加报名起止时间（reg_start_at / reg_end_at），留空表示不限制。
--   插入报名表时由数据库触发器校验当前是否处于报名时间窗；窗口外禁止报名。
-- ============================================================================

-- 1. 竞赛报名时间窗字段
alter table public.competitions
  add column if not exists reg_start_at timestamptz,
  add column if not exists reg_end_at   timestamptz;

-- 2. 报名时间窗校验（security definer，绕过报名表的自助 RLS 限制）
create or replace function public.registration_window_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_comp public.competitions%rowtype;
begin
  -- 优先取开放中的赛事；没有则取最新一场赛事作为校验依据
  select * into v_comp
    from public.competitions
   where status = 'open'
   order by updated_at desc nulls last
   limit 1;

  if not found then
    select * into v_comp
      from public.competitions
     order by created_at desc
     limit 1;
  end if;

  if not found then
    return new;
  end if;

  if v_comp.reg_start_at is not null and now() < v_comp.reg_start_at then
    raise exception '报名尚未开始，请在报名开放时间内报名';
  end if;

  if v_comp.reg_end_at is not null and now() > v_comp.reg_end_at then
    raise exception '报名已结束';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_registration_window on public.registrations;
create trigger trg_registration_window
  before insert on public.registrations
  for each row execute function public.registration_window_check();
