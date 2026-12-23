import { manifest } from './manifest.js'

/**
 * @param {Record<string, unknown>} [options]
 * @returns {Record<string, unknown> & { id: string, load: () => Promise<import('../types.js').PluginManifest> }}
 */
function createInfoLinksPlugin (options = {}) {
  return {
    ...options,
    id: 'gepInfoLinks',
    load: async () => /** @type {import('../types.js').PluginManifest} */ (manifest)
  }
}

export { createInfoLinksPlugin }
export default createInfoLinksPlugin
