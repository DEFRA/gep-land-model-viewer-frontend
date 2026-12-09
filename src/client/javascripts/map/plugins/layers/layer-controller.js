import { SELECTION_Z_INDEX, layerIdFor, overviewIdFor } from '../../config/layers.js'
import { supportsWebGL } from '../../webgl.js'
import { createCogLayer } from './data-layers/layers/cog.js'
import { createFlatGeobufLayer } from './data-layers/layers/fgb.js'
import { createWmsLayer } from './data-layers/layers/wms.js'
import { getLayerStyle } from './data-layers/layer-style.js'
import { isLayerStateVisible } from './reducer.js'

// OpenLayers render order, bottom to top:
// [basemap, ...Contents rows from bottom to top, fixed selection layers]
const MAX_MANAGED_LAYER_Z_INDEX = SELECTION_Z_INDEX - 1
// Puts a drawn layer, such as the grid's lines, above its own row's data
// layer and below the row above
const DRAWN_LAYER_Z_OFFSET = 0.5

function layerZIndexes (layers) {
  const step = MAX_MANAGED_LAYER_Z_INDEX / Math.max(layers.length, 1)

  return new Map(layers.map(({ id }, index) => [id, step * (layers.length - index)]))
}

function zoomFloor (layers, layerId) {
  if (layers.some(layer => layer.get('id') === overviewIdFor(layerId))) {
    return undefined
  }

  const minZoom = layers.find(layer => layer.get('id') === layerId)?.getMinZoom()
  return minZoom !== undefined && minZoom !== -Infinity ? minZoom + 1 : undefined
}

function wmsLayerNames (layerConfig, layers) {
  if (layerConfig.source.type !== 'wms') {
    return undefined
  }

  const names = layers[0]?.getSource()?.getParams()?.LAYERS
  return names ? names.split(',') : undefined
}

async function createMapLayers (layerConfig, map, style, hasDrawnLayer) {
  const layerId = layerIdFor(layerConfig)
  const { type } = layerConfig.source
  if ((type === 'cog' || type === 'fgb') && !supportsWebGL()) {
    if (type === 'cog' && hasDrawnLayer) {
      // The grid's canvas layer can still draw outlines and select cells using the source metadata.
      return { layers: [] }
    }
    throw new Error('This data layer requires WebGL')
  }

  switch (type) {
    case 'cog':
      return createCogLayer(layerConfig, layerId, style)
    case 'fgb':
      return createFlatGeobufLayer(layerConfig, layerId, map, style)
    case 'wms':
      return createWmsLayer(layerConfig, layerId, style)
    default:
      return null
  }
}

function metadataFor (layerConfig, layers) {
  const metadata = { source: layerConfig.source, minZoom: zoomFloor(layers, layerIdFor(layerConfig)) }
  const layerNames = wmsLayerNames(layerConfig, layers)

  return layerNames ? { ...metadata, wmsLayerNames: layerNames } : metadata
}

function syncVisibilityAndOrder (layers, layerState, zIndex) {
  const visible = isLayerStateVisible(layerState)

  if (zIndex !== undefined) {
    for (const layer of layers) {
      layer.setZIndex(zIndex)
    }
  }

  for (const layer of layers) {
    layer.setVisible(visible)
  }
}

function syncStyle (loadedLayer, layerState) {
  const { layerConfig, applyStyle, setOpacity } = loadedLayer
  const { theme, overrides, styleConfig, opacity } = getLayerStyle({ ...layerState, source: layerConfig.source })

  if (theme && (theme !== loadedLayer.theme || overrides !== loadedLayer.overrides)) {
    applyStyle?.(styleConfig)
  }

  if (opacity !== loadedLayer.opacity) {
    setOpacity?.(opacity)
  }

  loadedLayer.theme = theme
  loadedLayer.overrides = overrides
  loadedLayer.opacity = opacity
}

function removeMapLayers (map, layers) {
  for (const layer of layers) {
    map.removeLayer(layer)
  }
}

function addMapLayers (map, mapLayers, hasDrawnLayer, signal) {
  if (!mapLayers || (!mapLayers.layers.length && !hasDrawnLayer)) {
    throw new Error('No OpenLayers layers were created')
  }

  const { layers } = mapLayers
  if (signal.aborted) {
    removeMapLayers(map, layers)
    return false
  }

  for (const layer of layers) {
    layer.setVisible(false)
  }

  for (const layer of layers) {
    map.addLayer(layer)
  }

  return true
}

