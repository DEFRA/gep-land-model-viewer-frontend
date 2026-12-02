import Crumb from '@hapi/crumb'
import { config } from '../../../config/config.js'

export const csrf = {
  plugin: Crumb,
  options: {
    // Generate tokens on pages with the banner; validate cookie preferences and EULA acceptance.
    skip: (request) => request.path.startsWith(config.get('assetPath')) ||
      (request.method !== 'get' && !['/cookies', '/eula'].includes(request.path)),
    cookieOptions: {
      isSecure: config.get('isProduction')
    }
  }
}
