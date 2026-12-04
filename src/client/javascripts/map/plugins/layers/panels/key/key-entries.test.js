import { describe, expect, test } from 'vitest'
import { getKeyEntries } from './key-entries.js'

const STYLE_CONFIG = {
  classes: [{ label: 'Bog', fill: [194, 158, 215, 1] }, {
    label: 'Outlined site',
    fill: [178, 102, 204, 1],
    stroke: { color: [112, 48, 135, 1], width: 1.25 }
  }, {
    label: 'Hidden class',
    fill: [255, 0, 0, 1],
    visible: false
  }]
}

const DATASETS = [{
  id: 'flood',
  title: 'Flood Zones',
  source: { type: 'wms', url: '/wms' }
}, {
  id: 'habitats',
  title: 'Habitats',
  source: { type: 'fgb', styleConfig: { themes: [{ label: 'Habitat', band: 1, ...STYLE_CONFIG }] } }
}]

function createPluginState ({ layers } = {}) {
  return {
    layers: (layers ?? [
      { id: 'habitats', ready: true },
      { id: 'flood', ready: true, wmsLayerNames: ['zone_2', 'zone_3'] }
    ]).map(layer => ({ ...DATASETS.find(dataset => dataset.id === layer.id), ...layer }))
  }
}

describe('getKeyEntries', () => {
  test('follows Contents order across WMS and styled datasets', () => {
    expect(getKeyEntries(createPluginState())).toEqual([{
      type: 'style',
      id: 'habitats',
      label: 'Habitats',
      styles: [STYLE_CONFIG.classes[0], STYLE_CONFIG.classes[1]]
    }, {
      type: 'wms',
      id: 'flood',
      label: 'Flood Zones',
      baseUrl: '/wms',
      layerNames: ['zone_2', 'zone_3']
    }])
  })

  test('excludes hidden and loading layers', () => {
    expect(getKeyEntries(createPluginState({
      layers: [
        { id: 'flood', ready: false },
        { id: 'habitats', ready: true, hidden: true }
      ]
    }))).toEqual([])
  })

  test('excludes the grid', () => {
    expect(getKeyEntries({
      layers: [{
        id: 'grid',
        title: 'Grid squares',
        ready: true,
        source: { type: 'cog', styleConfig: { themes: [{ label: 'Grid squares', type: 'uniform', band: 1, classes: [{ bandValue: 1, label: 'Grid square', fill: [0, 133, 49, 1] }] }] } }
      }]
    })).toEqual([])
  })

  test('lists the legend a WMS service publishes in place of its legend image', () => {
    const legend = [{ label: 'Below 0 metres', fill: [0, 77, 168, 1] }, { label: '0 to 5 metres', fill: [255, 255, 190, 1] }]

    expect(getKeyEntries(createPluginState({
      layers: [{ id: 'flood', ready: true, wmsLayerNames: ['Elevation'], source: { type: 'wms', url: '/wms', legend } }]
    }))).toEqual([{ type: 'style', id: 'flood', label: 'Flood Zones', styles: legend }])
  })

  test('omits a WMS entry whose loading result has no layer names', () => {
    expect(getKeyEntries(createPluginState({
      layers: [{ id: 'flood', ready: true }]
    }))).toEqual([])
  })
})
