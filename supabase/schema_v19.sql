-- ============================================================================
-- schema_v19：选手资料核验自助重置密码
--   找回密码页凭 学号 + 姓名 + 班级 + 手机号 核验一致后，直接设置新密码。
--   不校验原密码；仅对选手账号生效，后台角色不可调用本函数重置。
-- ============================================================================

create or replace function public.self_reset_password(
  p_student_no   text,
  p_full_name    text,
  p_class_name   text,
  p_phone        text,
  p_new_password text
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid   uuid;
  v_phone text;
begin
  if length(coalesce(p_new_password, '')) < 6 then
    raise exception '新密码至少 6 位';
  end if;

  select id, phone into v_uid, v_phone
    from public.profiles
   where student_no  = trim(p_student_no)
     and full_name   = trim(p_full_name)
     and class_name  = trim(p_class_name)
     and role        = 'contestant'
   limit 1;

  if v_uid is null then
    raise exception '核验信息不一致，无法重置，请核对后重试或联系管理员';
  end if;

  if coalesce(v_phone, '') <> trim(p_phone) then
    raise exception '核验信息不一致，无法重置，请核对后重试或联系管理员';
  end if;

  update auth.users
     set encrypted_password = crypt(p_new_password, gen_salt('bf')),
         updated_at = now()
   where id = v_uid;
end;
$$;

grant execute on function public.self_reset_password(text, text, text, text, text) to anon, authenticated;
