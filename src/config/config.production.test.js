import { describe, test, expect, vi, beforeAll, afterAll } from 'vitest'

describe('config in production mode', () => {
  let originalNodeEnv

  beforeAll(() => {
    originalNodeEnv = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    vi.resetModules()
  })

  afterAll(() => {
    process.env.NODE_ENV = originalNodeEnv
    vi.resetModules()
  })

  test('uses production defaults', async () => {
    const { config } = await import('./config.js')

    expect(config.get('log.format')).toBe('ecs')
    expect(config.get('session.cache.engine')).toBe('redis')
    expect(config.get('isSecureContextEnabled')).toBe(true)
    expect(config.get('log.redact')).toContain('req.headers.authorization')
    expect(config.get('map.center')).toEqual({ easting: 436374, northing: 296143 })
    expect(config.get('map.zoom')).toBe(2)
    expect(config.get('map.landSummaryLoadingDelayMs')).toBe(1000)
  })

  test('reads the Land Summary overlay delay from the environment', async () => {
    vi.stubEnv('LAND_SUMMARY_LOADING_DELAY_MS', '0')
    vi.resetModules()

    try {
      const { config } = await import('./config.js')
      expect(config.get('map.landSummaryLoadingDelayMs')).toBe(0)
    } finally {
      vi.unstubAllEnvs()
    }
  })
})
