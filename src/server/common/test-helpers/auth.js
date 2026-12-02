import { config } from '../../../config/config.js'

export const mockAuthCredentials = {
  strategy: 'session',
  credentials: {
    id: '00000000-0000-0000-0000-000000000000',
    displayName: 'Test User',
    email: 'test@example.com',
    isAuthenticated: true,
    accessToken: 'mock-token',
    refreshToken: 'mock-refresh-token',
    expiresIn: 4886000,
    expiresAt: '2099-01-01T00:00:00.000Z'
  }
}

export function injectWithAcceptedEula (server, options) {
  return server.inject({
    ...options,
    headers: {
      ...options.headers,
      cookie: [`${config.get('eula.cookieName')}=accepted`, options.headers?.cookie].filter(Boolean).join('; ')
    }
  })
}