function createLayerLoader ({ map, drawnLayers, loadLayer, onLayerFailed, watchLayerLoading, loadedLayersById, loadingLayerIds, signal, getLayerState, getZIndex, notifyLoaded }) {
  return async function ensureLoaded (id, layerUrl) {
    if (loadedLayersById.has(id) || loadingLayerIds.has(id)) {
      return
    }

    loadingLayerIds.add(id)

    try {
      const layerConfig = await loadLayer(id, layerUrl, signal)
      if (signal.aborted) {
        return
      }

      const style = getLayerStyle({ ...getLayerState(id), source: layerConfig.source })
      const hasDrawnLayer = Boolean(drawnLayers[id])
      const mapLayers = await createMapLayers(layerConfig, map, style, hasDrawnLayer)
      if (!addMapLayers(map, mapLayers, hasDrawnLayer, signal)) {
        return
      }

      const { layers } = mapLayers
      const loadedLayer = {
        layerConfig,
        ...mapLayers,
        stopWatching: watchLayerLoading?.(id, layers, mapLayers.watchViewportLoading),
        theme: style.theme,
        overrides: style.overrides,
        opacity: style.opacity,
        metadata: metadataFor(layerConfig, layers)
      }
      loadedLayersById.set(id, loadedLayer)
      const layerState = getLayerState(id)
      syncStyle(loadedLayer, layerState)
      syncVisibilityAndOrder(layers, layerState, getZIndex(id))
      notifyLoaded(id, loadedLayer.metadata, layerState)
    } catch (error) {
      if (!signal.aborted && getLayerState(id)) {
        console.error(`Failed to load data layer ${id}`, error)
        onLayerFailed(id)
      }
    } finally {
      loadingLayerIds.delete(id)
    }
  }
}

/**
 * @param {object} options
 * @param {import('ol/Map.js').default} options.map
 * @param {Record<string, { setVisible: (visible: boolean) => void, setZIndex: (index: number) => void }>} options.drawnLayers
 * @param {typeof import('./data-layers/api.js').loadLayer} options.loadLayer
 * @param {(id: string, metadata: object) => void} options.onLayerLoaded
 * @param {(id: string) => void} options.onLayerFailed
 * @param {(id: string, layers: import('ol/layer/Layer.js').default[], watchViewportLoading?: (onChange: (loading: boolean) => void) => () => void) => (() => void) | undefined} [options.watchLayerLoading]
 */
export function createLayerController ({ map, drawnLayers, loadLayer, onLayerLoaded, onLayerFailed, watchLayerLoading }) {
  const loadedLayersById = new Map()
  const loadingLayerIds = new Set()
  let layerStatesById = new Map()
  let zIndexesById = new Map()
  let disposed = false
  const controller = new AbortController()

  function notifyLoaded (id, metadata, layerState) {
    if (!layerState || layerState.ready) {
      return
    }

    onLayerLoaded(id, metadata)
  }

  const ensureLoaded = createLayerLoader({
    map,
    drawnLayers,
    loadLayer,
    onLayerFailed,
    watchLayerLoading,
    loadedLayersById,
    loadingLayerIds,
    signal: controller.signal,
    getLayerState: id => layerStatesById.get(id),
    getZIndex: id => zIndexesById.get(id),
    notifyLoaded
  })

  function syncDrawnLayers () {
    for (const [id, drawn] of Object.entries(drawnLayers)) {
      const layerState = layerStatesById.get(id)
      const zIndex = zIndexesById.get(id)

      if (zIndex !== undefined) {
        drawn.setZIndex(zIndex + DRAWN_LAYER_Z_OFFSET)
      }
      drawn.setVisible(isLayerStateVisible(layerState))
    }
  }

  function sync (layerStates) {
    if (disposed) {
      return
    }

    layerStatesById = new Map(layerStates.map(layer => [layer.id, layer]))
    zIndexesById = layerZIndexes(layerStates)

    syncDrawnLayers()

    for (const [id, loadedLayer] of loadedLayersById) {
      const layerState = layerStatesById.get(id)
      syncStyle(loadedLayer, layerState)
      syncVisibilityAndOrder(loadedLayer.layers, layerState, zIndexesById.get(id))
      notifyLoaded(id, loadedLayer.metadata, layerState)
    }

    for (const { id, layerUrl } of layerStates) {
      if (layerUrl) {
        ensureLoaded(id, layerUrl)
      }
    }
  }

  function dispose () {
    if (disposed) {
      return
    }

    disposed = true
    controller.abort()
    for (const { layers, stopWatching } of loadedLayersById.values()) {
      stopWatching?.()
      removeMapLayers(map, layers)
    }
    loadedLayersById.clear()
    loadingLayerIds.clear()
    layerStatesById.clear()
  }

  return { sync, dispose }
}
