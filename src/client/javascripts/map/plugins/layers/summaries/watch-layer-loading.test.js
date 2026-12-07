import { expect, test, vi } from 'vitest'
import Tile from 'ol/Tile.js'
import TileState from 'ol/TileState.js'
import DataTileSource from 'ol/source/DataTile.js'
import { TileSourceEvent } from 'ol/source/Tile.js'
import { watchSummaryLayerLoading } from './watch-layer-loading.js'

test('keeps loading until the last tile finishes or is removed from the cache', () => {
  const source = new DataTileSource({})
  const onChange = vi.fn()
  const stop = watchSummaryLayerLoading([{ getSource: () => source }], onChange)
  const tile = new Tile([0, 0, 0], TileState.LOADING)
  const evicted = new Tile([0, 0, 1], TileState.LOADING)
  const start = tile => source.dispatchEvent(new TileSourceEvent('tileloadstart', tile))

  start(tile)
  start(evicted)
  tile.setState(TileState.LOADED)
  expect(onChange.mock.calls).toEqual([[true]])

  evicted.release()
  expect(onChange.mock.calls).toEqual([[true], [false]])

  stop()
  start(new Tile([0, 0, 2], TileState.LOADING))
  expect(onChange).toHaveBeenCalledTimes(2)
})
