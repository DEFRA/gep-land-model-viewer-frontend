import { runInNewContext } from 'node:vm'
import { config } from '../../config/config.js'
import { injectWithAcceptedEula, mockAuthCredentials } from '../common/test-helpers/auth.js'
import { parseHtml } from '../../../test-helpers/parse-html.js'

const cookieName = config.get('cookieConsent.name')
const policy = (analytics, confirmed = true) => `${cookieName}=${Buffer.from(JSON.stringify({ essential: true, confirmed, analytics })).toString('base64')}`
const cookieHeader = (response) => response.headers['set-cookie'].map((value) => value.split(';')[0]).join('; ')

function readPolicy (response) {
  const value = response.headers['set-cookie'].find((cookie) => cookie.startsWith(`${cookieName}=`)).split(';')[0].slice(cookieName.length + 1)
  return JSON.parse(Buffer.from(value, 'base64').toString())
}

describe('cookie consent integration', () => {
  let server
  beforeAll(async () => {
    vi.stubEnv('GOOGLE_TAG_MANAGER_KEY', 'GTM-TEST123')
    vi.resetModules()
    const { createServer } = await import('../server.js')
    server = await createServer()
    await server.initialize()
  })
  afterAll(async () => {
    await server.stop({ timeout: 0 })
    vi.unstubAllEnvs()
  })

  async function submit (payload, extraCookies = '') {
    const page = await injectWithAcceptedEula(server, { url: '/cookies', auth: mockAuthCredentials })
    const document = parseHtml(page.payload)
    return injectWithAcceptedEula(server, {
      method: 'POST',
      url: '/cookies',
      auth: mockAuthCredentials,
      headers: { cookie: cookieHeader(page) + extraCookies },
      payload: { crumb: document.querySelector('input[name="crumb"]').value, ...payload }
    })
  }

  test('first visit sets a default policy and shows the banner without GTM', async () => {
    const response = await injectWithAcceptedEula(server, { url: '/', auth: mockAuthCredentials })
    expect(response.statusCode).toBe(200)
    expect(readPolicy(response)).toEqual({ essential: true, confirmed: false, analytics: false })
    const document = parseHtml(response.payload)
    expect(document.querySelectorAll('.js-cookies-container')).toHaveLength(1)
    expect(document.querySelector('.js-cookies-container').getAttribute('data-crumb')).toBeTruthy()
    expect(document.querySelector('input[name="returnUrl"]').value).toBe('/')
    expect([...document.querySelectorAll('script')].some((script) => script.textContent.includes('gtm.start'))).toBe(false)
    expect(document.querySelectorAll('iframe')).toHaveLength(0)
  })

  test.each([true, false])('async choice %s is persisted by the server', async (analytics) => {
    const response = await submit({ analytics, async: true })
    expect(response.statusCode).toBe(200)
    expect(response.result).toEqual({ message: 'success' })
    expect(readPolicy(response)).toEqual({ essential: true, confirmed: true, analytics })
    const cookie = response.headers['set-cookie'].find((value) => value.startsWith(`${cookieName}=`))
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Lax')
    expect(cookie).toContain('Max-Age=31536000')
    expect(cookie).toContain('Path=/')
  })

  test('native banner form returns to the original URL with its query intact', async () => {
    const page = await injectWithAcceptedEula(server, { url: '/?q=water&sort=titleAsc', auth: mockAuthCredentials })
    expect(parseHtml(page.payload).querySelector('input[name="returnUrl"]').value).toBe('/?q=water&sort=titleAsc')
    const response = await submit({ analytics: 'true', async: 'false', returnUrl: '/?q=water&sort=titleAsc' })
    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe('/?q=water&sort=titleAsc')
    expect(readPolicy(response).analytics).toBe(true)
  })

  test.each(['https://evil.com', '//evil.com', '/.//evil.com', '/\\evil.com'])('rejects unsafe return URL %s', async (returnUrl) => {
    const response = await submit({ analytics: false, returnUrl })
    expect(response.headers.location).toBe('/')
  })

  test('preference form redirects to the saved message', async () => {
    const response = await submit({ analytics: 'false', async: 'false' })
    expect(response.headers.location).toBe('/cookies?saved=true')
    const page = await injectWithAcceptedEula(server, { url: response.headers.location, auth: mockAuthCredentials, headers: { cookie: cookieHeader(response) } })
    expect(page.payload).toContain('Your cookie settings were saved')
  })

  test.each(['/', '/cookies'])('accepted consent loads GTM with a CSP nonce on %s', async (url) => {
    const response = await injectWithAcceptedEula(server, { url, auth: mockAuthCredentials, headers: { cookie: policy(true) } })
    const document = parseHtml(response.payload)
    const scripts = [...document.querySelectorAll('script')].filter((script) => script.textContent.includes('gtm.start'))
    expect(scripts).toHaveLength(1)
    const [script] = scripts
    expect(script.textContent).toContain('GTM-TEST123')
    expect(response.headers['content-security-policy']).toContain(`'nonce-${script.getAttribute('nonce')}'`)
    expect(document.querySelector('noscript').innerHTML).toContain('https://www.googletagmanager.com/ns.html?id=GTM-TEST123')
    expect(document.querySelectorAll('.js-cookies-container')).toHaveLength(0)
    expect(response.headers['cache-control']).toContain('no-store')
  })

  test('rejected consent omits GTM and expires all analytics cookie families', async () => {
    const analyticsCookies = '; _ga=a; _ga_ABC=b; _gid=c; _gat=d; _gat_ABC=e; _dc_gtm_ABC=f; unrelated=keep'
    const response = await submit({ analytics: false, async: true }, analyticsCookies)
    const expired = response.headers['set-cookie'].filter((value) => value.includes('Max-Age=0'))
    expect(expired).toHaveLength(6)
    expect(expired.join(';')).not.toContain('unrelated')
    const page = await injectWithAcceptedEula(server, { url: '/', auth: mockAuthCredentials, headers: { cookie: policy(false) + analyticsCookies } })
    expect(page.payload).not.toContain('gtm.start')
    expect(page.headers['set-cookie'].filter((value) => value.includes('Max-Age=0'))).toHaveLength(6)
  })

  test('unconfirmed visits do not remove shared analytics cookies server-side', async () => {
    const response = await injectWithAcceptedEula(server, { url: '/', auth: mockAuthCredentials, headers: { cookie: '_ga=shared' } })
    expect(response.headers['set-cookie'].join(';')).not.toContain('_ga=')
  })

  test('unconfirmed analytics preference loads GTM with consent denied by default', async () => {
    const response = await injectWithAcceptedEula(server, { url: '/', auth: mockAuthCredentials, headers: { cookie: policy(true, false) } })
    expect(response.payload).toContain('gtm.start')
    expect(response.payload).toContain("analytics_storage: 'denied'")
    expect(response.payload).not.toContain("gtag('consent', 'update'")
    expect(parseHtml(response.payload).querySelectorAll('.js-cookies-container')).toHaveLength(1)
  })

  test('shared legacy cookies do not grant consent for this service', async () => {
    const legacy = `defra_cookies_policy=${encodeURIComponent(JSON.stringify({ analytics: true }))}; defra_cookies_policy_set=true`
    const response = await injectWithAcceptedEula(server, { url: '/', auth: mockAuthCredentials, headers: { cookie: legacy } })
    expect(response.payload).not.toContain('gtm.start')
    expect(readPolicy(response).confirmed).toBe(false)
    expect(parseHtml(response.payload).querySelectorAll('.js-cookies-container')).toHaveLength(1)
  })

  test.each([true, false])('migrates the previous viewer cookie with analytics set to %s', async (analytics) => {
    const legacyPolicy = policy(analytics).replace(cookieName, 'gep-land-model-viewer-frontend_policy')
    const response = await injectWithAcceptedEula(server, {
      url: '/cookies',
      auth: mockAuthCredentials,
      headers: { cookie: legacyPolicy }
    })

    expect(readPolicy(response)).toEqual({ essential: true, confirmed: true, analytics })
    expect(response.headers['set-cookie']).toContainEqual(expect.stringMatching(/^gep-land-model-viewer-frontend_policy=.*Max-Age=0/))
    expect(parseHtml(response.payload).querySelector('input[name="analytics"]:checked').value).toBe(String(analytics))
  })

  test.each(['bad-json', Buffer.from('null').toString('base64'), Buffer.from('{"analytics":"true"}').toString('base64')])('invalid policy resets consent safely: %s', async (value) => {
    const response = await injectWithAcceptedEula(server, { url: '/', auth: mockAuthCredentials, headers: { cookie: `${cookieName}=${value}` } })
    expect(response.statusCode).toBe(200)
    expect(response.payload).not.toContain('gtm.start')
    expect(readPolicy(response).confirmed).toBe(false)
  })

  test('cookie page renders the preference and hides the banner', async () => {
    const response = await injectWithAcceptedEula(server, { url: '/cookies', auth: mockAuthCredentials, headers: { cookie: policy(true) } })
    const document = parseHtml(response.payload)
    expect(document.querySelector('input[name="analytics"]:checked').value).toBe('true')
    expect(document.querySelectorAll('.js-cookies-container')).toHaveLength(0)
    expect(response.payload).toContain(cookieName)
    const policyRow = [...document.querySelectorAll('tr')].find((row) => row.querySelector('td')?.textContent.trim() === cookieName)
    expect(policyRow.querySelector('td:last-child').textContent.trim()).toBe('12 months')
    expect(response.payload).not.toContain('Your cookie settings were saved')
  })

  test.each([undefined, false, true])('queues consent defaults before GTM for analytics preference %s', async (analytics) => {
    const response = await injectWithAcceptedEula(server, {
      url: '/',
      auth: mockAuthCredentials,
      headers: analytics === undefined ? {} : { cookie: policy(analytics) }
    })
    const document = parseHtml(response.payload)
    const consentScripts = [...document.querySelectorAll('script')].filter((script) => script.textContent.includes("gtag('consent', 'default'"))
    expect(consentScripts).toHaveLength(1)
    const [consent] = consentScripts
    expect(response.headers['content-security-policy']).toContain(`'nonce-${consent.getAttribute('nonce')}'`)
    const sandbox = { window: {} }
    sandbox.window = sandbox
    runInNewContext(consent.textContent, sandbox)
    const commands = sandbox.dataLayer.map((args) => Array.from(args))
    const denied = {
      analytics_storage: 'denied',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied'
    }
    expect(commands[0]).toEqual(['consent', 'default', denied])
    if (analytics) {
      expect(commands[1]).toEqual(['consent', 'update', { ...denied, analytics_storage: 'granted' }])
      expect(response.payload.indexOf("gtag('consent', 'default'")).toBeLessThan(response.payload.indexOf('gtm.start'))
    } else {
      expect(commands).toHaveLength(1)
      expect(response.payload).not.toContain('gtm.start')
    }
  })

  test('CSRF token is required', async () => {
    const response = await injectWithAcceptedEula(server, { method: 'POST', url: '/cookies', auth: mockAuthCredentials, payload: { analytics: true, async: true } })
    expect(response.statusCode).toBe(403)
  })

  test.each([{}, { analytics: 'yes' }, { analytics: true, async: 'invalid' }])('invalid payload cannot save consent: %j', async (payload) => {
    const response = await submit(payload)
    expect(response.statusCode).toBe(400)
  })
})
