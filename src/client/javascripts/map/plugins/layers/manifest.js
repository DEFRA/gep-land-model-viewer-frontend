import LayersIcon from '@lucide/icons/icons/layers'
import VectorPolygonIcon from '@lucide/icons/icons/vector-polygon'
import { lucideIconContent } from '../../lucide-icon-content.js'
import { initialState, actions, INSPECTION_STATUS, isLayerStateVisible } from './reducer.js'
import { LayersInit } from './LayersInit.jsx'
import { LayersPanel } from './panels/layers/LayersPanel.jsx'
import { KeyPanel } from './panels/key/KeyPanel.jsx'
import { ContentsPanel } from './panels/contents/ContentsPanel.jsx'
import { InfoPanel } from './panels/info/InfoPanel.jsx'
import { DatasetInfoPanel } from './panels/dataset-info/DatasetInfoPanel.jsx'
import { ZoomWarning } from './controls/ZoomWarning.jsx'
import { CONTENTS_PANEL_ID, DATASET_INFO_PANEL_ID, INFO_PANEL_ID } from './constants.js'
import { editableStyleEntries } from './data-layers/style-config.js'
import { getLayerStyle } from './data-layers/layer-style.js'
import { SUMMARIES } from './summaries/config.js'

function contentsPanelTitle ({ pluginState, appState }) {
  const { editingLayer, layers } = pluginState
  if (!editingLayer) {
    return 'Contents'
  }

  const layer = layers.find(candidate => candidate.id === editingLayer.id)
  if (!layer?.ready || !layer.source) {
    return 'Contents'
  }

  if (appState.breakpoint === 'mobile' && editingLayer.colourKey) {
    return editableStyleEntries(getLayerStyle(layer).styleConfig)
      .find(entry => entry.key === editingLayer.colourKey)?.definition.label ?? 'Edit layer'
  }

  return 'Edit layer'
}

/** @returns {string | undefined} Why area select is disabled */
function selectAreaUnavailable ({ mapState, pluginState }) {
  const summary = pluginState.layers.find(layer => SUMMARIES.some(({ id }) => id === layer.id))
  if (!isLayerStateVisible(summary)) {
    return 'Turn on Grid squares or Features in Land summary first'
  }

  if (mapState.zoom < summary.minZoom) {
    return 'Zoom in to see Features first'
  }

  return undefined
}

function infoPanelTitle ({ status, hits, hit, selection }) {
  if (selection) {
    return selection.title
  }

  if (hit) {
    return hit.panelTitle ?? hit.label
  }

  if (status === INSPECTION_STATUS.LIST) {
    return `${hits.length} layers selected`
  }

  if (status === INSPECTION_STATUS.SEARCHING) {
    return 'Loading details'
  }

  if (status === INSPECTION_STATUS.DETAIL_ERROR) {
    return 'Could not load details'
  }

  if (status === INSPECTION_STATUS.EMPTY) {
    return 'No information found'
  }

  return undefined
}

const topLeftButton = {
  slot: 'top-left',
  showLabel: true
}

const sidePanel = {
  slot: 'side',
  open: false,
  modal: false,
  width: 'clamp(300px, 28cqi, 360px)',
  dismissible: true,
  showLabel: false
}

const drawerPanel = {
  slot: 'drawer',
  open: false,
  modal: true,
  dismissible: true
}

const bannerSlot = {
  slot: 'banner'
}

const keyPanel = {
  slot: 'left-top',
  open: false,
  modal: false,
  width: '450px',
  dismissible: true
}

const infoPanel = {
  slot: 'right-top',
  open: false,
  modal: false,
  width: 'var(--app-map-info-panel-width)',
  dismissible: true
}

const contentsPanel = {
  slot: 'gep-contents-button',
  open: false,
  modal: false,
  width: 'var(--app-map-contents-panel-width)',
  dismissible: true
}

const datasetInfoPanel = {
  slot: 'middle',
  modal: true,
  dismissible: true,
  width: '600px'
}

