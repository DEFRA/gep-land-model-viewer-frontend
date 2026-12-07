import { getLayerStyle } from './data-layers/layer-style.js'
import { THEMED_DATASET } from './data-layers/test-helpers/themed-dataset.js'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { SELECTION_Z_INDEX } from '../../config/layers.js'
import sssiStyle from './data-layers/test-helpers/sssi.json'

vi.mock('./data-layers/layers/cog.js', () => ({ createCogLayer: vi.fn() }))
vi.mock('./data-layers/layers/fgb.js', () => ({ createFlatGeobufLayer: vi.fn() }))
vi.mock('./data-layers/layers/wms.js', () => ({ createWmsLayer: vi.fn() }))
vi.mock('../../webgl.js', () => ({ supportsWebGL: vi.fn() }))

const { createFlatGeobufLayer } = await import('./data-layers/layers/fgb.js')
const { createCogLayer } = await import('./data-layers/layers/cog.js')
const { createWmsLayer } = await import('./data-layers/layers/wms.js')
const { createLayerController } = await import('./layer-controller.js')
const { supportsWebGL } = await import('../../webgl.js')

const WOODLAND = {
  id: 'woodland',
  title: 'Ancient Woodland',
  source: { type: 'fgb', url: '/woodland.fgb', opacity: 0.5 }
}
const FLOOD = {
  id: 'flood',
  title: 'Flood Zones',
  source: { type: 'wms', url: '/wms', opacity: 0.5 }
}
const PEAT = {
  id: 'peat',
  title: 'Peaty soil depth',
  source: { type: 'cog', url: '/peat.tif', opacity: 0.5 }
}

const url = id => `/api/datasets/${id}/layer`

function layer (id, { minZoom = -Infinity, layerNames } = {}) {
  let visible = true
  let zIndex

  return {
    get: key => key === 'id' ? id : undefined,
    getMinZoom: () => minZoom,
    getSource: () => ({ getParams: () => layerNames ? { LAYERS: layerNames } : {} }),
    getVisible: () => visible,
    getZIndex: () => zIndex,
    setVisible: vi.fn((next) => { visible = next }),
    setZIndex: vi.fn((next) => { zIndex = next })
  }
}

function createDatasetLayer (layers) {
  return { layers, applyStyle: vi.fn(), setOpacity: vi.fn() }
}

function deferred () {
  let resolvePromise
  const promise = new Promise((resolve) => {
    resolvePromise = resolve
  })

  return { promise, resolve: resolvePromise }
}

function harness ({ datasets = [WOODLAND], drawnLayers = {}, ...options } = {}) {
  const map = {
    addLayer: vi.fn(),
    removeLayer: vi.fn()
  }
  const loadLayer = vi.fn(async id => datasets.find(dataset => dataset.id === id))
  const onLayerLoaded = vi.fn()
  const onLayerFailed = vi.fn()
  const controller = createLayerController({
    map,
    drawnLayers,
    loadLayer,
    ...options,
    onLayerLoaded,
    onLayerFailed
  })

  return { controller, map, loadLayer, onLayerLoaded, onLayerFailed }
}

