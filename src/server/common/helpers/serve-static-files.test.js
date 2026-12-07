import path from 'node:path'
import hapi from '@hapi/hapi'
import inert from '@hapi/inert'
import { config } from '../../../config/config.js'
import { createServer } from '../../server.js'
import { statusCodes } from '../constants/status-codes.js'
import { serveStaticFiles } from './serve-static-files.js'

describe('#serveStaticFiles', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test('Should serve favicon as expected', async () => {
    const { statusCode } = await server.inject({
      method: 'GET',
      url: '/favicon.ico'
    })

    expect(statusCode).toBe(statusCodes.noContent)
  })

  test('Should serve assets as expected', async () => {
    const { statusCode } = await server.inject({
      method: 'GET',
      url: '/public/assets/images/govuk-crest.svg'
    })

    expect(statusCode).toBe(statusCodes.ok)
  })

  test('does not cache generated assets in development', async () => {
    const staticServer = hapi.server({
      routes: { files: { relativeTo: path.join(config.get('root'), '.public') } }
    })
    const isDevelopment = config.get('isDevelopment')
    try {
      config.set('isDevelopment', true)
      await staticServer.register([inert, serveStaticFiles])
    } finally {
      config.set('isDevelopment', isDevelopment)
    }

    try {
      const { statusCode, headers } = await staticServer.inject('/public/assets/images/govuk-crest.svg')
      expect(statusCode).toBe(statusCodes.ok)
      expect(headers['cache-control']).toBe('no-store')
    } finally {
      await staticServer.stop()
    }
  })
})
