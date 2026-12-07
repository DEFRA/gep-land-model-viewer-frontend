import ImageLayer from 'ol/layer/Image.js'
import ImageWMS from 'ol/source/ImageWMS.js'
import { colourForHex } from '../../../../config/colours.js'
import { EPSG_27700 } from '../../constants.js'
import { hasVisibleFill } from '../style-config.js'

const capabilitiesCache = new Map()

export function resetCapabilitiesCache () {
  capabilitiesCache.clear()
}

/**
 * @param {string} wmsUrl
 * @param {Record<string, string>} params
 * @returns {string}
 */
export function wmsRequestUrl (wmsUrl, params) {
  const url = new URL(wmsUrl)
  for (const [name, value] of Object.entries({ SERVICE: 'WMS', VERSION: '1.3.0', ...params })) {
    url.searchParams.set(name, value)
  }

  return url.href
}

export async function fetchWmsLayerNames (wmsUrl) {
  if (capabilitiesCache.has(wmsUrl)) {
    return capabilitiesCache.get(wmsUrl)
  }

  try {
    const res = await fetch(wmsRequestUrl(wmsUrl, { REQUEST: 'GetCapabilities' }))
    if (!res.ok) {
      return []
    }

    const text = await res.text()
    const doc = new DOMParser().parseFromString(text, 'text/xml')
    const names = [...doc.querySelectorAll('Layer[queryable="1"] > Name')]
      .map(el => el.textContent)
      .filter(Boolean)

    if (names.length) {
      capabilitiesCache.set(wmsUrl, names)
    }
    return names
  } catch {
    return []
  }
}

function colourMapLegend (legend) {
  return legend.Legend
    .flatMap(layer => layer.rules)
    .flatMap(rule => rule.symbolizers)
    .flatMap(symbolizer => symbolizer.Raster?.colormap?.entries ?? [])
    .map(entry => ({ label: entry.label ?? entry.quantity, fill: [...colourForHex(entry.color), Number.parseFloat(entry.opacity ?? '1')] }))
    .filter(hasVisibleFill)
}

/**
 * Reads the colour map legend of a raster WMS layer from GeoServer's JSON legend.
 *
 * @param {string} wmsUrl
 * @param {string} layerName
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ label: string, fill: number[] }[] | null>} null when the layer has no colour map or the legend cannot be read
 */
export async function fetchWmsLegend (wmsUrl, layerName, signal) {
  try {
    const res = await fetch(wmsRequestUrl(wmsUrl, { REQUEST: 'GetLegendGraphic', LAYER: layerName, FORMAT: 'application/json' }), { signal })
    const legend = res.ok ? colourMapLegend(await res.json()) : []

    return legend.length ? legend : null
  } catch (error) {
    if (signal?.aborted) {
      throw error
    }

    return null
  }
}

/**
 * Creates an image layer for a WMS source, discovering the layer names via
 * GetCapabilities when the source does not state them.
 *
 * @param {object} layerConfig Layer config with a wms source
 * @param {string} layerId Map layer id
 * @param {object} presentation Resolved layer opacity
 * @returns Map layers, or null when no queryable layers were found
 */
export async function createWmsLayer (layerConfig, layerId, { opacity }) {
  const layerNames = layerConfig.source.layers?.length
    ? layerConfig.source.layers
    : await fetchWmsLayerNames(layerConfig.source.url)

  if (!layerNames.length) {
    return null
  }

  const params = {
    LAYERS: layerNames.join(','),
    FORMAT: 'image/png',
    TRANSPARENT: true,
    CRS: EPSG_27700
  }

  const layer = new ImageLayer({
    properties: { id: layerId, wms: true },
    source: new ImageWMS({
      url: layerConfig.source.url,
      params,
      attributions: layerConfig.source.attribution,
      serverType: 'geoserver',
      ratio: 1.5,
      crossOrigin: 'anonymous'
    }),
    opacity
  })

  return {
    layers: [layer],
    applyStyle (_styleConfig) {
      throw new Error('WMS styling is not supported')
    },
    setOpacity: next => layer.setOpacity(next)
  }
}

export function getSourceUrl (source) {
  return source.getUrls?.()?.[0] ?? source.getUrl?.()
}

export function getVisibleWmsLayers (map) {
  return map.getLayers().getArray()
    .filter(layer =>
      layer.get('wms') &&
      layer.getVisible() &&
      layer.getSource()?.getParams()?.LAYERS &&
      getSourceUrl(layer.getSource())
    )
}
