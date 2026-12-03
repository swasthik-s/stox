-- ============================================================================
-- STOX user authentication & permission management
-- ============================================================================
-- Adds username/password login, session tokens and permission-aware user
-- management on top of the existing workspace sync tables.
--
-- Apply once in the Supabase SQL editor (or `supabase db push`). Idempotent.
--
-- Design:
--   * Passwords are hashed with pgcrypto (bcrypt) inside SECURITY DEFINER
--     functions; the hash column is never readable by anon/authenticated.
--   * All reads/writes go through SECURITY DEFINER RPCs; direct table access
--     is not granted.
--   * An admin session token is required to manage users. The first admin is
--     seeded from the STOX_BOOTSTRAP_ADMIN_* settings below (change them before
--     running in production).
--   * Session tokens are random, expire after 7 days and are stored hashed? No,
--     stored as-is in stox_sessions for simplicity; treat the DB as trusted.
-- ============================================================================

begin;

create schema if not exists extensions;
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Users
-- ---------------------------------------------------------------------------
create table if not exists public.stox_users (
  id uuid primary key default gen_random_uuid(),
  username text not null unique,
  email text not null,
  password_hash text not null,
  role text not null default 'Viewer',
  permissions jsonb not null default '[]'::jsonb,
  must_change_password boolean not null default true,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists stox_users_username_idx
  on public.stox_users (username);

-- ---------------------------------------------------------------------------
-- Sessions
-- ---------------------------------------------------------------------------
create table if not exists public.stox_sessions (
  token text primary key,
  user_id uuid not null references public.stox_users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days')
);

create index if not exists stox_sessions_user_idx
  on public.stox_sessions (user_id);
create index if not exists stox_sessions_expires_idx
  on public.stox_sessions (expires_at);

-- ---------------------------------------------------------------------------
-- Row Level Security (no direct access)
-- ---------------------------------------------------------------------------
alter table public.stox_users enable row level security;
alter table public.stox_sessions enable row level security;

-- Deliberately no policies: anon/authenticated cannot read or write directly.

-- ---------------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------------
create or replace function public.stox_random_token()
returns text
language sql
volatile
security definer
set search_path = public, extensions, pg_temp
as $$
  select encode(gen_random_bytes(32), 'hex');
$$;

create or replace function public.stox_random_password(p_length int default 12)
returns text
language plpgsql
volatile
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  v_out text := '';
  v_i int;
begin
  if p_length < 8 then p_length := 8; end if;
  for v_i in 1..p_length loop
    v_out := v_out || substr(v_chars, 1 + (get_byte(gen_random_bytes(1), 0) % length(v_chars)), 1);
  end loop;
  return v_out;
end;
$$;

-- ---------------------------------------------------------------------------
-- Authenticate (returns session token + user profile on success)
-- ---------------------------------------------------------------------------
create or replace function public.stox_authenticate(
  p_username text,
  p_password text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_user public.stox_users%rowtype;
  v_token text;
begin
  if p_username is null or btrim(p_username) = '' then
    raise exception 'username is required' using errcode = '22023';
  end if;
  if p_password is null or p_password = '' then
    raise exception 'password is required' using errcode = '22023';
  end if;

  select * into v_user
  from public.stox_users
  where username = btrim(p_username);

  if not found or not v_user.active then
    raise exception 'invalid credentials' using errcode = '28P01';
  end if;

  if v_user.password_hash <> crypt(p_password, v_user.password_hash) then
    raise exception 'invalid credentials' using errcode = '28P01';
  end if;

  -- Clean up expired sessions for this user.
  delete from public.stox_sessions
  where user_id = v_user.id and expires_at < now();

  v_token := public.stox_random_token();
  insert into public.stox_sessions (token, user_id)
  values (v_token, v_user.id);

  return jsonb_build_object(
    'token', v_token,
    'expiresAt', (select expires_at from public.stox_sessions where token = v_token),
    'user', jsonb_build_object(
      'id', v_user.id,
      'username', v_user.username,
      'email', v_user.email,
      'role', v_user.role,
      'permissions', v_user.permissions,
      'mustChangePassword', v_user.must_change_password,
      'active', v_user.active
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Resolve a session token to a user
-- ---------------------------------------------------------------------------
create or replace function public.stox_session_user(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_user public.stox_users%rowtype;
begin
  if p_token is null or p_token = '' then
    return null;
  end if;

  select u.* into v_user
  from public.stox_users u
  join public.stox_sessions s on s.user_id = u.id
  where s.token = p_token and s.expires_at > now() and u.active;

  if not found then
    delete from public.stox_sessions where token = p_token;
    return null;
  end if;

  return jsonb_build_object(
    'id', v_user.id,
    'username', v_user.username,
    'email', v_user.email,
    'role', v_user.role,
    'permissions', v_user.permissions,
    'mustChangePassword', v_user.must_change_password,
    'active', v_user.active
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Logout
-- ---------------------------------------------------------------------------
create or replace function public.stox_logout(p_token text)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  delete from public.stox_sessions where token = p_token;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin guard
-- ---------------------------------------------------------------------------
create or replace function public.stox_assert_admin(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_user_id uuid;
  v_role text;
begin
  select u.id, u.role into v_user_id, v_role
  from public.stox_users u
  join public.stox_sessions s on s.user_id = u.id
  where s.token = p_token and s.expires_at > now() and u.active;

  if v_user_id is null or v_role <> 'Administrator' then
    raise exception 'admin privileges required' using errcode = '42501';
  end if;

  return v_user_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- List users (admin)
-- ---------------------------------------------------------------------------
create or replace function public.stox_list_users(p_admin_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_admin uuid;
begin
  v_admin := public.stox_assert_admin(p_admin_token);

  return coalesce(
    (select jsonb_agg(jsonb_build_object(
        'id', u.id,
        'username', u.username,
        'email', u.email,
        'role', u.role,
        'permissions', u.permissions,
        'mustChangePassword', u.must_change_password,
        'active', u.active,
        'createdAt', u.created_at
      ) order by u.created_at)
      from public.stox_users u),
    '[]'::jsonb
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Create user (admin) -> returns temp password
-- ---------------------------------------------------------------------------
create or replace function public.stox_create_user(
  p_admin_token text,
  p_username text,
  p_email text,
  p_role text,
  p_permissions jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_admin uuid;
  v_temp text;
  v_perms jsonb;
  v_user public.stox_users%rowtype;
begin
  v_admin := public.stox_assert_admin(p_admin_token);

  if p_username is null or btrim(p_username) = '' then
    raise exception 'username is required' using errcode = '22023';
  end if;
  if p_email is null or btrim(p_email) = '' then
    raise exception 'email is required' using errcode = '22023';
  end if;

  if exists (select 1 from public.stox_users where username = btrim(p_username)) then
    raise exception 'username already exists' using errcode = '23505';
  end if;

  v_temp := public.stox_random_password(12);
  if p_permissions is null then
    v_perms := '[]'::jsonb;
  else
    v_perms := p_permissions;
  end if;

  insert into public.stox_users (username, email, password_hash, role, permissions, must_change_password)
  values (btrim(p_username), btrim(p_email), crypt(v_temp, gen_salt('bf')), coalesce(p_role, 'Viewer'), v_perms, true)
  returning * into v_user;

  return jsonb_build_object(
    'user', jsonb_build_object(
      'id', v_user.id,
      'username', v_user.username,
      'email', v_user.email,
      'role', v_user.role,
      'permissions', v_user.permissions,
      'mustChangePassword', v_user.must_change_password,
      'active', v_user.active,
      'createdAt', v_user.created_at
    ),
    'tempPassword', v_temp
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Update user (admin)
-- ---------------------------------------------------------------------------
create or replace function public.stox_update_user(
  p_admin_token text,
  p_user_id uuid,
  p_role text default null,
  p_permissions jsonb default null,
  p_active boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_admin uuid;
  v_user public.stox_users%rowtype;
begin
  v_admin := public.stox_assert_admin(p_admin_token);

  update public.stox_users
  set role = coalesce(p_role, role),
      permissions = coalesce(p_permissions, permissions),
      active = coalesce(p_active, active),
      updated_at = now()
  where id = p_user_id
  returning * into v_user;

  if not found then
    raise exception 'user not found' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'id', v_user.id,
    'username', v_user.username,
    'email', v_user.email,
    'role', v_user.role,
    'permissions', v_user.permissions,
    'mustChangePassword', v_user.must_change_password,
    'active', v_user.active,
    'createdAt', v_user.created_at
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Delete user (admin) - cannot delete self
-- ---------------------------------------------------------------------------
create or replace function public.stox_delete_user(
  p_admin_token text,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_admin uuid;
begin
  v_admin := public.stox_assert_admin(p_admin_token);

  if p_user_id = v_admin then
    raise exception 'cannot delete your own account' using errcode = '22023';
  end if;

  delete from public.stox_users where id = p_user_id;
  if not found then
    raise exception 'user not found' using errcode = 'P0002';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reset password (admin) -> new temp password
-- ---------------------------------------------------------------------------
create or replace function public.stox_reset_password(
  p_admin_token text,
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_admin uuid;
  v_temp text;
  v_user public.stox_users%rowtype;
begin
  v_admin := public.stox_assert_admin(p_admin_token);

  v_temp := public.stox_random_password(12);

  update public.stox_users
  set password_hash = crypt(v_temp, gen_salt('bf')),
      must_change_password = true,
      updated_at = now()
  where id = p_user_id
  returning * into v_user;

  if not found then
    raise exception 'user not found' using errcode = 'P0002';
  end if;

  -- Invalidate existing sessions for that user.
  delete from public.stox_sessions where user_id = p_user_id;

  return jsonb_build_object(
    'user', jsonb_build_object(
      'id', v_user.id,
      'username', v_user.username,
      'email', v_user.email
    ),
    'tempPassword', v_temp
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Change own password
-- ---------------------------------------------------------------------------
create or replace function public.stox_change_password(
  p_token text,
  p_old_password text,
  p_new_password text
)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_user public.stox_users%rowtype;
begin
  if p_new_password is null or length(p_new_password) < 8 then
    raise exception 'password must be at least 8 characters' using errcode = '22023';
  end if;

  select u.* into v_user
  from public.stox_users u
  join public.stox_sessions s on s.user_id = u.id
  where s.token = p_token and s.expires_at > now() and u.active;

  if not found then
    raise exception 'invalid session' using errcode = '28P01';
  end if;

  if v_user.password_hash <> crypt(p_old_password, v_user.password_hash) then
    raise exception 'current password is incorrect' using errcode = '28P01';
  end if;

  update public.stox_users
  set password_hash = crypt(p_new_password, gen_salt('bf')),
      must_change_password = false,
      updated_at = now()
  where id = v_user.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Seed (or repair) the bootstrap administrator
-- ---------------------------------------------------------------------------
-- Re-running this file is safe and heals a half-applied install: the account is
-- created when it is missing, and its password is reset to the documented
-- default while `must_change_password` is still true (it flips to false on the
-- first password change). A changed account is never touched. Change the
-- password on first login.
do $$
declare
  v_username text := 'admin';
  v_email text := 'admin@al-madina.local';
  v_password text := 'ChangeMe!2026';
  v_role text := 'Administrator';
  v_perms jsonb := '["Overview","AI Workspace","Item Master","Item Fixer","Repricer","Risk Analyser","Order Creator","Promotion Hub","Reports","Approvals","Administration"]'::jsonb;
begin
  -- Supabase installs pgcrypto in the `extensions` schema, which is not always
  -- on the SQL editor's search_path. Resolve crypt/gen_salt explicitly so this
  -- block cannot fail (and roll back the whole file) on a fresh project.
  perform set_config('search_path', 'public, extensions, pg_temp', true);

  if not exists (select 1 from public.stox_users where username = v_username) then
    insert into public.stox_users (username, email, password_hash, role, permissions, must_change_password, active)
    values (v_username, v_email, crypt(v_password, gen_salt('bf')), v_role, v_perms, true, true);
  else
    update public.stox_users
       set password_hash = crypt(v_password, gen_salt('bf')),
           must_change_password = true,
           updated_at = now()
     where username = v_username
       and must_change_password;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on table public.stox_users from anon, authenticated;
revoke all on table public.stox_sessions from anon, authenticated;

grant execute on function public.stox_authenticate(text, text) to anon, authenticated;
grant execute on function public.stox_session_user(text) to anon, authenticated;
grant execute on function public.stox_logout(text) to anon, authenticated;
grant execute on function public.stox_list_users(text) to anon, authenticated;
grant execute on function public.stox_create_user(text, text, text, text, jsonb) to anon, authenticated;
grant execute on function public.stox_update_user(text, uuid, text, jsonb, boolean) to anon, authenticated;
grant execute on function public.stox_delete_user(text, uuid) to anon, authenticated;
grant execute on function public.stox_reset_password(text, uuid) to anon, authenticated;
grant execute on function public.stox_change_password(text, text, text) to anon, authenticated;

-- Make PostgREST pick up the new functions.
notify pgrst, 'reload schema';

commit;
