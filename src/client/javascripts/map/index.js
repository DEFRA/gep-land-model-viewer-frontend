import InteractiveMap, { EVENTS } from '@defra/interactive-map-openlayers'
import DoubleClickZoom from 'ol/interaction/DoubleClickZoom.js'
import mapStylesPlugin from '@defra/interactive-map-openlayers/plugins/map-styles'
import searchPlugin from '@defra/interactive-map-openlayers/plugins/search'
import scaleBarPlugin from '@defra/interactive-map-openlayers/plugins/scale-bar'
import createDrawPlugin from '@defra/interactive-map-openlayers/plugins/draw'
import createLayerInteractPlugin from './plugins/createLayerInteractPlugin.jsx'
import { mapStyles } from './config/map-styles.js'
import { DEFRA_GREEN, DEFRA_GREEN_DARK, withAlpha } from './config/colours.js'
import createLayersPlugin from './plugins/layers/index.js'
import createInfoLinksPlugin from './plugins/info-links/index.js'
import createNorthIndicatorPlugin from './plugins/north-indicator/index.js'

const MAP_ID = 'land-map'
const MIN_ZOOM = 0
const MAX_ZOOM = 13
const UK_EXTENT = [-100000, 0, 800000, 1250000]
const mapElement = document.getElementById(MAP_ID)
const { styleNonce, findGeoDataUrl, guidanceUrl, satisfactionSurveyUrl, mapCenter, mapZoom, featuresMinZoom, landSummaryLoadingDelayMs } = mapElement?.closest('main')?.dataset ?? {}
const datasetId = new URLSearchParams(window.location.search).get('dataset')

const map = new InteractiveMap(MAP_ID, {
  behaviour: 'inline',
  mapProviderOptions: { zoomAlignment: 'uk' },
  mapStyle: mapStyles[0],
  mapLabel: 'Land model grid viewer',
  center: /** @type {[number, number]} */ (mapCenter?.split(',').map(Number.parseFloat)),
  zoom: Number.parseInt(mapZoom),
  minZoom: MIN_ZOOM,
  maxZoom: MAX_ZOOM,
  containerHeight: '100%',
  enableMapLoading: true,
  // Below this Layers and info panels don't fit side by side with the controls.
  minDesktopWidth: 920,
  enableMapControls: true,
  mapControlsHintText: 'A "Map controls" button opens controls for moving the map and selecting features.',
  plugins: [
    searchPlugin({
      osNamesURL: '/os/names/find?query={query}',
      showMarker: true,
      placeholder: 'Search for a location...',
      regions: ['england'],
      width: '300px',
      manifest: /** @type {import('./plugins/types.js').PluginManifest} */ ({
        buttons: [{
          id: 'search',
          mobile: { slot: 'top-left', showLabel: false, order: 2 },
          tablet: { slot: 'top-left', showLabel: true, order: 2 },
          desktop: { slot: 'top-left', showLabel: true, order: 2 }
        }],
        controls: [{
          id: 'search',
          mobile: { slot: 'top-left', order: 2 },
          tablet: { slot: 'top-left', order: 2 },
          desktop: { slot: 'top-left', order: 2 }
        }]
      })
    }),
    mapStylesPlugin({
      mapStyles,
      manifest: /** @type {import('./plugins/types.js').PluginManifest} */ ({
        buttons: [{
          id: 'mapStyles',
          mobile: { slot: 'right-top', showLabel: false, order: 4 },
          tablet: { slot: 'right-top', showLabel: false, order: 4 },
          desktop: { slot: 'right-top', showLabel: false, order: 4 }
        }],
        panels: [{
          id: 'mapStyles',
          mobile: { slot: 'drawer', modal: true, dismissible: true },
          tablet: { slot: 'map-styles-button', width: '340px', modal: true, dismissible: true },
          desktop: { slot: 'map-styles-button', width: '340px', modal: true, dismissible: true }
        }]
      })
    }),
    createLayersPlugin({
      styleNonce,
      findGeoDataUrl,
      datasetId,
      featuresMinZoom: featuresMinZoom ? Number(featuresMinZoom) : undefined,
      summaryLoadingDelayMs: landSummaryLoadingDelayMs ? Number(landSummaryLoadingDelayMs) : undefined
    }),
    createLayerInteractPlugin(),
    createDrawPlugin({
      editStroke: DEFRA_GREEN_DARK,
      editFill: withAlpha(DEFRA_GREEN, 0.1)
    }),
    createNorthIndicatorPlugin(),
    createInfoLinksPlugin({ guidanceUrl, satisfactionSurveyUrl }),
    scaleBarPlugin({ units: 'metric' })
  ]
})

map.on(EVENTS.MAP_READY, (/** @type {{ map: import('ol/Map').default }} */ { map: olMap }) => {
  const view = olMap.getView()

  view.setProperties({
    extent: UK_EXTENT,
    constrainOnlyCenter: false,
    showFullExtent: true,
    smoothExtentConstraint: true
  })

  // Snap to whole zoom levels so tiles draw at their native resolution.
  view.setConstrainResolution(true)

  // The provider registers its interactions with double-click zoom off.
  olMap.addInteraction(new DoubleClickZoom())
})
