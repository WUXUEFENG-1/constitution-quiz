-- ============================================================================
-- schema_v18：报名时间窗 + 后台人员维护本人资料
--   1. competitions 增加报名起止时间（reg_start_at / reg_end_at），留空表示不限制；
--      插入报名表时由数据库触发器校验当前是否处于报名时间窗；窗口外禁止报名。
--   2. update_self_profile：系统管理员 / 子管理员 / 出题员 / 监考员 / 统计员
--      均可在后台「我的信息」修改本人姓名与手机号。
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

-- 3. 后台全部角色维护本人基本信息（security definer，绕过仅选手可自助改资料的 RLS 限制）
create or replace function public.update_self_profile(p_full_name text, p_phone text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception '请先登录';
  end if;
  update public.profiles
     set full_name = case when trim(coalesce(p_full_name, '')) = '' then full_name else trim(p_full_name) end,
         phone     = trim(coalesce(p_phone, ''))
   where id = auth.uid();
end;
$$;

grant execute on function public.update_self_profile(text, text) to authenticated;
