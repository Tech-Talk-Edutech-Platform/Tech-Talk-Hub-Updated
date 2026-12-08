-- Account phone numbers are private. Only their owner (through my_phone())
-- and the server (service role) can read them. Every other column of
-- public.users stays readable exactly as before, under the same row policies.
--
-- With column grants, `select *` on users fails, so the app lists its columns
-- (src/lib/userColumns.ts). Deploy that app version before applying this.
-- A column added to users later needs its own `grant select (col)`.

do $$
declare
  v_cols text;
  v_role text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position)
  into v_cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'users' and column_name <> 'phone';

  foreach v_role in array array['anon', 'authenticated'] loop
    -- Only roles that could read the table before get the columns back.
    if has_table_privilege(v_role, 'public.users', 'select') then
      execute format('revoke select on public.users from %I', v_role);
      execute format('grant select (%s) on public.users to %I', v_cols, v_role);
    end if;
  end loop;
end;
$$;

create or replace function public.my_phone()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select phone from public.users where id = auth.uid();
$$;

revoke all on function public.my_phone() from public, anon;
grant execute on function public.my_phone() to authenticated;
