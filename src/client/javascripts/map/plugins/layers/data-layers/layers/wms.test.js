import { getLayerStyle } from '../layer-style.js'
// @vitest-environment jsdom
import { vi, describe, test, expect, afterEach } from 'vitest'

vi.mock('ol/layer/Image.js', () => ({
  default: vi.fn().mockImplementation(function (opts) {
    this._opts = opts
    this.setOpacity = vi.fn()
  })
}))

vi.mock('ol/source/ImageWMS.js', () => ({
  default: vi.fn().mockImplementation(function (opts) {
    this._opts = opts
    this.getParams = vi.fn(() => opts?.params || {})
    this.getUrl = vi.fn(() => opts?.url)
  })
}))

const { default: ImageLayer } = await import('ol/layer/Image.js')
const { default: ImageWMS } = await import('ol/source/ImageWMS.js')
const {
  createWmsLayer,
  fetchWmsLegend,
  resetCapabilitiesCache,
  getSourceUrl,
  getVisibleWmsLayers,
  wmsRequestUrl
} = await import('./wms.js')

function wmsDataset (source = {}) {
  return {
    id: 'test-dataset',
    label: 'Test Dataset',
    source: {
      type: 'wms',
      url: 'https://example.com/wms',
      opacity: 0.7,
      attribution: 'Test Attribution',
      ...source
    }
  }
}

function makeCapabilitiesXml (layerNames) {
  const layers = layerNames.map(name =>
    `<Layer queryable="1"><Name>${name}</Name></Layer>`
  ).join('')
  return `<?xml version="1.0"?><WMS_Capabilities><Capability><Layer>${layers}</Layer></Capability></WMS_Capabilities>`
}

function stubGetCapabilities (layerNames = ['discovered_layer']) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true,
    text: vi.fn().mockResolvedValue(makeCapabilitiesXml(layerNames))
  }))
}

describe('#createWmsLayer', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
    resetCapabilitiesCache()
  })

  test('skips GetCapabilities when the dataset states its layers', async () => {
    vi.stubGlobal('fetch', vi.fn())

    await createLayerForTest(wmsDataset({ layers: ['layer1', 'layer2'] }), 'gep-test-dataset')

    expect(global.fetch).not.toHaveBeenCalled()
    expect(ImageWMS).toHaveBeenCalledWith(
      expect.objectContaining({
        serverType: 'geoserver',
        params: expect.objectContaining({
          LAYERS: 'layer1,layer2',
          CRS: 'EPSG:27700'
        })
      })
    )
  })

  test('updates the WMS layer opacity', async () => {
    const datasetLayer = await createLayerForTest(wmsDataset({ layers: ['layer1'] }), 'gep-test-dataset')

    datasetLayer.setOpacity(0.4)

    expect(datasetLayer.layers[0].setOpacity).toHaveBeenCalledWith(0.4)
  })

  test('discovers queryable layer names via GetCapabilities', async () => {
    stubGetCapabilities(['discovered_layer'])

    await createLayerForTest(wmsDataset(), 'gep-test-dataset')

    expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining('GetCapabilities'))
    expect(ImageWMS).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'https://example.com/wms',
        attributions: 'Test Attribution',
        ratio: 1.5,
        params: expect.objectContaining({ LAYERS: 'discovered_layer' })
      })
    )
    expect(ImageLayer).toHaveBeenCalledWith(
      expect.objectContaining({
        properties: { id: 'gep-test-dataset', wms: true },
        opacity: 0.7
      })
    )
  })

  test('returns null when no queryable layers are found', async () => {
    stubGetCapabilities([])

    const layer = await createLayerForTest(wmsDataset(), 'gep-test-dataset')

    expect(layer).toBeNull()
    expect(ImageLayer).not.toHaveBeenCalled()
  })

  test('caches successful capabilities responses per service URL', async () => {
    stubGetCapabilities(['discovered_layer'])

    await createLayerForTest(wmsDataset(), 'gep-test-dataset')
    await createLayerForTest(wmsDataset(), 'gep-test-dataset')

    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  test('does not cache failed capabilities responses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      text: vi.fn().mockResolvedValue('Service unavailable')
    }))

    const failed = await createLayerForTest(wmsDataset(), 'gep-test-dataset')
    expect(failed).toBeNull()

    stubGetCapabilities(['retry_layer'])
    const layer = await createLayerForTest(wmsDataset(), 'gep-test-dataset')

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(layer).not.toBeNull()
  })
})

