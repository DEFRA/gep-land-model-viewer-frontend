import { authenticatedFetch } from '../../../authenticated-fetch.js'
import { serviceSourceFor, sourceFor } from './source.js'
import { matchThemeFieldsToFgbColumns } from './layers/fgb-columns.js'
import { fetchWmsLegend } from './layers/wms.js'

/**
 * @typedef {object} FileLayerResponse
 * @property {string | null} manifestVersion S3 version ID of manifest.json, null when unavailable
 * @property {string} generatedAt When the pipeline published the release
 * @property {{ themes: object[] }} styleConfig
 * @property {{ cog?: string, fgb?: string }} assets Asset URLs pinned to the release's file versions
 */

/**
 * @typedef {object} ServiceLayerResponse
 * @property {string | null} manifestVersion S3 version ID of manifest.json, null when unavailable
 * @property {string} generatedAt When the pipeline published the release
 * @property {{ type: 'wms', url: string, layer: string }} service Web service configuration
 */

/** @typedef {FileLayerResponse | ServiceLayerResponse} LayerResponse */

export async function getJson (url, signal) {
  const response = await authenticatedFetch(url, { signal })
  if (!response.ok) {
    throw new Error(`Request failed (${response.status})`)
  }

  return response.json()
}

/**
 * @param {string} id
 * @param {string} url
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ id: string, source: import('./source.js').LayerSource }>}
 */
export async function loadLayer (id, url, signal) {
  /** @type {LayerResponse} */
  const layer = await getJson(url, signal)
  if ('service' in layer) {
    const { service } = layer
    return { id, source: { ...serviceSourceFor(service), legend: await fetchWmsLegend(service.url, service.layer, signal) } }
  }

  const source = sourceFor(layer.styleConfig, layer.assets)

  return { id, source: source.type === 'fgb' ? await matchThemeFieldsToFgbColumns(source) : source }
}
