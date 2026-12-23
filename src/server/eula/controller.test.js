import { addMonths } from 'date-fns'
import { config } from '../../config/config.js'
import { createServer } from '../server.js'
import { mockAuthCredentials } from '../common/test-helpers/auth.js'
import { parseHtml } from '../../../test-helpers/parse-html.js'

const cookieName = config.get('eula.cookieName')
const acceptedCookie = `${cookieName}=accepted`
const defaultEulaUrl = config.get('eula.url')
const errorMessage = 'Confirm that you accept the licence terms to continue'

describe('EULA acceptance', () => {
  let server
  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })
  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  const get = (url, cookie = '') => server.inject({ url, auth: mockAuthCredentials, headers: { cookie } })
  async function submit (payload, url = '/eula') {
    const page = await get(url)
    const document = parseHtml(page.payload)
    return server.inject({
      method: 'POST',
      url: '/eula',
      auth: mockAuthCredentials,
      headers: { cookie: page.headers['set-cookie'].map(value => value.split(';')[0]).join('; ') },
      payload: { crumb: document.querySelector('input[name="crumb"]').value, returnUrl: document.querySelector('input[name="returnUrl"]').value, ...payload }
    })
  }

  test.each(['/', '/?q=water'])('requires acceptance for %s', async (url) => {
    const response = await get(url)
    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe(`/eula?returnUrl=${encodeURIComponent(url)}`)
    expect(response.headers['cache-control']).toContain('no-store')
  })

  test.each(['false', 'true', 'rejected', ''])('does not accept an invalid cookie value: %s', async (value) => {
    expect((await get('/', `${cookieName}=${value}`)).headers.location).toBe('/eula?returnUrl=%2F')
  })

  test('accepted users reach the map and can revisit the EULA', async () => {
    const response = await get('/', acceptedCookie)
    expect(response.statusCode).toBe(200)
    const policy = await get('/cookies', acceptedCookie)
    expect(parseHtml(policy.payload).querySelector('footer a[href="/eula"]').textContent).toBe('End User Licence Agreement')
    const page = await get('/eula', acceptedCookie)
    expect(page.statusCode).toBe(200)
    expect(parseHtml(page.payload).querySelectorAll('input[name="acceptEula"]:checked')).toHaveLength(1)
  })

  test('migrates existing viewer acceptance to atlas_eula', async () => {
    const response = await get('/', 'atlas_viewer_eula=accepted')
    expect(response.statusCode).toBe(200)
    expect(response.headers['set-cookie']).toContainEqual(expect.stringMatching(/^atlas_eula=accepted;/))
    expect(response.headers['set-cookie']).toContainEqual(expect.stringMatching(/^atlas_viewer_eula=.*Max-Age=0/))
    const policy = await get('/cookies', acceptedCookie)
    expect(parseHtml(policy.payload).querySelector('main td').textContent.trim()).toBe('atlas_eula')
  })

  test.each(['', `${cookieName}=false`, `${cookieName}=true`, `${cookieName}=rejected`])('leaves the checkbox unchecked without saved acceptance: %s', async cookie => {
    const page = await get('/eula', cookie)
    expect(page.statusCode).toBe(200)
    expect(parseHtml(page.payload).querySelectorAll('input[name="acceptEula"]:checked')).toHaveLength(0)
  })

  test('renders the supplied content and configured full licence link', async () => {
    config.set('eula.url', 'https://example.com/licence')
    try {
      const page = await get('/eula')
      const document = parseHtml(page.payload)
      expect(document.querySelector('h1 .govuk-caption-l').textContent).toBe('ATLAS - Viewer')
      expect(document.querySelector('h1').textContent).toContain('Before you continue')
      expect([...document.querySelectorAll('main li')].map((item) => item.textContent)).toEqual([
        'not to share your account', 'to use data only for approved Defra business purposes',
        'to comply with data licence restrictions', 'not to redistribute restricted datasets'
      ])
      const licenceLink = document.querySelector('a[href="https://example.com/licence"]')
      expect(licenceLink.getAttribute('target')).toBe('_blank')
      expect(licenceLink.getAttribute('rel')).toContain('noopener')
    } finally {
      config.set('eula.url', defaultEulaUrl)
    }
  })

  test.each([{}, { acceptEula: 'false' }, { acceptEula: ['accepted', 'false'] }])('requires the checkbox for %j', async payload => {
    const response = await submit(payload)
    expect(response.statusCode).toBe(400)
    const document = parseHtml(response.payload)
    expect(document.querySelector('.govuk-error-summary a').textContent).toBe(errorMessage)
    expect(document.querySelector('#acceptEula-error').textContent).toContain(errorMessage)
    expect(document.querySelector('title').textContent).toContain('Error: Before you continue')
    expect((response.headers['set-cookie'] ?? []).join(';')).not.toContain(acceptedCookie)
  })

  test.each([12, 3, 1])('persists acceptance for %s calendar months and redirects to Home', async months => {
    config.set('eula.expiryMonths', months)
    const now = new Date()
    try {
      const response = await submit({ acceptEula: 'accepted' })
      expect(response.statusCode).toBe(302)
      expect(response.headers.location).toBe('/')
      const cookie = response.headers['set-cookie'].find(value => value.startsWith(`${cookieName}=`))
      expect(cookie).toContain(acceptedCookie)
      expect(cookie).toContain('HttpOnly')
      expect(cookie).toContain('SameSite=Lax')
      expect(cookie).toContain('Path=/')
      const maxAge = Number(cookie.match(/Max-Age=(\d+)/)[1])
      expect(Math.abs(maxAge - (addMonths(now, months).getTime() - now.getTime()) / 1000)).toBeLessThan(2)
      expect((await get(response.headers.location, cookie.split(';')[0])).statusCode).toBe(200)
      const policy = await get('/cookies')
      expect(policy.payload).toContain(`${months} month${months === 1 ? '' : 's'}`)
      expect(policy.payload).toContain(cookieName)
    } finally {
      config.set('eula.expiryMonths', 12)
    }
  })

  test.each(['/?q=water&sort=titleAsc'])('returns to the original destination %s after acceptance', async url => {
    const redirect = await get(url)
    const response = await submit({ acceptEula: 'accepted' }, redirect.headers.location)
    expect(response.headers.location).toBe(url)
  })

  test('preserves the destination after a validation error', async () => {
    const url = '/?q=water&sort=titleAsc'
    const response = await submit({}, `/eula?returnUrl=${encodeURIComponent(url)}`)
    expect(response.statusCode).toBe(400)
    expect(parseHtml(response.payload).querySelector('input[name="returnUrl"]').value).toBe(url)
  })

  test.each(['https://evil.com', '//evil.com', '/.//evil.com', '/\\evil.com'])('rejects unsafe return URL %s on both GET and POST', async returnUrl => {
    const page = await get(`/eula?returnUrl=${encodeURIComponent(returnUrl)}`)
    expect(parseHtml(page.payload).querySelector('input[name="returnUrl"]').value).toBe('/')
    const response = await submit({ acceptEula: 'accepted', returnUrl })
    expect(response.headers.location).toBe('/')
  })

  test('rejects acceptance without a CSRF token', async () => {
    const response = await server.inject({ method: 'POST', url: '/eula', auth: mockAuthCredentials, payload: { acceptEula: 'accepted' } })
    expect(response.statusCode).toBe(403)
    expect(response.headers['set-cookie']?.join(';') ?? '').not.toContain(acceptedCookie)
  })

  test.each(['/cookies', '/privacy', '/accessibility-statement', '/health'])('keeps %s accessible before acceptance', async url => {
    expect((await get(url)).statusCode).toBe(200)
  })

  test('keeps static assets accessible before acceptance', async () => {
    expect((await get('/favicon.ico')).statusCode).toBe(204)
  })

  test('responds to data requests with a JSON error before acceptance', async () => {
    const response = await get('/api/datasets')
    expect(response.statusCode).toBe(403)
    expect(response.headers['content-type']).toContain('application/json')
  })

  test('still requires sign-in', async () => {
    const response = await server.inject('/eula')
    expect(response.headers.location).toContain('/auth/login')
  })
})
