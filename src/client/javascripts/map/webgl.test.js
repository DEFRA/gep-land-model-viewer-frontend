import { beforeEach, expect, test, vi } from 'vitest'
import { getSupportedExtensions } from 'ol/webgl.js'

vi.mock('ol/webgl.js', () => ({ getSupportedExtensions: vi.fn() }))

beforeEach(() => {
  vi.resetModules()
})

test.each([
  { extensions: [], expected: true },
  { extensions: null, expected: false }
])('caches WebGL support when OpenLayers returns $extensions', async ({ extensions, expected }) => {
  getSupportedExtensions.mockReturnValue(extensions)
  const { supportsWebGL } = await import('./webgl.js')

  expect(supportsWebGL()).toBe(expected)
  expect(supportsWebGL()).toBe(expected)
  expect(getSupportedExtensions).toHaveBeenCalledOnce()
})
