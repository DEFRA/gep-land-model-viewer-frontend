import { vi, describe, test, expect, beforeEach, afterEach } from 'vitest'
import { getLayerStyle } from '../layer-style.js'
import { THEMED_DATASET } from '../test-helpers/themed-dataset.js'
import cromeStyle from '../test-helpers/crop-map-of-england.json'

function stubLayer (opts) {
  const properties = opts?.properties || {}
  const listeners = new Map()
  let visible = true
  this._opts = opts
  this.get = vi.fn((key) => properties[key])
  this.changed = vi.fn()
  this.setStyle = vi.fn()
  this.setOpacity = vi.fn()
  this.getVisible = vi.fn(() => visible)
  this.isVisible = vi.fn(() => visible)
  this.getMinZoom = vi.fn(() => opts?.minZoom ?? -Infinity)
  this.on = vi.fn((type, listener) => {
    const handlers = listeners.get(type) ?? []
    handlers.push(listener)
    listeners.set(type, handlers)
  })
  this.addEventListener = this.on
  this.emit = (type, event) => {
    for (const listener of listeners.get(type) ?? []) {
      listener(event)
    }
  }
  this.setVisible = vi.fn((next) => {
    visible = next
    for (const listener of listeners.get('change:visible') ?? []) {
      listener()
    }
  })
}

vi.mock('ol/layer/WebGLVector.js', () => ({
  default: vi.fn().mockImplementation(stubLayer)
}))

vi.mock('ol/source/Vector.js', () => ({
  default: vi.fn().mockImplementation(function (opts) {
    this._opts = opts
    this.setLoader = vi.fn()
    this.on = vi.fn()
    this.un = vi.fn()
  })
}))

vi.mock('./fgb-loader.js', () => ({
  createFgbLoadController: vi.fn(() => ({
    loader: 'fgb-loader',
    retryFailedExtents: vi.fn(() => false),
    strategy: vi.fn(() => []),
    setViewExtent: vi.fn(() => Promise.resolve()),
    setStyleConfig: vi.fn(),
    isExtentLoaded: vi.fn(() => false),
    setLoadingViewport: vi.fn(),
    isViewportLoading: vi.fn(() => false)
  }))
}))

vi.mock('./cog.js', () => ({
  createCogOverviewLayer: vi.fn(async (overview, layerId, { className, styleConfig }) => {
    const layer = {}
    stubLayer.call(layer, { properties: { id: layerId }, className, styleConfig, opacity: 1 })
    return { layers: [layer], applyStyle: vi.fn(), setOpacity: vi.fn(), setDetailReady: vi.fn() }
  })
}))

const { default: WebGLVectorLayer } = await import('ol/layer/WebGLVector.js')
const { default: VectorSource } = await import('ol/source/Vector.js')
const { createFgbLoadController } = await import('./fgb-loader.js')
const { createCogOverviewLayer } = await import('./cog.js')
const { createFlatGeobufLayer } = await import('./fgb.js')

function createLayerForTest (dataset, layerId, map, layerState) {
  return createFlatGeobufLayer(dataset, layerId, map, getLayerStyle({ ...dataset, ...layerState }))
}

const MATCH_STYLE_CONFIG = {
  label: 'Habitat',
  type: 'match',
  band: 1,
  field: 'category',
  classes: [{ bandValue: 1, fieldValues: ['Bog'], label: 'Bog', fill: [194, 158, 215, 1] }]
}

function fgbDataset (source = {}) {
  return {
    id: 'test-fgb',
    label: 'Test FlatGeobuf',
    source: {
      type: 'fgb',
      url: '/land-model/vector/test.fgb',
      opacity: 0.7,
      styleConfig: { themes: [MATCH_STYLE_CONFIG] },
      ...source
    }
  }
}

function mapHarness ({ zoom = 8 } = {}) {
  const handlers = new Map()
  const frameExtent = [100, 200, 300, 400]
  const view = {
    getZoom: vi.fn(() => zoom)
  }
  const map = {
    getView: vi.fn(() => view),
    on: vi.fn((type, listener) => {
      const listeners = handlers.get(type) ?? []
      listeners.push(listener)
      handlers.set(type, listeners)
    }),
    un: vi.fn((type, listener) => {
      handlers.set(type, handlers.get(type).filter(handler => handler !== listener))
    }),
    emit: (type) => {
      for (const listener of handlers.get(type) ?? []) {
        listener({ type, frameState: { extent: frameExtent, viewHints: [0, 0] } })
      }
    }
  }

  return { map, view, frameExtent }
}

