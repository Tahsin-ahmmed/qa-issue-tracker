/**
 * Database test harness: boots an in-process PostgreSQL (PGlite), applies the
 * Supabase shim plus every migration in supabase/migrations, and lets tests run
 * SQL *as a specific authenticated user* exactly the way PostgREST does
 * (SET ROLE authenticated + request.jwt.claims inside a transaction), so RLS,
 * column grants and SECURITY DEFINER checks are exercised for real.
 */
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { PGlite } from '@electric-sql/pglite'

const root = path.resolve(import.meta.dirname, '..', '..')
const migrationsDir = path.join(root, 'supabase', 'migrations')

export type Row = Record<string, unknown>

export interface UserContext {
  id: string
  email: string
  query<T extends object = Row>(sql: string, params?: unknown[]): Promise<T[]>
  one<T extends object = Row>(sql: string, params?: unknown[]): Promise<T>
  rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T>
}

export class TestDb {
  readonly pg: PGlite
  private constructor(pg: PGlite) {
    this.pg = pg
  }

  static async create(): Promise<TestDb> {
    const pg = new PGlite()
    await pg.exec(readFileSync(path.join(import.meta.dirname, 'supabase-shim.sql'), 'utf8'))
    const files = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()
    for (const file of files) {
      try {
        await pg.exec(readFileSync(path.join(migrationsDir, file), 'utf8'))
      } catch (error) {
        throw new Error(`Migration ${file} failed: ${(error as Error).message}`)
      }
    }
    return new TestDb(pg)
  }

  /** Run SQL as the database owner (bypasses RLS) — for setup and assertions only. */
  async admin<T extends object = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
    const result = await this.pg.query<T>(sql, params)
    return result.rows
  }

  /** Create an auth user (the handle_new_user trigger creates the profile). */
  async createUser(email: string, opts: { confirmed?: boolean; name?: string } = {}): Promise<UserContext> {
    const confirmed = opts.confirmed ?? true
    const [row] = await this.admin<{ id: string }>(
      `insert into auth.users (email, email_confirmed_at, raw_user_meta_data)
       values ($1, $2, jsonb_build_object('full_name', $3::text)) returning id`,
      [email, confirmed ? new Date().toISOString() : null, opts.name ?? email.split('@')[0]],
    )
    return this.as(row.id, email)
  }

  as(userId: string, email = ''): UserContext {
    const pg = this.pg
    const claims = JSON.stringify({ sub: userId, role: 'authenticated', email })
    const query = async <T extends object = Row>(sql: string, params: unknown[] = []) =>
      pg.transaction(async (tx) => {
        await tx.exec('set local role authenticated')
        await tx.query(`select set_config('request.jwt.claims', $1, true)`, [claims])
        const result = await tx.query<T>(sql, params)
        return result.rows
      })
    const ctx: UserContext = {
      id: userId,
      email,
      query,
      async one<T extends object = Row>(sql: string, params: unknown[] = []) {
        const rows = await query<T>(sql, params)
        if (rows.length !== 1) throw new Error(`Expected exactly one row, got ${rows.length}`)
        return rows[0]
      },
      async rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}) {
        const names = Object.keys(args)
        const placeholders = names.map((n, i) => `${n} => $${i + 1}`).join(', ')
        const rows = await query<{ result: T }>(
          `select to_jsonb(public.${fn}(${placeholders})) as result`,
          names.map((n) => args[n]),
        )
        return rows[0]?.result as T
      },
    }
    return ctx
  }

  /** Run as an anonymous (signed-out) client. */
  anon() {
    const pg = this.pg
    return {
      query: async <T extends object = Row>(sql: string, params: unknown[] = []) =>
        pg.transaction(async (tx) => {
          await tx.exec('set local role anon')
          await tx.query(`select set_config('request.jwt.claims', '{"role":"anon"}', true)`)
          return (await tx.query<T>(sql, params)).rows
        }),
    }
  }

  async close() {
    await this.pg.close()
  }
}
