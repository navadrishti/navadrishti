import jwt from 'jsonwebtoken'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET as getAudit } from '@/app/api/csr-projects/[id]/audit/route'
import { GET as getEvidence, POST as postEvidence } from '@/app/api/csr-projects/[id]/evidence/route'
import { tokenFor } from './support/requests'
import { createSupabaseFake, type FakeQuery, type FakeResult } from './support/supabase-fake'
import './support/install-test-auth'

const state = vi.hoisted(() => ({
  dbCalls: [] as string[],
  supabase: null as Record<string | symbol, unknown> | null,
}))

vi.mock('server-only', () => ({}))

vi.mock('@/lib/db', () => {
  const guarded: object = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === 'then') return undefined
        state.dbCalls.push(String(prop))
        if (!state.supabase) throw new Error('db should not be called')
        return state.supabase[prop]
      },
    }
  )
  return { supabase: guarded, db: guarded }
})

type Handler = (request: NextRequest, context: { params: Promise<{ id: string }> }) => Promise<Response>

const routes: Array<[string, 'GET' | 'POST', Handler]> = [
  ['csr-projects/[id]/audit', 'GET', getAudit],
  ['csr-projects/[id]/evidence', 'GET', getEvidence],
  ['csr-projects/[id]/evidence', 'POST', postEvidence],
]

const forged = jwt.sign({ id: 12, email: 'ngo@example.org', user_type: 'ngo' }, 'other-secret')

function buildRequest(method: 'GET' | 'POST', token?: string) {
  return new NextRequest('http://localhost/api/csr-projects/p1', {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(method === 'GET' ? {} : { body: JSON.stringify({ action: 'capability_rental_sync_delivery', offer_id: 4 }) }),
  })
}

const call = (handler: Handler, method: 'GET' | 'POST', token?: string) =>
  handler(buildRequest(method, token), { params: Promise.resolve({ id: 'p1' }) })

function useSupabase(respond: (query: FakeQuery) => FakeResult | undefined) {
  const fake = createSupabaseFake(respond)
  state.supabase = { from: fake.from }
  return fake
}

const project = {
  id: 'p1',
  company_user_id: 13,
  ngo_user_id: 12,
  campaign_id: 'campaign-1',
  campaigns: { lead_ngo_user_id: 12 },
}

beforeEach(() => {
  state.dbCalls.length = 0
  state.supabase = null
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('csr project routes authenticate before reading the project', () => {
  it.each(routes)('%s %s rejects anonymous requests without touching the db', async (_route, method, handler) => {
    const res = await call(handler, method)
    expect(res.status).toBe(401)
    expect(state.dbCalls).toEqual([])
  })

  it.each(routes)('%s %s rejects forged tokens without touching the db', async (_route, method, handler) => {
    const res = await call(handler, method, forged)
    expect(res.status).toBe(401)
    expect(state.dbCalls).toEqual([])
  })

  it.each(routes)('%s %s returns 403 for an unrelated NGO after loading the project', async (_route, method, handler) => {
    const fake = useSupabase((query) => (query.table === 'csr_projects' ? { data: project } : undefined))
    const res = await call(handler, method, tokenFor(50, 'ngo'))
    expect(res.status).toBe(403)
    expect(fake.find('csr_projects')).toHaveLength(1)
    expect(fake.queries.some((query) =>
      ['csr_milestone_evidence', 'csr_milestone_reviews', 'csr_payment_confirmations', 'csr_audit_log'].includes(query.table)
    )).toBe(false)
  })

  it('returns the audit log to the project NGO', async () => {
    useSupabase((query) => {
      if (query.table === 'csr_projects') return { data: project }
      if (query.table === 'csr_audit_log') return { data: [{ id: 'log_1' }] }
      return undefined
    })
    const res = await call(getAudit, 'GET', tokenFor(12, 'ngo'))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ success: true, data: [{ id: 'log_1' }] })
  })

  it('lets an Evidence Verifier assigned to the owning company project view the evidence timeline', async () => {
    useSupabase((query) => {
      if (query.table === 'company_ca_identities') {
        return { data: { id: 'ci_1', user_id: 30, company_user_id: 13, ca_id: 'CA-1', status: 'active', permissions: {} } }
      }
      if (query.table === 'company_ca_project_assignments') {
        return {
          data: {
            id: 'asg_1',
            company_ca_identity_id: 'ci_1',
            company_ca_user_id: 30,
            company_user_id: 13,
            project_id: 'p1',
            status: 'active',
          },
        }
      }
      if (query.table === 'csr_projects') return { data: project }
      return { data: [] }
    })
    const res = await call(getEvidence, 'GET', tokenFor(30, 'company'))
    expect(res.status).toBe(200)
  })

  it('denies audit history to an assigned Evidence Verifier without audit permission', async () => {
    const fake = useSupabase((query) => {
      if (query.table === 'company_ca_identities') {
        return { data: { id: 'ci_1', user_id: 30, company_user_id: 13, ca_id: 'CA-1', status: 'active', permissions: { can_view_audit: false } } }
      }
      if (query.table === 'company_ca_project_assignments') {
        return {
          data: {
            id: 'asg_1',
            company_ca_identity_id: 'ci_1',
            company_ca_user_id: 30,
            company_user_id: 13,
            project_id: 'p1',
            status: 'active',
          },
        }
      }
      if (query.table === 'csr_projects') return { data: project }
      return { data: [] }
    })
    const res = await call(getAudit, 'GET', tokenFor(30, 'company'))
    expect(res.status).toBe(403)
    expect(fake.queries.map((query) => query.table)).not.toContain('csr_project_milestones')
    expect(fake.queries.map((query) => query.table)).not.toContain('csr_audit_log')
  })

  it('allows audit history to an assigned Evidence Verifier with audit permission', async () => {
    const fake = useSupabase((query) => {
      if (query.table === 'company_ca_identities') {
        return { data: { id: 'ci_1', user_id: 30, company_user_id: 13, ca_id: 'CA-1', status: 'active', permissions: { can_view_audit: true } } }
      }
      if (query.table === 'company_ca_project_assignments') {
        return {
          data: {
            id: 'asg_1',
            company_ca_identity_id: 'ci_1',
            company_ca_user_id: 30,
            company_user_id: 13,
            project_id: 'p1',
            status: 'active',
          },
        }
      }
      if (query.table === 'csr_projects') return { data: project }
      return { data: [] }
    })
    const res = await call(getAudit, 'GET', tokenFor(30, 'company'))
    expect(res.status).toBe(200)
    expect(fake.queries.map((query) => query.table)).toContain('csr_audit_log')
  })

  it.each<[string, boolean, number]>([
    ['an active', true, 200],
    ['a deactivated', false, 401],
  ])('gives %s platform CA the matching access to the audit log', async (_label, active, status) => {
    const platformCa = jwt.sign({ id: 'pca_1', email: 'ca@platform.in', kind: 'platform_ca' }, 'test-secret')
    const fake = useSupabase((query) => {
      if (query.table === 'platform_ca_accounts') return { data: { id: 'pca_1', active, must_change_password: false } }
      if (query.table === 'csr_projects') return { data: project }
      if (query.table === 'csr_audit_log') return { data: [] }
      return undefined
    })
    const res = await call(getAudit, 'GET', platformCa)
    expect(res.status).toBe(status)
    if (!active) expect(fake.queries.map((query) => query.table)).not.toContain('csr_audit_log')
  })
})
