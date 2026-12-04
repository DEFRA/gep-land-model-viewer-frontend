import { hasOutlineOnlyClass } from './style-config.js'

const FGB_MIN_ZOOM = 7
export const DEFAULT_OPACITY = 0.5

/**
 * The data URL and default display settings for a data layer.
 *
 * @typedef {object} LayerSource
 * @property {'cog' | 'fgb' | 'wms'} type Data format or service type
 * @property {string} url Data asset URL or WMS service URL
 * @property {number} [opacity] Default layer opacity from 0 to 1
 * @property {{ themes: object[] }} [styleConfig] Themed styles for COG and FlatGeobuf sources
 * @property {number} [minZoom] First visible zoom level for FlatGeobuf detail
 * @property {{ type: 'cog', url: string }} [overview] COG underlay for a FlatGeobuf source
 * @property {string[]} [layers] WMS layer names. Fetched from capabilities when omitted or empty
 * @property {{ label: string, fill: number[] }[] | null} [legend] Legend entries the WMS service publishes for its layer
 * @property {string} [attribution] Credit displayed while the layer is visible
 */

/**
 * Builds a source from the layer's style config and available data assets.
 * @param {{ themes: object[], opacity?: number }} styleConfig Original themed style config, with an optional default opacity
 * @param {{ fgb?: string, cog?: string }} assets Available data asset URLs
 * @returns {LayerSource}
 */
export function sourceFor (styleConfig, assets) {
  if (!styleConfig.themes?.length) {
    throw new Error('Missing style themes')
  }

  const source = { opacity: styleConfig.opacity ?? DEFAULT_OPACITY, styleConfig }

  if (assets.fgb) {
    // A COG only draws fills, so datasets with outline-only classes have no overview.
    return {
      ...source,
      type: 'fgb',
      url: assets.fgb,
      minZoom: FGB_MIN_ZOOM,
      overview: assets.cog && !hasOutlineOnlyClass(styleConfig.themes) ? { type: 'cog', url: assets.cog } : undefined
    }
  }

  if (assets.cog) {
    return { ...source, type: 'cog', url: assets.cog }
  }

  throw new Error('Missing map data')
}

/**
 * Builds a source for a layer served by a web service.
 * @param {{ type: 'wms', url: string, layer: string }} service Web service configuration from the release manifest
 * @returns {LayerSource}
 */
export function serviceSourceFor (service) {
  return { type: service.type, url: service.url, layers: [service.layer], opacity: DEFAULT_OPACITY }
}
