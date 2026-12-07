import TileState from 'ol/TileState.js'
import DataTileSource from 'ol/source/DataTile.js'
import VectorSource from 'ol/source/Vector.js'

/**
 * @param {import('ol/layer/Layer.js').default[]} layers
 * @param {(loading: boolean) => void} onChange
 */
export function watchSummaryLayerLoading (layers, onChange) {
  const loadingSources = new Set()
  const cleanups = []

  for (const layer of layers) {
    const source = layer.getSource()
    if (!(source instanceof VectorSource || source instanceof DataTileSource)) {
      continue
    }

    const setLoading = (loading) => {
      const wasLoading = loadingSources.size > 0
      if (loading) {
        loadingSources.add(source)
      } else {
        loadingSources.delete(source)
      }
      const isLoading = loadingSources.size > 0
      if (wasLoading !== isLoading) {
        onChange(isLoading)
      }
    }

    if (source instanceof VectorSource) {
      /** @type {Array<'featuresloadstart' | 'featuresloadend' | 'featuresloaderror'>} */
      const events = ['featuresloadstart', 'featuresloadend', 'featuresloaderror']
      const update = () => setLoading(Boolean(source.loading))
      source.on(events, update)
      cleanups.push(() => source.un(events, update))
    } else {
      // An evicted tile can become empty without emitting a source load-end event.
      const tiles = new Map()
      const start = ({ tile }) => {
        if (tiles.has(tile)) {
          return
        }

        const stop = () => tile.removeEventListener('change', update)
        const update = () => {
          if (tile.getState() !== TileState.LOADING) {
            stop()
            tiles.delete(tile)
            setLoading(tiles.size > 0)
          }
        }
        tile.addEventListener('change', update)
        tiles.set(tile, stop)
        setLoading(true)
      }
      source.on('tileloadstart', start)
      cleanups.push(() => {
        source.un('tileloadstart', start)
        tiles.forEach(stop => stop())
      })
    }
  }

  return () => cleanups.forEach(cleanup => cleanup())
}