beforeEach(() => {
  vi.clearAllMocks()
  supportsWebGL.mockReturnValue(true)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('layer controller', () => {
  test('restyles when the theme changes without overrides and retains the cached layer', async () => {
    const dataset = THEMED_DATASET
    const datasetLayer = createDatasetLayer([layer('gep-themed')])
    createFlatGeobufLayer.mockResolvedValue(datasetLayer)
    const { controller, onLayerLoaded } = harness({ datasets: [dataset] })
    controller.sync([{ id: dataset.id, layerUrl: url(dataset.id), ready: false }])
    await vi.waitFor(() => expect(onLayerLoaded).toHaveBeenCalledOnce())

    controller.sync([{ id: dataset.id, layerUrl: url(dataset.id), ready: true, themeBand: 2 }])
    expect(datasetLayer.applyStyle).toHaveBeenLastCalledWith(dataset.source.styleConfig.themes[1])
    controller.sync([{ id: dataset.id, layerUrl: url(dataset.id), ready: true, themeBand: 1 }])
    expect(datasetLayer.applyStyle).toHaveBeenLastCalledWith(dataset.source.styleConfig.themes[0])
    expect(datasetLayer.applyStyle).toHaveBeenCalledTimes(2)
    expect(createFlatGeobufLayer).toHaveBeenCalledOnce()
  })

  test('creates the selected theme and applies the latest state after an asynchronous load', async () => {
    const dataset = THEMED_DATASET
    const pending = deferred()
    const datasetLayer = createDatasetLayer([layer('gep-themed')])
    createFlatGeobufLayer.mockReturnValue(pending.promise)
    const { controller, map, onLayerLoaded } = harness({ datasets: [dataset] })
    const initial = { id: dataset.id, layerUrl: url(dataset.id), ready: false, themeBand: 2, opacity: 0.3 }
    controller.sync([initial])
    await vi.waitFor(() => expect(createFlatGeobufLayer).toHaveBeenCalledWith(dataset, 'gep-themed', map, getLayerStyle({ ...dataset, ...initial })))

    const latest = {
      ...initial,
      themeBand: 1,
      opacity: 0.6,
      styleOverridesByTheme: { 1: { classes: [{ fill: [255, 0, 0, 1] }] } }
    }
    controller.sync([latest])
    pending.resolve(datasetLayer)
    await vi.waitFor(() => expect(onLayerLoaded).toHaveBeenCalledOnce())

    expect(datasetLayer.applyStyle).toHaveBeenLastCalledWith(getLayerStyle({ ...dataset, ...latest }).styleConfig)
    expect(datasetLayer.setOpacity).toHaveBeenLastCalledWith(0.6)
    expect(createFlatGeobufLayer).toHaveBeenCalledOnce()
  })

  test('applies colour and opacity overrides independently and restores defaults', async () => {
    const dataset = { ...WOODLAND, source: { ...WOODLAND.source, styleConfig: sssiStyle, opacity: 0.7 } }
    const datasetLayer = createDatasetLayer([layer('gep-woodland'), layer('gep-woodland-overview')])
    createFlatGeobufLayer.mockResolvedValue(datasetLayer)
    const { controller, onLayerLoaded } = harness({ datasets: [dataset] })
    controller.sync([{ id: 'woodland', layerUrl: url('woodland'), ready: false }])
    await vi.waitFor(() => expect(onLayerLoaded).toHaveBeenCalledOnce())
    expect(datasetLayer.applyStyle).not.toHaveBeenCalled()
    expect(datasetLayer.setOpacity).not.toHaveBeenCalled()

    const edited = {
      id: 'woodland',
      layerUrl: url('woodland'),
      ready: true,
      styleOverridesByTheme: { 1: { classes: [{ fill: [255, 0, 0, 1], stroke: { color: [0, 0, 0, 1] } }] } },
      opacity: 0.4
    }
    controller.sync([edited])
    expect(datasetLayer.applyStyle).toHaveBeenLastCalledWith({
      ...sssiStyle.themes[0],
      classes: [{ ...sssiStyle.themes[0].classes[0], fill: [255, 0, 0, 1], stroke: { color: [0, 0, 0, 1], width: 1.25 } }]
    })
    expect(datasetLayer.setOpacity).toHaveBeenLastCalledWith(0.4)

    controller.sync([{ ...edited, hidden: true }])
    controller.sync([{ id: 'grid', ready: true }, edited])
    expect(datasetLayer.applyStyle).toHaveBeenCalledOnce()
    expect(datasetLayer.setOpacity).toHaveBeenCalledOnce()

    controller.sync([{ ...edited, opacity: 0.6 }])
    expect(datasetLayer.applyStyle).toHaveBeenCalledOnce()
    expect(datasetLayer.setOpacity).toHaveBeenLastCalledWith(0.6)

    controller.sync([{ id: 'woodland', layerUrl: url('woodland'), ready: true }])
    expect(datasetLayer.applyStyle).toHaveBeenLastCalledWith(sssiStyle.themes[0])
    expect(datasetLayer.setOpacity).toHaveBeenLastCalledWith(0.7)

    controller.sync([edited])
    controller.sync([])
    controller.sync([{ id: 'woodland', layerUrl: url('woodland'), ready: false }])
    expect(datasetLayer.applyStyle).toHaveBeenLastCalledWith(sssiStyle.themes[0])
    expect(datasetLayer.setOpacity).toHaveBeenLastCalledWith(0.7)
    expect(createFlatGeobufLayer).toHaveBeenCalledOnce()
  })

  test('lazily creates a dataset once, adds it hidden and reports its metadata', async () => {
    const mapLayer = layer('gep-woodland', { minZoom: 8 })
    createFlatGeobufLayer.mockResolvedValue(createDatasetLayer([mapLayer]))
    const { controller, map, loadLayer, onLayerLoaded } = harness()

    controller.sync([{ id: 'woodland', layerUrl: url('woodland'), ready: false }])
    controller.sync([{ id: 'woodland', layerUrl: url('woodland'), ready: false }])

    await vi.waitFor(() => expect(onLayerLoaded).toHaveBeenCalledWith('woodland', { source: WOODLAND.source, minZoom: 9 }))
    expect(loadLayer).toHaveBeenCalledWith('woodland', url('woodland'), expect.any(AbortSignal))
    expect(createFlatGeobufLayer).toHaveBeenCalledTimes(1)
    expect(mapLayer.setVisible).toHaveBeenCalledWith(false)
    expect(mapLayer.setVisible.mock.invocationCallOrder[0]).toBeLessThan(map.addLayer.mock.invocationCallOrder[0])
    expect(map.addLayer).toHaveBeenCalledWith(mapLayer)
  })

  test('reports resolved WMS layer names as reducer metadata', async () => {
    const wmsLayer = layer('gep-flood', { layerNames: 'zone_2,zone_3' })
    createWmsLayer.mockResolvedValue(createDatasetLayer([wmsLayer]))
    const { controller, onLayerLoaded } = harness({ datasets: [FLOOD] })

    controller.sync([{ id: 'flood', layerUrl: url('flood'), ready: false }])

    await vi.waitFor(() => expect(onLayerLoaded).toHaveBeenCalledWith('flood', {
      source: FLOOD.source,
      minZoom: undefined,
      wmsLayerNames: ['zone_2', 'zone_3']
    }))
  })

  test('creates a COG dataset through its layer factory', async () => {
    const cogLayer = layer('gep-peat')
    createCogLayer.mockResolvedValue(createDatasetLayer([cogLayer]))
    const { controller, map, onLayerLoaded } = harness({ datasets: [PEAT] })

    controller.sync([{ id: 'peat', layerUrl: url('peat'), ready: false }])

    await vi.waitFor(() => expect(onLayerLoaded).toHaveBeenCalledOnce())
    expect(createCogLayer).toHaveBeenCalledWith(PEAT, 'gep-peat', getLayerStyle(PEAT))
    expect(map.addLayer).toHaveBeenCalledWith(cogLayer)
  })

  test('reports a WMS dataset with no queryable layers as failed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    createWmsLayer.mockResolvedValue(null)
    const { controller, map, onLayerFailed } = harness({ datasets: [FLOOD] })

    controller.sync([{ id: 'flood', layerUrl: url('flood'), ready: false }])

    await vi.waitFor(() => expect(onLayerFailed).toHaveBeenCalledWith('flood'))
    expect(map.addLayer).not.toHaveBeenCalled()
    expect(console.error).toHaveBeenCalledWith(
      'Failed to load data layer flood',
      expect.objectContaining({ message: 'No OpenLayers layers were created' })
    )
  })

  test('keeps dataset pairs and summaries in Contents order', async () => {
    const detail = layer('gep-woodland')
    const overview = layer('gep-woodland-overview')
    createFlatGeobufLayer.mockResolvedValue(createDatasetLayer([detail, overview]))
    const grid = { setVisible: vi.fn(), setZIndex: vi.fn() }
    const { controller, loadLayer, onLayerLoaded } = harness({ drawnLayers: { grid } })
    const loading = [
      { id: 'woodland', layerUrl: url('woodland'), ready: false },
      { id: 'grid', ready: true }
    ]

    controller.sync(loading)
    await vi.waitFor(() => expect(onLayerLoaded).toHaveBeenCalledOnce())
    controller.sync([
      { id: 'woodland', layerUrl: url('woodland'), ready: true },
      { id: 'grid', ready: true }
    ])

    expect(detail.setVisible).toHaveBeenLastCalledWith(true)
    expect(overview.setVisible).toHaveBeenLastCalledWith(true)
    expect(detail.setZIndex).toHaveBeenLastCalledWith(SELECTION_Z_INDEX - 1)
    expect(overview.setZIndex).toHaveBeenLastCalledWith(SELECTION_Z_INDEX - 1)
    expect(grid.setVisible).toHaveBeenLastCalledWith(true)
    expect(grid.setZIndex).toHaveBeenLastCalledWith((SELECTION_Z_INDEX - 1) / 2 + 0.5)
    expect(loadLayer).toHaveBeenCalledOnce()

    controller.sync([
      { id: 'grid', ready: true },
      { id: 'woodland', layerUrl: url('woodland'), ready: true }
    ])

    expect(detail.setZIndex).toHaveBeenLastCalledWith((SELECTION_Z_INDEX - 1) / 2)
    expect(overview.setZIndex).toHaveBeenLastCalledWith((SELECTION_Z_INDEX - 1) / 2)
    expect(grid.setZIndex).toHaveBeenLastCalledWith(SELECTION_Z_INDEX - 0.5)
  })

  test('puts a drawn layer above the data layer in its own row', async () => {
    const cog = layer('gep-grid')
    createCogLayer.mockResolvedValue(createDatasetLayer([cog]))
    const grid = { setVisible: vi.fn(), setZIndex: vi.fn() }
    const gridLayer = { id: 'grid', title: 'Grid squares', source: { type: 'cog', url: '/10.tif', opacity: 0.01 } }
    const { controller, onLayerLoaded } = harness({ datasets: [gridLayer], drawnLayers: { grid } })

    controller.sync([{ id: 'grid', layerUrl: '/api/land-model/grid/layer', ready: false }])
    await vi.waitFor(() => expect(onLayerLoaded).toHaveBeenCalledOnce())

    expect(cog.setZIndex).toHaveBeenLastCalledWith(SELECTION_Z_INDEX - 1)
    expect(grid.setZIndex).toHaveBeenLastCalledWith(SELECTION_Z_INDEX - 0.5)
  })

  test('keeps the drawn grid and skips GPU-only data layers when WebGL is unavailable', async () => {
    supportsWebGL.mockReturnValue(false)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const grid = { setVisible: vi.fn(), setZIndex: vi.fn() }
    const dataset = { ...PEAT, id: 'grid' }
    const { controller, map, onLayerLoaded, onLayerFailed } = harness({
      datasets: [dataset, WOODLAND],
      drawnLayers: { grid }
    })
    controller.sync([
      { id: 'grid', layerUrl: url('grid'), ready: false },
      { id: WOODLAND.id, layerUrl: url(WOODLAND.id), ready: false }
    ])

    await vi.waitFor(() => {
      expect(onLayerLoaded).toHaveBeenCalledWith('grid', expect.objectContaining({ source: dataset.source }))
      expect(onLayerFailed).toHaveBeenCalledWith(WOODLAND.id)
    })
    expect(map.addLayer).not.toHaveBeenCalled()
    expect(createCogLayer).not.toHaveBeenCalled()
    expect(createFlatGeobufLayer).not.toHaveBeenCalled()

    controller.sync([{ id: 'grid', layerUrl: url('grid'), ready: true }])
    expect(grid.setVisible).toHaveBeenLastCalledWith(true)
  })

  test('hides removed layers and reuses them when the dataset is added again', async () => {
    const mapLayer = layer('gep-woodland')
    createFlatGeobufLayer.mockResolvedValue(createDatasetLayer([mapLayer]))
    const { controller, onLayerLoaded } = harness()

    controller.sync([{ id: 'woodland', layerUrl: url('woodland'), ready: false }])
    await vi.waitFor(() => expect(onLayerLoaded).toHaveBeenCalledOnce())
    controller.sync([{ id: 'woodland', layerUrl: url('woodland'), ready: true }])
    controller.sync([{ id: 'woodland', layerUrl: url('woodland'), ready: true, hidden: true }])
    expect(mapLayer.setVisible).toHaveBeenLastCalledWith(false)

    controller.sync([])
    const readded = [{ id: 'woodland', layerUrl: url('woodland'), ready: false }]
    controller.sync(readded)

    expect(createFlatGeobufLayer).toHaveBeenCalledTimes(1)
    expect(onLayerLoaded).toHaveBeenCalledTimes(2)
  })

  test('removal during loading leaves the completed dataset cached and hidden', async () => {
    const pending = deferred()
    const mapLayer = layer('gep-woodland')
    createFlatGeobufLayer.mockReturnValue(pending.promise)
    const { controller, map, onLayerLoaded } = harness()

    controller.sync([{ id: 'woodland', layerUrl: url('woodland'), ready: false }])
    controller.sync([])
    pending.resolve(createDatasetLayer([mapLayer]))

    await vi.waitFor(() => expect(map.addLayer).toHaveBeenCalledWith(mapLayer))
    expect(mapLayer.getVisible()).toBe(false)
    expect(onLayerLoaded).not.toHaveBeenCalled()

    controller.sync([{ id: 'woodland', layerUrl: url('woodland'), ready: false }])
    expect(onLayerLoaded).toHaveBeenCalledOnce()
    expect(createFlatGeobufLayer).toHaveBeenCalledTimes(1)
  })

  test('re-adding a dataset while it loads reuses the pending work', async () => {
    const pending = deferred()
    const mapLayer = layer('gep-woodland')
    createFlatGeobufLayer.mockReturnValue(pending.promise)
    const { controller, onLayerLoaded } = harness()

    controller.sync([{ id: 'woodland', layerUrl: url('woodland'), ready: false }])
    controller.sync([])
    controller.sync([{ id: 'woodland', layerUrl: url('woodland'), ready: false }])
    await vi.waitFor(() => expect(createFlatGeobufLayer).toHaveBeenCalledTimes(1))

    pending.resolve(createDatasetLayer([mapLayer]))
    await vi.waitFor(() => expect(onLayerLoaded).toHaveBeenCalledOnce())

    expect(mapLayer.getVisible()).toBe(false)
    expect(createFlatGeobufLayer).toHaveBeenCalledTimes(1)
  })

  test('disposal during loading cleans up late layers without reporting completion', async () => {
    const pending = deferred()
    const mapLayer = layer('gep-woodland')
    createFlatGeobufLayer.mockReturnValue(pending.promise)
    const { controller, map, onLayerLoaded, onLayerFailed } = harness()

    controller.sync([{ id: 'woodland', layerUrl: url('woodland'), ready: false }])
    await vi.waitFor(() => expect(createFlatGeobufLayer).toHaveBeenCalledOnce())
    controller.dispose()
    pending.resolve(createDatasetLayer([mapLayer]))

    await vi.waitFor(() => expect(map.removeLayer).toHaveBeenCalledWith(mapLayer))
    expect(map.addLayer).not.toHaveBeenCalled()
    expect(onLayerLoaded).not.toHaveBeenCalled()
    expect(onLayerFailed).not.toHaveBeenCalled()
  })

  test('final disposal removes each created dataset layer once', async () => {
    const detail = layer('gep-woodland')
    const overview = layer('gep-woodland-overview')
    createFlatGeobufLayer.mockResolvedValue(createDatasetLayer([detail, overview]))
    const { controller, map, onLayerLoaded } = harness()

    controller.sync([{ id: 'woodland', layerUrl: url('woodland'), ready: false }])
    await vi.waitFor(() => expect(onLayerLoaded).toHaveBeenCalledOnce())
    controller.dispose()
    controller.dispose()
    controller.sync([{ id: 'woodland', layerUrl: url('woodland'), ready: true }])

    expect(map.removeLayer.mock.calls).toEqual([[detail], [overview]])
    expect(createFlatGeobufLayer).toHaveBeenCalledTimes(1)
  })
})

describe('loading dataset definitions', () => {
  test('reports a failed request', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const loadLayer = vi.fn().mockRejectedValue(new Error('Request failed (502)'))
    const { controller, onLayerFailed } = harness({ loadLayer })

    controller.sync([{ id: 'woodland', layerUrl: url('woodland'), ready: false }])

    await vi.waitFor(() => expect(onLayerFailed).toHaveBeenCalledWith('woodland'))
    expect(console.error).toHaveBeenCalledWith(
      'Failed to load data layer woodland',
      expect.objectContaining({ message: 'Request failed (502)' })
    )
  })

  test('cancels a pending request on disposal without building the layer', async () => {
    const pending = deferred()
    const loadLayer = vi.fn(() => pending.promise)
    const { controller, onLayerLoaded, onLayerFailed } = harness({ loadLayer })

    controller.sync([{ id: 'woodland', layerUrl: url('woodland'), ready: false }])
    const signal = loadLayer.mock.calls[0][2]
    controller.dispose()
    pending.resolve(WOODLAND)
    await pending.promise

    expect(signal.aborted).toBe(true)
    expect(createFlatGeobufLayer).not.toHaveBeenCalled()
    expect(onLayerLoaded).not.toHaveBeenCalled()
    expect(onLayerFailed).not.toHaveBeenCalled()
  })
})
