import { manifest } from './manifest.js'

/**
 * @typedef {Record<string, unknown> & {
 *   styleNonce?: string
 *   findGeoDataUrl?: string
 *   datasetId?: string | null
 *   featuresMinZoom?: number
 *   summaryLoadingDelayMs?: number
 * }} LayersPluginOptions
 */

/**
 * @param {LayersPluginOptions} [options]
 */
export default function createPlugin (options = {}) {
  return {
    ...options,
    id: 'gepLayers',
    load: async () => /** @type {import('../types.js').PluginManifest} */ (manifest)
  }
}
