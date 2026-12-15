import { describe, it, expect } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'

// This models auth.uid() and the minimal schema; it is not a Supabase integration test.
describe('experimental create-practice transaction', () => {
  it('replays, rejects mismatches and enforces ownership with synthetic identities', async () => {
    const db = new PGlite()
    try {
      await db.exec(`
        create role anon; create role authenticated;
        create schema auth;
        create table auth.users(id uuid primary key);
        create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.user_id', true), '')::uuid $$;
        create table public.mirror_workspaces(slug text primary key, user_id uuid references auth.users(id));
        create table public.mirror_targets(id uuid primary key, workspace_id text references public.mirror_workspaces(slug), user_id uuid references auth.users(id));
        create table public.mirror_interviews(id uuid primary key default gen_random_uuid(), workspace_id text references public.mirror_workspaces(slug), user_id uuid references auth.users(id), role text, industry text, status text, asked_questions jsonb, kind text, target_id uuid references public.mirror_targets(id), created_at timestamptz default now());
        insert into auth.users values ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');
        insert into public.mirror_workspaces values ('alice', '00000000-0000-0000-0000-000000000001'), ('bob', '00000000-0000-0000-0000-000000000002');
        insert into public.mirror_targets values ('00000000-0000-0000-0000-000000000010', 'bob', '00000000-0000-0000-0000-000000000002');
        grant usage on schema public, auth to authenticated;
      `)
      await db.exec(await readFile('experiments/cloudflare-atomic/001_create_practice.sql', 'utf8'))
      await db.exec(`set role authenticated; select set_config('test.user_id', '00000000-0000-0000-0000-000000000001', false);`)
      const call = (key: string, workspace = 'alice', role = 'Analyst', target: string | null = null) => db.query<{result: {id: string}}>(
        `select public.mirror_beta_create_practice($1,$2,$3,null,'Tell me about your work?', $4::uuid) as result`, [key, workspace, role, target])
      const key = 'synthetic_key_000001'
      const first = (await call(key)).rows[0].result
      expect((await call(key)).rows[0].result).toEqual(first)
      await expect(call(key, 'alice', 'Engineer')).rejects.toThrow('idempotency_conflict')
      await expect(call('synthetic_key_000002', 'bob')).rejects.toThrow('workspace_not_found')
      await expect(call('synthetic_key_000003', 'alice', 'Analyst', '00000000-0000-0000-0000-000000000010')).rejects.toThrow('target_not_found')
      await expect(db.query('select * from public.mirror_beta_create_requests')).rejects.toThrow(/permission denied/)
      await db.exec('begin')
      const rolledBack = (await call('synthetic_key_rollback')).rows[0].result
      await db.exec('rollback')
      const retried = (await call('synthetic_key_rollback')).rows[0].result
      expect(retried.id).not.toEqual(rolledBack.id)
      await db.exec(`select set_config('test.user_id', '00000000-0000-0000-0000-000000000002', false);`)
      const bob = (await call(key, 'bob')).rows[0].result
      expect(bob.id).not.toEqual(first.id)
      await db.exec('reset role')
      const counts = await db.query<{n: number}>('select count(*)::int n from public.mirror_interviews')
      expect(counts.rows[0].n).toBe(3)
      await db.exec(`set role authenticated; select set_config('test.user_id', '', false);`)
      await expect(call('synthetic_key_000004')).rejects.toThrow('not_authenticated')
    } finally { await db.close() }
  }, 30000)
})
