import { addMonths } from 'date-fns'
import { config } from '../../../config/config.js'
import { statusCodes } from '../constants/status-codes.js'

const exemptPaths = new Set([
  '/eula', '/cookies', '/privacy', '/accessibility-statement', '/health', '/favicon.ico'
])

const legacyCookieName = 'atlas_viewer_eula'

export function saveEulaAcceptance (h) {
  const now = new Date()
  const ttl = addMonths(now, config.get('eula.expiryMonths')).getTime() - now.getTime()
  h.state(config.get('eula.cookieName'), 'accepted', { ttl })
}

export function hasAcceptedEula (request, h) {
  const current = request.state[config.get('eula.cookieName')]
  const legacy = request.state[legacyCookieName]

  if (legacy !== undefined) {
    h.unstate(legacyCookieName)
    if (current === undefined && legacy === 'accepted') {
      saveEulaAcceptance(h)
      return true
    }
  }

  return current === 'accepted'
}

export const eulaGate = {
  plugin: {
    name: 'eula-gate',
    register (server) {
      const cookieOptions = {
        encoding: 'none',
        isHttpOnly: true,
        isSecure: config.get('isProduction'),
        isSameSite: 'Lax',
        path: '/',
        clearInvalid: true,
        ignoreErrors: true
      }
      server.state(config.get('eula.cookieName'), cookieOptions)
      server.state(legacyCookieName, cookieOptions)

      server.ext('onPostAuth', (request, h) => {
        const assetPath = config.get('assetPath')
        if (!request.auth.isAuthenticated || exemptPaths.has(request.path) ||
          request.path.startsWith('/auth/') ||
          request.path.startsWith(`${assetPath}/`) ||
          hasAcceptedEula(request, h)) {
          return h.continue
        }

        if (request.path.startsWith('/api/') || request.route.settings.tags?.includes('api') ||
          request.headers.accept?.includes('application/json') ||
          !['get', 'head'].includes(request.method)) {
          return h.response({
            statusCode: statusCodes.forbidden,
            error: 'Accept the End User Licence Agreement to continue'
          }).code(statusCodes.forbidden).takeover()
        }

        const returnUrl = encodeURIComponent(request.path + request.url.search)
        return h.redirect(`/eula?returnUrl=${returnUrl}`).takeover()
      })
    }
  }
}
