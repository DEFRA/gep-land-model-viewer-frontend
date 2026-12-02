import { config } from '../../../config/config.js'
import { statusCodes } from '../constants/status-codes.js'

const exemptPaths = new Set([
  '/eula', '/cookies', '/privacy', '/accessibility-statement', '/health', '/favicon.ico'
])

export const eulaGate = {
  plugin: {
    name: 'eula-gate',
    register (server) {
      server.state(config.get('eula.cookieName'), {
        encoding: 'none',
        isHttpOnly: true,
        isSecure: config.get('isProduction'),
        isSameSite: 'Lax',
        path: '/',
        clearInvalid: true,
        ignoreErrors: true
      })

      server.ext('onPostAuth', (request, h) => {
        const assetPath = config.get('assetPath')
        if (!request.auth.isAuthenticated || exemptPaths.has(request.path) ||
          request.path.startsWith('/auth/') ||
          request.path.startsWith(`${assetPath}/`) ||
          request.state[config.get('eula.cookieName')] === 'accepted') {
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