function latestLoadController () {
  return createFgbLoadController.mock.results.at(-1).value
}

describe('#createFlatGeobufLayer', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      new Uint8Array([102, 103, 98, 3, 102, 103, 98, 0]),
      { status: 206 }
    )))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  test('switches vector fields and the COG overview while retaining the data source', async () => {
    const { default: ActualWebGLVectorLayer } = await vi.importActual('ol/layer/WebGLVector.js')
    const { default: ActualVectorSource } = await vi.importActual('ol/source/Vector.js')
    WebGLVectorLayer.mockImplementationOnce(function (options) { return new ActualWebGLVectorLayer(options) })
    VectorSource.mockImplementationOnce(function (options) { return new ActualVectorSource(options) })
    const dataset = {
      ...THEMED_DATASET,
      source: { ...THEMED_DATASET.source, overview: { type: 'cog', url: '/overview' } }
    }
    const datasetLayer = await createLayerForTest(dataset, 'gep-themed', mapHarness().map)
    const detail = datasetLayer.layers.find(layer => layer.get('id') === 'gep-themed')
    const source = detail.getSource()
    const originalRenderer = detail.getRenderer()
    const setStyle = vi.spyOn(detail, 'setStyle')
    const overview = await createCogOverviewLayer.mock.results[0].value
    const county = dataset.source.styleConfig.themes[1]

    try {
      datasetLayer.applyStyle(county)
      expect(setStyle.mock.lastCall[0]['fill-color']).toEqual(['get', 'styleFill'])
      expect(latestLoadController().setStyleConfig).toHaveBeenLastCalledWith(county)
      expect(overview.applyStyle).toHaveBeenLastCalledWith(county)
      const countyRenderer = detail.getRenderer()
      expect(countyRenderer).not.toBe(originalRenderer)
      expect(detail.getSource()).toBe(source)

      const edited = getLayerStyle({
        ...dataset,
        themeBand: 2,
        styleOverridesByTheme: { 2: { classes: [{ fill: [0, 128, 0, 1] }] } }
      }).styleConfig
      datasetLayer.applyStyle(edited)
      expect(setStyle).toHaveBeenCalledOnce()
      expect(latestLoadController().setStyleConfig).toHaveBeenLastCalledWith(edited)
      expect(detail.getRenderer()).toBe(countyRenderer)
      expect(overview.applyStyle).toHaveBeenLastCalledWith(edited)

      datasetLayer.applyStyle(dataset.source.styleConfig.themes[0])
      expect(setStyle).toHaveBeenCalledTimes(2)
      expect(latestLoadController().setStyleConfig).toHaveBeenLastCalledWith(dataset.source.styleConfig.themes[0])
      expect(detail.getSource()).toBe(source)
    } finally {
      detail.dispose()
    }
  })

  test.each([0, 1, 255])('checks the version-pinned FGB and accepts patch version %s', async (patch) => {
    fetch.mockResolvedValueOnce(new Response(new Uint8Array([102, 103, 98, 3, 102, 103, 98, patch]), { status: 206 }))
    const url = '/api/datasets/11111111-1111-4111-8111-111111111111/layer/assets/data.fgb?v=release%2B1'

    const { layers } = await createLayerForTest(fgbDataset({ url }), 'gep-test-fgb', mapHarness().map)

    expect(layers).toHaveLength(1)
    expect(fetch).toHaveBeenCalledExactlyOnceWith(url, { headers: { Range: 'bytes=0-7' } })
  })

  test.each([403, 404, 500])('rejects an unavailable FGB (%s) before registering load recovery', async (status) => {
    fetch.mockResolvedValueOnce(new Response(null, { status }))
    const { map } = mapHarness()
    const dataset = fgbDataset({ overview: { type: 'cog', url: '/overview' } })

    await expect(createLayerForTest(dataset, 'gep-test-fgb', map)).rejects.toThrow(`Failed to load FlatGeobuf: ${status}`)

    expect(WebGLVectorLayer).not.toHaveBeenCalled()
    expect(createCogOverviewLayer).not.toHaveBeenCalled()
    expect(createFgbLoadController).not.toHaveBeenCalled()
    expect(map.on).not.toHaveBeenCalled()
  })

  test.each([
    ['wrong file type', [0, 0, 0, 0, 0, 0, 0, 0]],
    ['unsupported major version', [102, 103, 98, 4, 102, 103, 98, 0]],
    ['truncated signature', [102, 103, 98]],
    ['empty response', []]
  ])('rejects an FGB with %s', async (_description, bytes) => {
    fetch.mockResolvedValueOnce(new Response(new Uint8Array(bytes), { status: 206 }))
    const { map } = mapHarness()

    await expect(createLayerForTest(fgbDataset(), 'gep-test-fgb', map)).rejects.toThrow('Invalid FlatGeobuf signature')

    expect(createFgbLoadController).not.toHaveBeenCalled()
    expect(map.on).not.toHaveBeenCalled()
  })

  test('styles the layer and wires its load controller', async () => {
    const { map } = mapHarness()
    const { layers } = await createLayerForTest(fgbDataset(), 'gep-test-fgb', map)

    expect(layers).toHaveLength(1)

    const source = VectorSource.mock.instances[0]
    expect(createFgbLoadController).toHaveBeenCalledWith(source, '/land-model/vector/test.fgb', layers[0], expect.objectContaining({ field: 'category' }))
    expect(source.setLoader).toHaveBeenCalledWith(latestLoadController().loader)

    const [layerOptions] = WebGLVectorLayer.mock.calls[0]
    expect(layerOptions.properties).toEqual({ id: 'gep-test-fgb' })
    expect(layerOptions.style).toEqual({ 'fill-color': ['get', 'styleFill'] })
    expect(layerOptions.minZoom).toBeUndefined()
    expect(layerOptions.opacity).toBe(0.7)
    expect(layerOptions.className).toBeUndefined()
  })

  test('shares the first theme between detail and its COG overview', async () => {
    const second = {
      label: 'County',
      type: 'match',
      band: 2,
      field: 'county',
      classes: [{ bandValue: 1, fieldValues: ['LIN'], label: 'Lincolnshire', fill: [66, 135, 245, 1] }]
    }
    const dataset = fgbDataset({
      styleConfig: { themes: [MATCH_STYLE_CONFIG, second] },
      overview: { type: 'cog', url: '/overview' }
    })

    await createLayerForTest(dataset, 'gep-test-fgb', mapHarness().map)

    expect(createFgbLoadController.mock.calls[0][3].field).toBe('category')
    expect(createCogOverviewLayer.mock.calls[0][2].styleConfig).toBe(MATCH_STYLE_CONFIG)
  })

  test('reports only viewport loading and removes its listeners on disposal', async () => {
    const { map, frameExtent } = mapHarness()
    const layer = await createLayerForTest(fgbDataset(), 'gep-test-fgb', map)
    const loadController = latestLoadController()
    const source = VectorSource.mock.instances[0]
    const onChange = vi.fn()
    const stop = layer.watchViewportLoading(onChange)
    const [events, onSettled] = source.on.mock.calls[0]

    map.emit('precompose')
    expect(loadController.setLoadingViewport).toHaveBeenLastCalledWith(frameExtent)
    loadController.isViewportLoading.mockReturnValue(true)
    map.emit('postrender')
    expect(onChange).toHaveBeenLastCalledWith(true)

    loadController.isViewportLoading.mockReturnValue(false)
    onSettled()
    expect(events).toEqual(['featuresloadend', 'featuresloaderror'])
    expect(onChange).toHaveBeenLastCalledWith(false)

    stop()
    expect(source.un).toHaveBeenCalledWith(events, onSettled)
    expect(loadController.setLoadingViewport).toHaveBeenLastCalledWith(undefined)
    loadController.isViewportLoading.mockReturnValue(true)
    map.emit('postrender')
    expect(onChange).toHaveBeenCalledTimes(2)
  })

  test('retries a failed visible viewport once the user finishes moving', async () => {
    const { map, frameExtent } = mapHarness()
    await createLayerForTest(fgbDataset(), 'gep-test-fgb', map)

    map.emit('moveend')

    expect(latestLoadController().retryFailedExtents).toHaveBeenCalledWith(frameExtent)
  })

  test('loads with the load controller\'s strategy', async () => {
    await createLayerForTest(fgbDataset(), 'gep-test-fgb', mapHarness().map)
    const { strategy } = VectorSource.mock.instances[0]._opts

    strategy([1, 2, 3, 4])

    expect(latestLoadController().strategy).toHaveBeenCalledWith([1, 2, 3, 4])
  })

  test('reports the rendered frame extent once the user finishes moving', async () => {
    const { map, frameExtent } = mapHarness()
    await createLayerForTest(fgbDataset(), 'gep-test-fgb', map)

    map.emit('moveend')

    expect(latestLoadController().setViewExtent).toHaveBeenCalledWith(frameExtent)
  })

  test('does not retry while detail is outside its zoom range', async () => {
    const { map } = mapHarness({ zoom: 5 })
    await createLayerForTest(fgbDataset({ minZoom: 7 }), 'gep-test-fgb', map)

    map.emit('moveend')

    expect(latestLoadController().retryFailedExtents).not.toHaveBeenCalled()
  })

  test('turning a dataset back on permits one attempt over the current viewport', async () => {
    const { map, frameExtent } = mapHarness()
    const { layers: [detail] } = await createLayerForTest(fgbDataset(), 'gep-test-fgb', map)
    const controller = latestLoadController()
    map.emit('moveend')
    controller.retryFailedExtents.mockClear()

    detail.setVisible(false)
    expect(controller.retryFailedExtents).not.toHaveBeenCalled()

    detail.setVisible(true)
    expect(controller.retryFailedExtents).toHaveBeenCalledWith(frameExtent)
  })

  test('a configured minZoom caps the detail layer', async () => {
    await createLayerForTest(fgbDataset({ minZoom: 7 }), 'gep-test-fgb', mapHarness().map)

    const [layerOptions] = WebGLVectorLayer.mock.calls[0]
    expect(layerOptions.minZoom).toBe(6)
  })

  test('a failed COG overview does not leave load recovery registered', async () => {
    createCogOverviewLayer.mockRejectedValueOnce(new Error('overview failed'))
    const overview = { type: 'cog', url: '/land-model/raster/broken.tif' }
    const { map } = mapHarness()

    await expect(createLayerForTest(fgbDataset({ overview }), 'gep-test-fgb', map)).rejects.toThrow('overview failed')

    expect(createFgbLoadController).not.toHaveBeenCalled()
    expect(map.on).not.toHaveBeenCalled()
  })

  test('makes the overview transparent only after viewport detail has loaded and rendered', async () => {
    const { map, view } = mapHarness()
    const { layers: [, detail] } = await createLayerForTest(fgbDataset({
      minZoom: 7, overview: { type: 'cog', url: '/overview' }
    }), 'gep-test-fgb', map)
    const overview = await createCogOverviewLayer.mock.results.at(-1).value
    const controller = latestLoadController()
    const renderer = { ready: false }
    detail.getRenderer = () => renderer

    map.emit('postrender')
    expect(overview.setDetailReady).toHaveBeenLastCalledWith(false)
    controller.isExtentLoaded.mockReturnValue(true)
    map.emit('postrender')
    expect(overview.setDetailReady).toHaveBeenLastCalledWith(false)
    renderer.ready = true
    map.emit('postrender')
    expect(overview.setDetailReady).toHaveBeenLastCalledWith(true)

    controller.isExtentLoaded.mockReturnValue(false)
    map.emit('precompose')
    expect(overview.setDetailReady).toHaveBeenLastCalledWith(false)
    controller.isExtentLoaded.mockReturnValue(true)
    view.getZoom.mockReturnValue(5)
    map.emit('postrender')
    expect(overview.setDetailReady).toHaveBeenLastCalledWith(false)
  })

  test('a cog overview remains under detail with opacity on their shared canvas', async () => {
    const dataset = fgbDataset({
      minZoom: 5,
      overview: { type: 'cog', url: '/land-model/raster/overview.tif' }
    })

    const datasetLayer = await createLayerForTest(dataset, 'gep-test-fgb', mapHarness().map)
    const { layers } = datasetLayer

    expect(layers.map(layer => layer.get('id'))).toEqual([
      'gep-test-fgb-overview',
      'gep-test-fgb'
    ])
    const [detailOptions] = WebGLVectorLayer.mock.calls[0]
    expect(detailOptions.minZoom).toBe(4)
    expect(detailOptions.opacity).toBe(1)
    expect(detailOptions.className).toBe('ol-layer gep-test-fgb-composite')
    expect(createCogOverviewLayer).toHaveBeenCalledWith(
      dataset.source.overview,
      'gep-test-fgb-overview',
      {
        styleConfig: MATCH_STYLE_CONFIG,
        className: 'ol-layer gep-test-fgb-composite'
      }
    )
    let opacity = ''
    const setOpacity = vi.fn((value) => { opacity = value })
    const style = {}
    Object.defineProperty(style, 'opacity', {
      get: () => opacity,
      set: setOpacity
    })
    const canvas = { style }
    layers[0].emit('precompose', { context: { canvas } })
    expect(canvas.style.opacity).toBe('0.7')

    layers[1].emit('precompose', { context: { canvas } })
    expect(setOpacity).toHaveBeenCalledTimes(1)

    opacity = ''
    layers[1].emit('precompose', { context: { canvas } })
    expect(canvas.style.opacity).toBe('0.7')
    expect(setOpacity).toHaveBeenCalledTimes(2)

    datasetLayer.setOpacity(0.01)
    for (const layer of layers) {
      opacity = ''
      layer.emit('precompose', { context: { canvas } })
      expect(canvas.style.opacity).toBe('0.01')
      expect(layer.changed).toHaveBeenCalledOnce()
      expect(layer.setOpacity).not.toHaveBeenCalled()
    }
  })

  test.each([
    ['no overview', undefined],
    ['a COG overview', 'cog']
  ])('applies fill, outline and opacity changes with %s', async (_description, overviewType) => {
    const dataset = fgbDataset({
      styleConfig: {
        themes: [{
          label: 'Site',
          type: 'uniform',
          band: 1,
          classes: [{ bandValue: 1, fill: [10, 20, 30, 0.6], stroke: { color: [40, 50, 60, 0.8], width: 1.25 } }]
        }]
      },
      overview: overviewType && { type: overviewType, url: '/overview' }
    })
    const datasetLayer = await createLayerForTest(dataset, 'gep-test-fgb', mapHarness().map)
    const detail = WebGLVectorLayer.mock.instances[0]
    const { styleConfig: updatedStyle } = getLayerStyle({
      ...dataset,
      styleOverridesByTheme: { 1: { classes: [{ fill: [255, 0, 0, 0.6], stroke: { color: [0, 0, 0, 0.8] } }] } }
    })

    datasetLayer.applyStyle(updatedStyle)
    datasetLayer.setOpacity(0.4)

    expect(latestLoadController().setStyleConfig).toHaveBeenLastCalledWith(updatedStyle)
    expect(detail.setStyle).not.toHaveBeenCalled()
    if (overviewType === 'cog') {
      const overviewLayer = await createCogOverviewLayer.mock.results[0].value
      expect(overviewLayer.applyStyle).toHaveBeenCalledWith(updatedStyle)
      expect(overviewLayer.setOpacity).not.toHaveBeenCalled()
      expect(detail.setOpacity).not.toHaveBeenCalled()
    } else {
      expect(detail.setOpacity).toHaveBeenCalledWith(0.4)
    }
  })

  test('edits and resets CROME colours without recreating the renderer or source', async () => {
    const { default: ActualWebGLVectorLayer } = await vi.importActual('ol/layer/WebGLVector.js')
    const { default: ActualVectorSource } = await vi.importActual('ol/source/Vector.js')
    WebGLVectorLayer.mockImplementationOnce(function (options) { return new ActualWebGLVectorLayer(options) })
    VectorSource.mockImplementationOnce(function (options) { return new ActualVectorSource(options) })
    const dataset = fgbDataset({ styleConfig: cromeStyle })
    const datasetLayer = await createLayerForTest(dataset, 'gep-test-fgb', mapHarness().map)
    const [detail] = datasetLayer.layers
    const renderer = detail.getRenderer()
    const source = detail.getSource()

    try {
      datasetLayer.applyStyle(getLayerStyle({ ...dataset, styleOverridesByTheme: { 1: { classes: [{ fill: [255, 0, 0, 1] }] } } }).styleConfig)
      expect(detail.getRenderer()).toBe(renderer)
      expect(detail.getSource()).toBe(source)

      datasetLayer.applyStyle(getLayerStyle(dataset).styleConfig)
      expect(detail.getRenderer()).toBe(renderer)
      expect(detail.getSource()).toBe(source)
    } finally {
      detail.dispose()
    }
  })
})
