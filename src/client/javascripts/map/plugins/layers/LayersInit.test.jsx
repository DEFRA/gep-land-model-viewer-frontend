// @vitest-environment jsdom
import { vi, describe, test, expect, beforeEach, afterEach } from 'vitest'
import { act, render } from '@testing-library/preact'
import VectorSource from 'ol/source/Vector.js'
import { THEMED_DATASET } from './data-layers/test-helpers/themed-dataset.js'

vi.mock('./summaries/grid/index.jsx', () => ({ createGridSummary: vi.fn() }))
vi.mock('./summaries/feature/index.jsx', () => ({ createFeatureSummary: vi.fn() }))
vi.mock('./data-layers/hits.jsx', () => ({ createLayerHits: vi.fn() }))
vi.mock('./inspection/index.js', () => ({ createInspection: vi.fn() }))
vi.mock('./data-layers/attribution.js', () => ({ getAttribution: vi.fn(() => '© Ordnance Survey | Natural England') }))
vi.mock('./datasets/use-catalogue.js', () => ({ useCatalogue: vi.fn() }))
vi.mock('./datasets/use-linked-dataset.js', () => ({ useLinkedDataset: vi.fn() }))

vi.mock('./layer-controller.js', () => ({ createLayerController: vi.fn() }))
vi.mock('./data-layers/api.js', () => ({ loadLayer: vi.fn() }))
vi.mock('./summaries/grid/api.js', () => ({ loadGridLayer: vi.fn() }))

const { createGridSummary } = await import('./summaries/grid/index.jsx')
const { createFeatureSummary } = await import('./summaries/feature/index.jsx')
const { createLayerHits } = await import('./data-layers/hits.jsx')
const { createInspection } = await import('./inspection/index.js')
const { getAttribution } = await import('./data-layers/attribution.js')
const { createLayerController } = await import('./layer-controller.js')
const { loadLayer } = await import('./data-layers/api.js')
const { loadGridLayer } = await import('./summaries/grid/api.js')
const { useCatalogue } = await import('./datasets/use-catalogue.js')
const { useLinkedDataset } = await import('./datasets/use-linked-dataset.js')
const { LayersInit } = await import('./LayersInit.jsx')

const WOODLAND = { ...THEMED_DATASET, id: 'woodland', title: 'Ancient Woodland' }
const MAP_STYLE = { id: 'os-outdoor-ngd', attribution: '© Ordnance Survey' }

let view
let attributions
let olMap
let grid
let layerHits
let features
let inspection
let layerController
let services
let drawPlugin
let refs
let dispatch

function pluginState (overrides = {}) {
  return {
    catalogue: { query: '', expandedThemes: [], results: [], total: 0, attempt: 0, status: 'ready' },
    layers: [],
    inspection: { status: 'idle', hits: [], hit: null },
    ...overrides,
    dispatch,
    refs,
    useRef (key) {
      refs[key] ??= { current: null }
      return refs[key]
    }
  }
}

function props (overrides = {}) {
  return {
    mapState: { isMapReady: true, zoom: 8, mapStyle: MAP_STYLE, ...overrides.mapState },
    mapProvider: { map: olMap },
    pluginConfig: { ...overrides.pluginConfig },
    pluginState: overrides.pluginState ?? pluginState(),
    appState: { dispatch: vi.fn(), ...overrides.appState },
    services
  }
}

function renderInit (overrides = {}) {
  view = render(<LayersInit {...props(overrides)} />)
  return view
}

beforeEach(() => {
  attributions = document.createElement('div')
  attributions.className = 'im-c-attributions'
  document.body.appendChild(attributions)

  olMap = {}
  grid = { getHits: vi.fn(), clearSelection: vi.fn(), setVisible: vi.fn(), setZIndex: vi.fn(), dispose: vi.fn() }
  layerHits = { getHits: vi.fn(), clearSelection: vi.fn(), dispose: vi.fn() }
  features = { getHits: vi.fn(), clearSelection: vi.fn(), dispose: vi.fn() }
  inspection = {
    selectHit: vi.fn(),
    showHitList: vi.fn(),
    reconcile: vi.fn(),
    dispose: vi.fn()
  }
  layerController = {
    sync: vi.fn(),
    dispose: vi.fn()
  }
  drawPlugin = { deleteFeature: vi.fn() }
  services = {
    announce: vi.fn(),
    hints: { show: vi.fn() },
    eventBus: {},
    getPlugin: vi.fn(id => id === 'draw' ? drawPlugin : undefined)
  }
  refs = {}
  dispatch = vi.fn()

  vi.mocked(createGridSummary).mockReturnValue(grid)
  vi.mocked(createFeatureSummary).mockReturnValue(features)
  vi.mocked(createLayerHits).mockReturnValue(layerHits)
  vi.mocked(createInspection).mockReturnValue(inspection)
  vi.mocked(createLayerController).mockReturnValue(layerController)
})

