import { describe, expect, test } from 'vitest'
import { getContentsEntries } from './contents-entries.js'

const DATASETS = [{
  id: 'woodland',
  title: 'Ancient Woodland',
  source: {
    type: 'fgb',
    styleConfig: {
      themes: [{
        label: 'Woodland',
        band: 1,
        classes: [{ label: 'One', fill: [10, 20, 30, 1] }],
        default: { label: 'Other', fill: [40, 50, 60, 1] }
      }]
    }
  }
}, {
  id: 'flood',
  title: 'Flood Zones',
  source: { type: 'wms' }
}]

function createPluginState ({ layers } = {}, datasets = DATASETS) {
  return {
    layers: (layers ?? [
      { id: 'grid', title: 'Grid squares', ready: true },
      { id: 'flood', ready: false },
      { id: 'woodland', ready: true, hidden: true }
    ]).map(layer => ({ ...datasets.find(dataset => dataset.id === layer.id), ...layer }))
  }
}

describe('Contents entries', () => {
  test('combines added datasets and summaries in display order', () => {
    const entries = getContentsEntries(createPluginState())

    expect(entries.map(({ id, hidden, loading }) => ({ id, hidden, loading }))).toEqual([
      { id: 'grid', hidden: false, loading: false },
      { id: 'flood', hidden: false, loading: true },
      { id: 'woodland', hidden: true, loading: false }
    ])
    expect(entries[0]).toMatchObject({ label: 'Grid squares', swatch: { type: 'line' } })
    expect(entries[1]).toMatchObject({ label: 'Flood Zones', swatch: { type: 'wms' } })
    expect(entries[2]).toMatchObject({
      swatch: {
        type: 'colours',
        colours: [[10, 20, 30, 1], [40, 50, 60, 1]]
      }
    })
  })

  test('shows the colours of a WMS service legend', () => {
    const legend = [{ label: 'Below 0 metres', fill: [0, 77, 168, 1] }, { label: '0 to 5 metres', fill: [255, 255, 190, 1] }]
    const [entry] = getContentsEntries(createPluginState({
      layers: [{ id: 'flood', ready: true, source: { type: 'wms', legend } }]
    }))

    expect(entry.swatch).toEqual({ type: 'colours', colours: [[0, 77, 168, 1], [255, 255, 190, 1]] })
  })

  test('keeps fill and stroke together for a single-style dataset', () => {
    const style = {
      fill: [10, 20, 30, 1],
      stroke: { color: [40, 50, 60, 1], width: 1 }
    }
    const datasets = [{
      id: 'single',
      title: 'Single style',
      source: {
        type: 'fgb',
        styleConfig: { themes: [{ label: 'Single style', band: 1, classes: [], default: style }] }
      }
    }]

    expect(getContentsEntries(createPluginState({
      layers: [{ id: 'single', ready: true }]
    }, datasets))[0].swatch).toEqual({ type: 'style', definition: style })
  })

  test('shows an empty swatch while a dataset source is loading', () => {
    expect(getContentsEntries({ layers: [{ id: 'new', title: 'New dataset', ready: false }] })[0]).toMatchObject({
      label: 'New dataset',
      loading: true,
      swatch: { type: 'colours', colours: [] }
    })
  })
})
