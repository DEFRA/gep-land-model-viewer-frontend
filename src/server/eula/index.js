import { eulaGetController, eulaPostController } from './controller.js'

export const eula = {
  plugin: {
    name: 'eula',
    register (server) {
      server.route([
        { method: 'GET', path: '/eula', ...eulaGetController },
        { method: 'POST', path: '/eula', ...eulaPostController }
      ])
    }
  }
}
