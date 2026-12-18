import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET, POST } from '@/app/api/cron/daily-cleanup/route'
import { createSupabaseFake, eqsOf } from './support/supabase-fake'

const dbCalls = vi.hoisted(() => [] as string[])
const mocks = vi.hoisted(() => ({ from: vi.fn(), processOutcomes: vi.fn() }))

vi.mock('server-only', () => ({}))

vi.mock('@/lib/db', () => {
  const blocked: object = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === 'then') return undefined
        dbCalls.push(String(prop))
        if (prop === 'from' && mocks.from.getMockImplementation()) return mocks.from
        throw new Error('db should not be called')
      },
    }
  )
  return { supabase: blocked, db: blocked, processCompletedCampaignVolunteerOutcomes: mocks.processOutcomes }
})

vi.mock('@/lib/csr-agent/campaign', () => ({
  syncAllCsrCapabilityRentalsDelhivery: vi.fn(),
  processCsrCapabilityDailyCompliance: vi.fn(),
  markCsrProjectCompleted: vi.fn(),
}))

vi.mock('@/lib/embeddings', () => ({
  backfillServiceOfferEmbeddings: vi.fn(),
}))

function buildRequest(method: 'GET' | 'POST', secret?: string) {
  return new NextRequest('http://localhost/api/cron/daily-cleanup', {
    method,
    headers: secret ? { authorization: `Bearer ${secret}` } : {},
  })
}

beforeEach(() => {
  dbCalls.length = 0
  mocks.from.mockReset()
  mocks.processOutcomes.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe('daily cleanup cron auth', () => {
  it.each([
    ['test', undefined],
    ['production', undefined],
    ['development', 'wrong'],
    ['development', undefined],
    ['production', 'wrong'],
  ])('rejects NODE_ENV=%s with secret %s when CRON_SECRET is set', async (nodeEnv, secret) => {
    vi.stubEnv('NODE_ENV', nodeEnv)
    vi.stubEnv('CRON_SECRET', 'cron-secret')
    const res = await GET(buildRequest('GET', secret))
    expect(res.status).toBe(401)
    expect(dbCalls).toEqual([])
  })

  it.each(['test', 'production', 'staging', ''])('rejects NODE_ENV=%j without a configured CRON_SECRET', async (nodeEnv) => {
    vi.stubEnv('NODE_ENV', nodeEnv)
    vi.stubEnv('CRON_SECRET', '')
    const res = await POST(buildRequest('POST', 'anything'))
    expect(res.status).toBe(401)
    expect(dbCalls).toEqual([])
  })

  it('runs with the configured secret', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('CRON_SECRET', 'cron-secret')
    const res = await GET(buildRequest('GET', 'cron-secret'))
    expect(res.status).not.toBe(401)
    expect(dbCalls.length).toBeGreaterThan(0)
  })

  it('runs without a secret only in development', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('CRON_SECRET', '')
    const res = await GET(buildRequest('GET'))
    expect(res.status).not.toBe(401)
    expect(dbCalls.length).toBeGreaterThan(0)
  })
})

it('retries completed campaigns with pending attendance outcomes on the next cleanup run', async () => {
  vi.stubEnv('CRON_SECRET', 'cron-secret')
  const previousUpdatedAt = '2026-12-01T12:00:00.000Z'
  const pendingFilter = 'impact_metrics->>volunteer_attendance_outcomes'
  let impactMetrics = { volunteer_attendance_outcomes: 'pending', completed_at: previousUpdatedAt }
  const fake = createSupabaseFake((query) => {
    if (query.table !== 'campaigns') return undefined
    const filters = eqsOf(query)
    if (filters.status !== 'completed' || filters[pendingFilter] !== 'pending'
      || impactMetrics.volunteer_attendance_outcomes !== 'pending') return undefined
    if (query.op === 'update') {
      expect(filters.updated_at).toBe(previousUpdatedAt)
      expect(filters.id).toBe('campaign-1')
      impactMetrics = (query.payload as { impact_metrics: typeof impactMetrics }).impact_metrics
      return undefined
    }
    return filters.id === 'campaign-1'
      ? { data: { impact_metrics: impactMetrics, updated_at: previousUpdatedAt } }
      : { data: [{ id: 'campaign-1' }] }
  })
  mocks.from.mockImplementation(fake.from)
  mocks.processOutcomes
    .mockRejectedValueOnce(new Error('Attendance read failed'))
    .mockResolvedValueOnce({ summary: { status: 'completed' } })

  const request = () => GET(buildRequest('GET', 'cron-secret'))
  expect((await request()).status).toBe(200)
  expect(fake.find('campaigns', 'update')).toHaveLength(0)
  expect(impactMetrics.volunteer_attendance_outcomes).toBe('pending')

  expect((await request()).status).toBe(200)
  expect(impactMetrics).toEqual({ volunteer_attendance_outcomes: 'processed', completed_at: previousUpdatedAt })

  expect((await request()).status).toBe(200)
  expect(mocks.processOutcomes.mock.calls).toEqual([['campaign-1'], ['campaign-1']])
})
