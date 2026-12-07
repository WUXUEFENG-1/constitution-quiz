-- ============================================================================
-- schema_v20：排查并修复“有认证账号、无选手档案”的残留注册
--   现象：注册时提示“该学号已注册”，但后台选手管理查不到该账号。
--   原因：auth.users 已创建账号，public.profiles 未写入对应档案行。
--   用法：先跑【诊断】核对，再按需执行【补建档案】或【删除残留】。
-- ============================================================================

-- 1. 诊断：列出所有“有账号、无档案”的残留用户
select u.id,
       u.email,
       u.raw_user_meta_data ->> 'full_name'  as 姓名,
       u.raw_user_meta_data ->> 'student_no' as 学号,
       u.raw_user_meta_data ->> 'class_name' as 班级,
       u.created_at                          as 注册时间
  from auth.users u
  left join public.profiles p on p.id = u.id
 where p.id is null
 order by u.created_at desc;

-- 2. 检查注册建档触发器是否存在、是否启用
select tg.tgname,
       case tg.tgenabled when 'O' then '启用' when 'D' then '禁用' else tg.tgenabled::text end as 状态
  from pg_trigger tg
 where tg.tgrelid = 'auth.users'::regclass;

-- 3. 修复：按注册时写入的元数据补建档案（执行前先确认第 1 步诊断结果）
insert into public.profiles (id, full_name, student_no, department, class_name, phone)
select u.id,
       coalesce(u.raw_user_meta_data ->> 'full_name',  ''),
       coalesce(u.raw_user_meta_data ->> 'student_no', ''),
       coalesce(u.raw_user_meta_data ->> 'department',  ''),
       coalesce(u.raw_user_meta_data ->> 'class_name',''),
       coalesce(u.raw_user_meta_data ->> 'phone',     '')
  from auth.users u
  left join public.profiles p on p.id = u.id
 where p.id is null
 on conflict (id) do nothing;

-- 4.（可选）不补档案，直接删除残留账号，让学生重新注册。
--    确认第 1 步列出的都是无用残留后再取消注释执行。
-- delete from auth.users u
--  where not exists (select 1 from public.profiles p where p.id = u.id);