describe('#fetchWmsLegend', () => {
  afterEach(() => vi.unstubAllGlobals())

  function colourMap (entries) {
    return { Legend: [{ layerName: 'Elevation', rules: [{ symbolizers: [{ Raster: { colormap: { entries } } }] }] }] }
  }

  function stubLegend (body) {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => body }))
  }

  test('reads the colour map entries as labelled fills', async () => {
    stubLegend(colourMap([
      { label: 'less than -12 metres', quantity: '-12', color: '#004DA8' },
      { label: '0 to 5 metres', quantity: '5', color: '#FFFFBE', opacity: '0.5' }
    ]))

    const legend = await fetchWmsLegend('https://example.com/wms', 'Elevation')

    expect(legend).toEqual([
      { label: 'less than -12 metres', fill: [0, 77, 168, 1] },
      { label: '0 to 5 metres', fill: [255, 255, 190, 0.5] }
    ])
    expect(fetch).toHaveBeenCalledWith(
      'https://example.com/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetLegendGraphic&LAYER=Elevation&FORMAT=application%2Fjson',
      { signal: undefined }
    )
  })

  test('leaves out transparent entries', async () => {
    stubLegend(colourMap([
      { label: 'No data', quantity: '-9999', color: '#000000', opacity: '0' },
      { label: '0 to 5 metres', quantity: '5', color: '#FFFFBE' }
    ]))

    expect(await fetchWmsLegend('https://example.com/wms', 'Elevation')).toEqual([
      { label: '0 to 5 metres', fill: [255, 255, 190, 1] }
    ])
  })

  test('labels an unlabelled entry with its value', async () => {
    stubLegend(colourMap([{ quantity: '5', color: '#FFFFBE' }]))

    expect(await fetchWmsLegend('https://example.com/wms', 'Elevation')).toEqual([
      { label: '5', fill: [255, 255, 190, 1] }
    ])
  })

  test('returns null when the layer has no colour map', async () => {
    stubLegend({ Legend: [{ rules: [{ symbolizers: [{ Polygon: { fill: '#A87000' } }] }] }] })

    expect(await fetchWmsLegend('https://example.com/wms', 'Coverage')).toBeNull()
  })

  test('returns null when the legend cannot be read', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }))
    expect(await fetchWmsLegend('https://example.com/wms', 'Elevation')).toBeNull()

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    expect(await fetchWmsLegend('https://example.com/wms', 'Elevation')).toBeNull()
  })

  test('rethrows when the request is aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new DOMException('Aborted', 'AbortError')))

    await expect(fetchWmsLegend('https://example.com/wms', 'Elevation', controller.signal)).rejects.toThrow('Aborted')
  })
})

describe('#wmsRequestUrl', () => {
  test('keeps the parameters the service URL already has', () => {
    expect(wmsRequestUrl('https://example.com/wms?map=terrain', { REQUEST: 'GetLegendGraphic', FORMAT: 'image/png' }))
      .toBe('https://example.com/wms?map=terrain&SERVICE=WMS&VERSION=1.3.0&REQUEST=GetLegendGraphic&FORMAT=image%2Fpng')
  })
})

describe('#getSourceUrl', () => {
  test('prefers the first of getUrls and falls back to getUrl', () => {
    expect(getSourceUrl({ getUrls: () => ['https://a.example/wms'] })).toBe('https://a.example/wms')
    expect(getSourceUrl({ getUrl: () => 'https://b.example/wms' })).toBe('https://b.example/wms')
  })
})

describe('#getVisibleWmsLayers', () => {
  function mapWithLayers (layers) {
    return { getLayers: () => ({ getArray: () => layers }) }
  }

  function wmsLayer ({ wms = true, visible = true, layerNames = 'layer1', url = 'https://example.com/wms' } = {}) {
    return {
      get: (key) => (key === 'wms' ? wms : undefined),
      getVisible: () => visible,
      getSource: () => ({
        getParams: () => (layerNames ? { LAYERS: layerNames } : {}),
        getUrls: () => (url ? [url] : [])
      })
    }
  }

  test('keeps only visible WMS layers with layer names and a source URL', () => {
    const queryable = wmsLayer()
    const map = mapWithLayers([
      queryable,
      wmsLayer({ wms: false }),
      wmsLayer({ visible: false }),
      wmsLayer({ layerNames: '' }),
      wmsLayer({ url: '' })
    ])

    expect(getVisibleWmsLayers(map)).toEqual([queryable])
  })
})

function createLayerForTest (dataset, layerId) {
  return createWmsLayer(dataset, layerId, getLayerStyle(dataset))
}
