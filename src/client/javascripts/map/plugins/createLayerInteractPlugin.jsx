import { useEffect, useMemo, useRef } from 'react'
import createInteractPlugin from '@defra/interactive-map-openlayers/plugins/interact'
import { SELECT_MAP_TARGET } from './layers/constants.js'

const zoomSlot = { slot: 'right-top', showLabel: false }
const mapControlsSlot = { ...zoomSlot, order: 101 }

// Interactive Map normally hides the standalone zoom buttons when Map controls is enabled.
// Re-register them in the toolbar. Core still evaluates their enabled state by ID.
const zoomButtons = [
  { id: 'zoomIn', label: 'Zoom in', iconId: 'plus' },
  { id: 'zoomOut', label: 'Zoom out', iconId: 'minus' }
].map(({ id, label, iconId }) => ({
  id,
  label,
  iconId,
  group: { label: 'Zoom controls', slotOrder: 0 },
  keepFocus: true,
  onClick: (_event, { mapProvider, appConfig }) => mapProvider[id](appConfig.zoomDelta),
  mobile: zoomSlot,
  tablet: zoomSlot,
  desktop: zoomSlot
}))

function setMapControlsExpanded (dispatch, isExpanded) {
  dispatch({ type: 'TOGGLE_BUTTON_EXPANDED', payload: { id: 'mapControls', isExpanded } })
}

const mapControlsButton = {
  id: 'mapControls',
  label: 'Map controls',
  iconId: 'move',
  keepFocus: true,
  isExpanded: false,
  ariaControls: ({ appConfig }) => `${appConfig.id}-map-controls-content`,
  enableWhen: ({ mapState }) => mapState.isMapReady,
  onClick: (_event, { appState }) => setMapControlsExpanded(appState.dispatch, !appState.expandedButtons.has('mapControls')),
  mobile: mapControlsSlot,
  tablet: mapControlsSlot,
  desktop: mapControlsSlot
}

function useCloseOnEscape (appConfig, appState, isDrawing) {
  const { appContainerRef } = appState.layoutRefs
  const isOpen = appState.expandedButtons.has('mapControls')

  useEffect(() => {
    if (!isOpen || isDrawing) {
      return undefined
    }
    const container = appContainerRef.current
    const handleEscape = (event) => {
      if (event.key !== 'Escape' || event.repeat || !event.target.closest('[data-map-keyboard-scope], .im-c-map-button--select-at-target, .im-c-map-button--map-controls')) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      setMapControlsExpanded(appState.dispatch, false)
      requestAnimationFrame(() => document.getElementById(`${appConfig.id}-map-controls`)?.focus())
    }
    container?.addEventListener('keydown', handleEscape)
    return () => container?.removeEventListener('keydown', handleEscape)
  }, [isOpen, isDrawing, appConfig.id, appState.dispatch, appContainerRef])
}

/**
 * @param {import('preact').ComponentType<any>} InteractInit
 * @param {Record<string, Function>} api
 */
function withLayerInspection (InteractInit, { enable, disable }) {
  return function LayerInteractInit (props) {
    const { appConfig, appState, mapState, pluginState, services } = props
    const isDrawing = appState.applicationModeEntries.some(({ id }) => id === 'draw')
    const { appContainerRef, viewportRef } = appState.layoutRefs
    const { eventBus } = services
    const { crossHair, isMapReady } = mapState
    const crossHairRef = useRef(crossHair)
    crossHairRef.current = crossHair

    useCloseOnEscape(appConfig, appState, isDrawing)

    const shouldEnable = isMapReady && !isDrawing
    useEffect(() => {
      if (shouldEnable === pluginState.enabled) {
        return
      }

      const update = shouldEnable ? enable : disable
      update(props)
    }, [shouldEnable, pluginState.enabled])

    // Interact calls getDetail for Select, Enter on the viewport, and clicking the crosshair.
    // Route those target activations to the app's hit sources, which also query raster and WMS.
    const target = useMemo(() => Object.create(crossHair, {
      getDetail: {
        value: () => {
          const detail = crossHairRef.current.getDetail()
          const focused = document.activeElement
          const trigger = focused instanceof HTMLElement && appContainerRef.current?.contains(focused)
            ? focused
            : viewportRef.current
          eventBus.emit(SELECT_MAP_TARGET, detail.coords, trigger)
          return detail
        }
      },
      // Interact sets activate on the crosshair object rendered by the map.
      activate: {
        get: () => crossHair.activate,
        set: (callback) => { crossHair.activate = callback }
      }
    }), [crossHair, appContainerRef, viewportRef, eventBus])

    return <InteractInit {...props} mapState={{ ...mapState, crossHair: target }} />
  }
}

export default function createLayerInteractPlugin () {
  const plugin = createInteractPlugin({
    interactionModes: ['selectFeature'],
    // Inspection owns layer queries. Interact supplies the target and its selection inputs.
    layers: [],
    touchTarget: false,
    manifest: /** @type {import('./types.js').PluginManifest} */ ({
      buttons: [...zoomButtons, mapControlsButton, { id: 'selectAtTarget', keepFocus: true }]
    })
  })

  return {
    ...plugin,
    load: async () => {
      const manifest = await plugin.load()
      return { ...manifest, InitComponent: withLayerInspection(manifest.InitComponent, manifest.api) }
    }
  }
}
