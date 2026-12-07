import { createServer } from '../server.js'
import { statusCodes } from '../common/constants/status-codes.js'
import { injectWithAcceptedEula, mockAuthCredentials } from '../common/test-helpers/auth.js'
import { config } from '../../config/config.js'

describe('#mapController', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test('renders the map page', async () => {
    const { result, statusCode } = await injectWithAcceptedEula(server, {
      method: 'GET',
      url: '/',
      auth: mockAuthCredentials
    })

    expect(statusCode).toBe(statusCodes.ok)
    expect(result).toEqual(expect.stringContaining('Map |'))
    expect(result).toEqual(expect.stringContaining('id="land-map"'))
    expect(result).toEqual(expect.stringContaining(`data-find-geo-data-url="${config.get('findGeoDataUrl')}"`))
    expect(result).toEqual(expect.stringContaining(`data-guidance-url="${config.get('guidanceUrl')}"`))
    expect(result).toEqual(expect.stringContaining(`data-map-center="${config.get('map.center.easting')},${config.get('map.center.northing')}"`))
    expect(result).toEqual(expect.stringContaining(`data-map-zoom="${config.get('map.zoom')}"`))
    expect(result).toEqual(expect.stringContaining(`data-features-min-zoom="${config.get('map.featuresMinZoom')}"`))
    expect(result).toEqual(expect.stringContaining(`data-land-summary-loading-delay-ms="${config.get('map.landSummaryLoadingDelayMs')}"`))
    expect(result).not.toEqual(expect.stringContaining('data-satisfaction-survey-url'))
  })

  test('renders the satisfaction survey URL when it is set', async () => {
    const originalUrl = config.get('satisfactionSurveyUrl')
    config.set('satisfactionSurveyUrl', 'https://survey.example.test/')

    try {
      const { result } = await injectWithAcceptedEula(server, { method: 'GET', url: '/', auth: mockAuthCredentials })

      expect(result).toEqual(expect.stringContaining('data-satisfaction-survey-url="https://survey.example.test/"'))
    } finally {
      config.set('satisfactionSurveyUrl', originalUrl)
    }
  })

  test('applies map CSP for dataset hosts, blob workers and runtime styles', async () => {
    const mapResp = await injectWithAcceptedEula(server, { method: 'GET', url: '/', auth: mockAuthCredentials })
    const mapCsp = mapResp.headers['content-security-policy']
    const styleNonce = mapResp.result.match(/<main[^>]+data-style-nonce="([^"]+)"/)?.[1]
    const styleSource = mapCsp.split(';').find(directive => directive.trim().startsWith('style-src '))
    expect(mapCsp).toContain('https://environment.data.gov.uk')
    expect(mapCsp).toContain('blob:')
    expect(styleSource).toContain(`'nonce-${styleNonce}'`)

    const cookiesResp = await injectWithAcceptedEula(server, { method: 'GET', url: '/cookies', auth: mockAuthCredentials })
    const cookiesCsp = cookiesResp.headers['content-security-policy']
    expect(cookiesCsp).not.toContain('https://environment.data.gov.uk')
  })
})