afterEach(() => {
  attributions.remove()
})

describe('LayersInit', () => {
  test('identify reads current layer state and reconciles on theme changes without recreating sources', () => {
    const initial = { ...WOODLAND, ready: true }
    renderInit({ pluginState: pluginState({ layers: [initial] }) })
    const getLayers = createLayerHits.mock.calls[0][1]
    expect(getLayers()).toEqual([initial])
    inspection.reconcile.mockClear()

    const switched = { ...initial, themeBand: 2 }
    view.rerender(<LayersInit {...props({ pluginState: pluginState({ layers: [switched] }) })} />)
    expect(getLayers()).toEqual([switched])
    expect(inspection.reconcile).toHaveBeenCalledOnce()
    expect(createLayerHits).toHaveBeenCalledOnce()

    inspection.reconcile.mockClear()
    const edited = { ...switched, styleOverridesByTheme: { 2: { classes: [{ fill: [255, 0, 0, 1] }] } } }
    view.rerender(<LayersInit {...props({ pluginState: pluginState({ layers: [edited] }) })} />)
    expect(getLayers()).toEqual([edited])
    expect(inspection.reconcile).not.toHaveBeenCalled()
  })

  test('leaves the grid and OS features out of the layer hits, as they identify their own units', () => {
    const woodland = { ...WOODLAND, ready: true }
    renderInit({ pluginState: pluginState({ layers: [{ id: 'grid', title: 'Grid squares', ready: true }, { id: 'features', title: 'OS features', ready: true }, woodland] }) })

    const getLayers = createLayerHits.mock.calls[0][1]
    expect(getLayers()).toEqual([woodland])
  })

  test('composes the fixed inspection sources directly', () => {
    const crossHair = { hide: vi.fn() }
    renderInit({ mapState: { crossHair } })

    expect(createInspection).toHaveBeenCalledWith({
      map: olMap,
      eventBus: services.eventBus,
      sources: [layerHits, grid, features],
      getInspectionState: expect.any(Function),
      dispatch,
      appDispatch: expect.any(Function),
      announce: services.announce,
      onSummaryLoading: expect.any(Function),
      hideDrawTarget: expect.any(Function),
      drawPlugin
    })
    createInspection.mock.calls[0][0].hideDrawTarget()
    expect(crossHair.hide).toHaveBeenCalledOnce()
    expect(createGridSummary).toHaveBeenCalledWith(services.eventBus, olMap, expect.any(Function))
    expect(createFeatureSummary).toHaveBeenCalledWith(olMap, expect.any(Function))
    expect(createLayerHits).toHaveBeenCalledWith(olMap, expect.any(Function))
    expect(createLayerController).toHaveBeenCalledWith({
      map: olMap,
      drawnLayers: { grid },
      loadLayer: expect.any(Function),
      watchLayerLoading: expect.any(Function),
      onLayerLoaded: expect.any(Function),
      onLayerFailed: expect.any(Function)
    })
    expect(refs.inspection.current).toBe(inspection)
  })

  test('loads the grid with its own loader and every other layer with the shared one', () => {
    renderInit()
    const { loadLayer: load } = createLayerController.mock.calls[0][0]
    const signal = new AbortController().signal

    load('grid', '/api/land-model/grid/layer', signal)
    load('woodland', '/api/datasets/woodland/layer', signal)

    expect(loadGridLayer).toHaveBeenCalledExactlyOnceWith('grid', '/api/land-model/grid/layer', signal)
    expect(loadLayer).toHaveBeenCalledExactlyOnceWith('woodland', '/api/datasets/woodland/layer', signal)
  })

  test('commits dataset loading outcomes and shows a hint for failures', () => {
    renderInit({ pluginState: pluginState({ layers: [{ id: 'woodland', title: 'Ancient Woodland', ready: false }] }) })
    const { onLayerLoaded, onLayerFailed } = createLayerController.mock.calls[0][0]

    onLayerLoaded('woodland', { source: WOODLAND.source, minZoom: 9 })
    onLayerFailed('woodland')

    expect(dispatch.mock.calls).toEqual([
      [{ type: 'LAYER_LOADED', payload: { id: 'woodland', source: WOODLAND.source, minZoom: 9 } }],
      [{ type: 'LAYER_FAILED', payload: { id: 'woodland' } }]
    ])
    expect(services.hints.show).toHaveBeenCalledWith('Ancient Woodland could not be added')
  })

  test('loads the catalogue without waiting for the map', () => {
    const state = pluginState()
    renderInit({ mapState: { isMapReady: false }, pluginState: state })

    expect(useCatalogue).toHaveBeenCalledWith(state)
  })

  test('passes the linked dataset to its loader', () => {
    renderInit({ mapState: { isMapReady: false }, pluginConfig: { datasetId: 'woodland' } })

    expect(useLinkedDataset).toHaveBeenCalledWith({
      datasetId: 'woodland',
      isMapReady: false,
      dispatch,
      hints: services.hints
    })
  })

  test('waits for the map before creating inspection sources', () => {
    renderInit({ mapState: { isMapReady: false } })

    expect(createInspection).not.toHaveBeenCalled()
    expect(createGridSummary).not.toHaveBeenCalled()
  })

  test.each([
    { id: 'grid', summaryLoadingDelayMs: undefined, expectedDelayMs: 2000 },
    { id: 'features', summaryLoadingDelayMs: 1500, expectedDelayMs: 1500 }
  ])('shows the overlay for $id after $expectedDelayMs ms', ({ id, summaryLoadingDelayMs, expectedDelayMs }) => {
    vi.useFakeTimers()
    const container = document.createElement('div')
    const appState = { layoutRefs: { appContainerRef: { current: container } } }
    const pluginConfig = { summaryLoadingDelayMs }
    const pending = { id, ready: false }
    const renderLayers = layers => view.rerender(<LayersInit {...props({ appState, pluginConfig, pluginState: pluginState({ layers }) })} />)

    try {
      renderInit({ appState, pluginConfig })
      renderLayers([pending])
      act(() => vi.advanceTimersByTime(expectedDelayMs - 1))
      expect(container.textContent).toBe('')

      renderLayers([{ ...pending, ready: true }])
      act(() => vi.advanceTimersByTime(150))
      expect(services.announce).not.toHaveBeenCalled()

      renderLayers([pending])
      act(() => vi.advanceTimersByTime(expectedDelayMs))
      expect(container.textContent).toBe('Loading map data')
      expect(services.announce).toHaveBeenCalledWith('Loading map data')

      renderLayers([{ ...WOODLAND, ready: false }])
      act(() => vi.advanceTimersByTime(expectedDelayMs))
      expect(container.textContent).toBe('')
      expect(services.announce).toHaveBeenCalledTimes(1)
    } finally {
      view.unmount()
      vi.useRealTimers()
    }
  })

  test('only starts the Features overlay delay after reaching its minimum zoom', () => {
    vi.useFakeTimers()
    const container = document.createElement('div')
    const appState = { layoutRefs: { appContainerRef: { current: container } } }
    const pluginConfig = { featuresMinZoom: 10 }
    const pending = { id: 'features', ready: false }
    const renderOptions = (zoom, layer) => ({ appState, pluginConfig, mapState: { zoom }, pluginState: pluginState({ layers: [layer] }) })
    let onViewportLoadingChange
    const watchViewportLoading = vi.fn(onChange => {
      onViewportLoadingChange = onChange
      return vi.fn()
    })
    let stopWatching

    try {
      renderInit(renderOptions(9, pending))
      act(() => vi.advanceTimersByTime(2000))
      expect(container.textContent).toBe('')
      expect(services.announce).not.toHaveBeenCalled()

      const { watchLayerLoading } = createLayerController.mock.calls[0][0]
      stopWatching = watchLayerLoading('features', [], watchViewportLoading)
      const ready = { ...pending, ready: true, minZoom: 10 }
      view.rerender(<LayersInit {...props(renderOptions(10, ready))} />)
      act(() => onViewportLoadingChange(true))
      act(() => vi.advanceTimersByTime(1999))
      expect(container.textContent).toBe('')
      act(() => vi.advanceTimersByTime(1))
      expect(container.textContent).toBe('Loading map data')
      expect(services.announce).toHaveBeenCalledTimes(1)

      view.rerender(<LayersInit {...props(renderOptions(9, ready))} />)
      expect(container.textContent).toBe('')
    } finally {
      stopWatching?.()
      view.unmount()
      vi.useRealTimers()
    }
  })

  test('keeps one loading overlay across setup and successive requests for map features', () => {
    vi.useFakeTimers()
    const container = document.createElement('div')
    const appState = { layoutRefs: { appContainerRef: { current: container } } }
    const source = new VectorSource()
    const layers = [{ getSource: () => source }]
    let stopWatching

    try {
      const renderOptions = ready => ({ appState, pluginState: pluginState({ layers: [{ id: 'features', ready }] }) })
      renderInit(renderOptions(false))
      const { watchLayerLoading } = createLayerController.mock.calls[0][0]
      expect(watchLayerLoading('woodland', layers)).toBeUndefined()
      stopWatching = watchLayerLoading('features', layers)

      act(() => vi.advanceTimersByTime(1950))
      expect(container.textContent).toBe('')
      view.rerender(<LayersInit {...props(renderOptions(true))} />)
      act(() => vi.advanceTimersByTime(75))
      expect(container.textContent).toBe('')

      act(() => {
        source.loading = 2
        source.dispatchEvent('featuresloadstart')
      })
      act(() => vi.advanceTimersByTime(1))
      expect(container.textContent).toBe('Loading map data')

      act(() => {
        source.loading = 1
        source.dispatchEvent('featuresloadend')
      })
      expect(container.textContent).toBe('Loading map data')

      act(() => {
        source.loading = 0
        source.dispatchEvent('featuresloaderror')
      })
      act(() => vi.advanceTimersByTime(75))
      expect(container.textContent).toBe('Loading map data')

      act(() => {
        source.loading = 1
        source.dispatchEvent('featuresloadstart')
      })
      act(() => vi.advanceTimersByTime(2000))
      expect(container.textContent).toBe('Loading map data')
      expect(services.announce).toHaveBeenCalledTimes(1)

      act(() => {
        source.loading = 0
        source.dispatchEvent('featuresloadend')
      })
      act(() => vi.advanceTimersByTime(150))
      expect(container.textContent).toBe('')
    } finally {
      stopWatching?.()
      view.unmount()
      vi.useRealTimers()
    }
  })

  test('writes the derived attribution', () => {
    const state = pluginState()
    renderInit({ pluginState: state })

    expect(getAttribution).toHaveBeenCalledWith(state, '© Ordnance Survey')
    expect(attributions.textContent).toBe('© Ordnance Survey | Natural England')
  })

  test('preserves inspection on reorder and updates it when a layer is hidden', () => {
    const state = pluginState({
      layers: [{ id: 'grid', ready: true }, { ...WOODLAND, ready: true }]
    })
    renderInit({ pluginState: state })

    expect(layerController.sync).toHaveBeenCalledWith(state.layers)
    expect(inspection.reconcile).toHaveBeenCalledTimes(1)

    layerController.sync.mockClear()
    inspection.reconcile.mockClear()
    const reordered = pluginState({
      layers: [{ ...WOODLAND, ready: true }, { id: 'grid', ready: true }]
    })
    view.rerender(<LayersInit {...props({ pluginState: reordered })} />)

    expect(layerController.sync).toHaveBeenCalledWith(reordered.layers)
    expect(inspection.reconcile).not.toHaveBeenCalled()

    const hidden = pluginState({
      layers: [{ ...WOODLAND, ready: true, hidden: true }, { id: 'grid', ready: true }]
    })
    view.rerender(<LayersInit {...props({ pluginState: hidden })} />)

    expect(inspection.reconcile).toHaveBeenCalledTimes(1)
  })

  test('tears down every resource it owns', () => {
    renderInit()

    view.unmount()

    expect(layerHits.dispose).toHaveBeenCalled()
    expect(grid.dispose).toHaveBeenCalled()
    expect(features.dispose).toHaveBeenCalled()
    expect(inspection.dispose).toHaveBeenCalled()
    expect(layerController.dispose).toHaveBeenCalled()
    expect(refs.inspection.current).toBeNull()
  })
})