export const manifest = {
  InitComponent: LayersInit,

  reducer: {
    initialState,
    actions
  },

  buttons: [{
    id: 'gepLayers',
    label: 'Layers',
    panelId: 'gepLayers',
    iconId: 'gepLayersIcon',
    enableWhen: ({ mapState }) => mapState.isMapReady,
    // Hide the button while its panel is open.
    hiddenWhen: ({ appState }) => Boolean(appState.openPanels?.gepLayers),
    mobile: { ...topLeftButton, showLabel: false, order: 1 },
    tablet: { ...topLeftButton, order: 1 },
    desktop: { ...topLeftButton, order: 1 }
  }, {
    id: 'gepKey',
    label: 'Key',
    panelId: 'gepKey',
    iconId: 'gepKeyIcon',
    enableWhen: ({ mapState }) => mapState.isMapReady,
    mobile: { ...topLeftButton, showLabel: false, order: 3 },
    tablet: { ...topLeftButton, order: 3 },
    desktop: { ...topLeftButton, order: 3 }
  }, {
    id: CONTENTS_PANEL_ID,
    label: 'Contents',
    panelId: CONTENTS_PANEL_ID,
    enableWhen: ({ mapState }) => mapState.isMapReady,
    mobile: { slot: 'right-top', showLabel: true, order: 1 },
    tablet: { slot: 'top-right', showLabel: true, order: 1 },
    desktop: { slot: 'top-right', showLabel: true, order: 1 }
  }, {
    id: 'gepSelectArea',
    label: 'Select an area',
    iconId: 'gepSelectAreaIcon',
    enableWhen: context => context.mapState.isMapReady && !selectAreaUnavailable(context),
    description: selectAreaUnavailable,
    onClick: (_event, { services }) => services.getPlugin('draw')?.newPolygon(crypto.randomUUID()),
    mobile: { slot: 'right-top', showLabel: false, order: 100 },
    tablet: { slot: 'right-top', showLabel: false, order: 100 },
    desktop: { slot: 'right-top', showLabel: false, order: 100 }
  }],

  panels: [{
    id: 'gepLayers',
    label: 'Layers',
    mobile: { ...drawerPanel, showLabel: false },
    tablet: { ...drawerPanel, showLabel: false },
    desktop: sidePanel,
    render: LayersPanel
  }, {
    id: 'gepKey',
    label: 'Key',
    mobile: drawerPanel,
    tablet: keyPanel,
    desktop: keyPanel,
    render: KeyPanel
  }, {
    id: CONTENTS_PANEL_ID,
    label: contentsPanelTitle,
    mobile: drawerPanel,
    tablet: contentsPanel,
    desktop: contentsPanel,
    render: ContentsPanel
  }, {
    id: INFO_PANEL_ID,
    label: ({ pluginState }) => infoPanelTitle(pluginState.inspection),
    mobile: drawerPanel,
    tablet: drawerPanel,
    desktop: infoPanel,
    render: InfoPanel
  }, {
    id: DATASET_INFO_PANEL_ID,
    label: ({ appState }) => appState.openPanels[DATASET_INFO_PANEL_ID]?.props.title ?? 'Dataset information',
    mobile: drawerPanel,
    tablet: datasetInfoPanel,
    desktop: datasetInfoPanel,
    render: DatasetInfoPanel
  }],

  controls: [{
    id: 'gepZoomWarning',
    label: 'Layer visibility warning',
    mobile: bannerSlot,
    tablet: bannerSlot,
    desktop: bannerSlot,
    render: ZoomWarning
  }],

  icons: [{
    id: 'gepLayersIcon',
    svgContent: lucideIconContent(LayersIcon)
  }, {
    id: 'gepKeyIcon',
    // Match DEFRA interactive-map's map-key icon.
    svgContent: '<g stroke-width="2"><path d="M13 5h8m-8 7h8m-8 7h8"/><circle cx="6" cy="17.25" r="3.25"/><path d="M3.083 9.313c-.01.001-.02.001-.03.001-.303 0-.553-.25-.553-.553a.55.55 0 0 1 .089-.3l2.943-4.676c.097-.175.283-.284.483-.284.186 0 .361.094.463.25l2.924 4.693a.55.55 0 0 1 .099.316c0 .303-.248.552-.551.553H3.084z"/></g>'
  }, {
    id: 'gepSelectAreaIcon',
    svgContent: lucideIconContent(VectorPolygonIcon)
  }]
}
