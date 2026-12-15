// @vitest-environment jsdom
import { vi, describe, test, expect, afterEach } from 'vitest'

vi.mock('@defra/interactive-map', () => {
  const handlers = {}
  const MockInteractiveMap = Object.assign(vi.fn().mockImplementation(function () {
    this.on = vi.fn((event, handler) => { handlers[event] = handler })
    this._handlers = handlers
  }), { _handlers: handlers })
  return {
    default: MockInteractiveMap,
    EVENTS: { MAP_READY: 'map:ready' }
  }
})

vi.mock('@defra/interactive-map/providers/openlayers', () => ({
  default: vi.fn(() => ({ provider: 'openlayers' }))
}))

vi.mock('@defra/interactive-map/plugins/map-styles', () => ({
  default: vi.fn(() => ({ id: 'mapStyles' }))
}))

vi.mock('@defra/interactive-map/plugins/search', () => ({
  default: vi.fn(() => ({ id: 'search' }))
}))

vi.mock('@defra/interactive-map/plugins/draw', () => ({
  default: vi.fn(() => ({ id: 'draw' }))
}))

vi.mock('./config/map-styles.js', () => ({
  mapStyles: [{ id: 'outdoor', label: 'Outdoor', url: '/style.json' }]
}))

describe('map entry point', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  // The entry point runs on first import, so its call is asserted in one test:
  // clearAllMocks between tests would drop it and the module is cached.
  test('creates the map with the OpenLayers provider and every plugin', { timeout: 15000 }, async () => {
    document.body.innerHTML = `
      <main data-style-nonce="test-style-nonce" data-guidance-url="https://guidance.example.test/" data-satisfaction-survey-url="https://survey.example.test/" data-map-center="436374,296143" data-map-zoom="2" data-features-min-zoom="11" data-land-summary-loading-delay-ms="1500">
        <div id="land-map"></div>
      </main>
    `
    const InteractiveMap = (await import('@defra/interactive-map')).default
    const createOpenLayersProvider = (await import('@defra/interactive-map/providers/openlayers')).default
    const mapStylesPlugin = (await import('@defra/interactive-map/plugins/map-styles')).default
    const searchPlugin = (await import('@defra/interactive-map/plugins/search')).default

    await import('./index.js')

    expect(createOpenLayersProvider).toHaveBeenCalledWith({ zoomAlignment: 'uk' })
    expect(searchPlugin).toHaveBeenCalledWith(expect.objectContaining({
      osNamesURL: '/os/names/find?query={query}'
    }))
    expect(mapStylesPlugin).toHaveBeenCalled()

    const [id, options] = InteractiveMap.mock.calls[0]
    expect(id).toBe('land-map')
    expect(options).toMatchObject({
      mapProvider: { provider: 'openlayers' },
      mapStyle: { id: 'outdoor', label: 'Outdoor', url: '/style.json' },
      center: [436374, 296143],
      zoom: 2,
      minZoom: 0,
      maxZoom: 13,
      enableMapControls: true
    })
    expect(options.plugins.map(plugin => plugin.id)).toEqual([
      'search',
      'mapStyles',
      'gepLayers',
      'interact',
      'draw',
      'gepNorthIndicator',
      'gepInfoLinks',
      'scaleBar'
    ])
    const layersPlugin = options.plugins.find(plugin => plugin.id === 'gepLayers')
    const interactPlugin = options.plugins.find(plugin => plugin.id === 'interact')
    const controls = interactPlugin.manifest.buttons.find(button => button.id === 'mapControls')
    const area = (await layersPlugin.load()).buttons.find(button => button.id === 'gepSelectArea')
    expect(controls).toMatchObject({ label: 'Map controls', iconId: 'move' })
    for (const breakpoint of ['mobile', 'tablet', 'desktop']) {
      expect(controls[breakpoint].slot).toBe(area[breakpoint].slot)
      expect(controls[breakpoint].order).toBeGreaterThan(area[breakpoint].order)
    }
    expect(layersPlugin.styleNonce).toBe('test-style-nonce')
    expect(layersPlugin.featuresMinZoom).toBe(11)
    expect(layersPlugin.summaryLoadingDelayMs).toBe(1500)
    expect(layersPlugin.infoPanel).toBeUndefined()
    expect(options.plugins.find(plugin => plugin.id === 'gepInfoLinks')).toMatchObject({
      guidanceUrl: 'https://guidance.example.test/',
      satisfactionSurveyUrl: 'https://survey.example.test/'
    })
  })

  test('constrains resolution and restores double-click zoom once the map is ready', async () => {
    const InteractiveMap = (await import('@defra/interactive-map')).default

    await import('./index.js')

    const readyHandler = InteractiveMap._handlers['map:ready']
    expect(readyHandler).toBeDefined()

    const DoubleClickZoom = (await import('ol/interaction/DoubleClickZoom.js')).default
    const setConstrainResolution = vi.fn()
    const olMap = {
      getView: vi.fn(() => ({ setProperties: vi.fn(), setConstrainResolution })),
      addInteraction: vi.fn()
    }
    await readyHandler({ map: olMap })

    expect(setConstrainResolution).toHaveBeenCalledWith(true)
    expect(olMap.addInteraction).toHaveBeenCalledWith(expect.any(DoubleClickZoom))
  })

  test('leaves data attribute options unset when the map element is missing', async () => {
    vi.resetModules()
    document.body.innerHTML = ''
    const InteractiveMap = (await import('@defra/interactive-map')).default

    await import('./index.js')

    const [, options] = InteractiveMap.mock.calls[0]
    expect(options.center).toBeUndefined()
    expect(options.plugins.find(plugin => plugin.id === 'gepInfoLinks').guidanceUrl).toBeUndefined()
  })
})
