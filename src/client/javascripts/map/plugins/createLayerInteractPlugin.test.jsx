// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/preact'
import { afterEach, describe, expect, test, vi } from 'vitest'
import createLayerInteractPlugin from './createLayerInteractPlugin.jsx'
import { SELECT_MAP_TARGET } from './layers/constants.js'

const { InteractInit, enable, disable } = vi.hoisted(() => ({
  InteractInit: vi.fn(() => null),
  enable: vi.fn(),
  disable: vi.fn()
}))

vi.mock('@defra/interactive-map-openlayers/plugins/interact', () => ({
  default: options => ({
    ...options,
    id: 'interact',
    load: async () => ({ InitComponent: InteractInit, api: { enable, disable } })
  })
}))

async function mountInteract () {
  const { InitComponent } = await createLayerInteractPlugin().load()
  const map = document.createElement('div')
  const viewport = document.createElement('div')
  viewport.tabIndex = 0
  viewport.dataset.mapKeyboardScope = ''
  const trigger = document.createElement('button')
  trigger.id = 'land-map-map-controls'
  const unrelated = document.createElement('button')
  map.append(viewport, trigger, unrelated)
  document.body.append(map)

  const crossHair = { getDetail: vi.fn(() => ({ coords: [4, 8] })) }
  const props = {
    appConfig: { id: 'land-map' },
    appState: {
      applicationModeEntries: [],
      expandedButtons: new Set(),
      layoutRefs: { appContainerRef: { current: map }, viewportRef: { current: viewport } },
      dispatch: vi.fn()
    },
    mapState: { crossHair, isMapReady: false },
    pluginState: { enabled: false },
    services: { eventBus: { emit: vi.fn() } }
  }
  const { rerender, unmount } = render(<InitComponent {...props} />)

  return {
    props,
    viewport,
    trigger,
    unrelated,
    unmount,
    rerender: () => rerender(<InitComponent {...props} />)
  }
}

afterEach(() => {
  document.body.replaceChildren()
})

describe('map feature interaction', () => {
  test('enables interaction when ready, suspends it during drawing and resumes afterwards', async () => {
    const { props, rerender } = await mountInteract()
    expect(enable).not.toHaveBeenCalled()
    expect(disable).not.toHaveBeenCalled()

    props.mapState.isMapReady = true
    rerender()
    expect(enable).toHaveBeenCalledOnce()
    props.pluginState.enabled = true
    rerender()
    expect(enable).toHaveBeenCalledOnce()

    props.appState.applicationModeEntries = [{ id: 'draw' }]
    rerender()
    expect(disable).toHaveBeenCalledOnce()
    props.pluginState.enabled = false
    rerender()
    expect(disable).toHaveBeenCalledOnce()

    props.appState.applicationModeEntries = []
    rerender()
    expect(enable).toHaveBeenCalledTimes(2)
  })

  test('forwards target coordinates and the element to return focus to', async () => {
    const { props, viewport, trigger, rerender } = await mountInteract()
    const { crossHair } = InteractInit.mock.lastCall[0].mapState
    trigger.focus()
    expect(crossHair.getDetail()).toEqual({ coords: [4, 8] })
    expect(props.services.eventBus.emit).toHaveBeenLastCalledWith(SELECT_MAP_TARGET, [4, 8], trigger)

    const newCrossHair = { getDetail: () => ({ coords: [9, 12] }) }
    props.mapState.crossHair = newCrossHair
    rerender()
    trigger.blur()
    expect(crossHair.getDetail()).toEqual({ coords: [9, 12] })
    expect(props.services.eventBus.emit).toHaveBeenLastCalledWith(SELECT_MAP_TARGET, [9, 12], viewport)

    const currentTarget = InteractInit.mock.lastCall[0].mapState.crossHair
    currentTarget.activate = vi.fn()
    expect(newCrossHair.activate).toBe(currentTarget.activate)
  })

  test('closes open controls on Escape from the map and returns focus to their trigger', async () => {
    const { props, viewport, trigger, unrelated, rerender, unmount } = await mountInteract()
    const { dispatch, expandedButtons } = props.appState
    const escape = { key: 'Escape' }
    fireEvent.keyDown(viewport, escape)
    expect(dispatch).not.toHaveBeenCalled()

    expandedButtons.add('mapControls')
    rerender()
    fireEvent.keyDown(viewport, { key: 'Enter' })
    fireEvent.keyDown(viewport, { ...escape, repeat: true })
    fireEvent.keyDown(unrelated, escape)
    expect(dispatch).not.toHaveBeenCalled()

    viewport.focus()
    expect(fireEvent.keyDown(viewport, escape)).toBe(false)
    expect(dispatch).toHaveBeenCalledWith({
      type: 'TOGGLE_BUTTON_EXPANDED',
      payload: { id: 'mapControls', isExpanded: false }
    })
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger))

    unmount()
    fireEvent.keyDown(viewport, escape)
    expect(dispatch).toHaveBeenCalledOnce()
  })

  test('puts the toggle and standalone zoom buttons on the map toolbar', () => {
    const { manifest } = createLayerInteractPlugin()
    const appConfig = { id: 'land-map', zoomDelta: 1 }
    const mapProvider = { zoomIn: vi.fn(), zoomOut: vi.fn() }
    const appState = { dispatch: vi.fn(), expandedButtons: new Set() }
    const [zoomIn, zoomOut, toggle] = manifest.buttons
    zoomIn.onClick(null, { mapProvider, appConfig })
    zoomOut.onClick(null, { mapProvider, appConfig })
    expect(mapProvider.zoomIn).toHaveBeenCalledWith(1)
    expect(mapProvider.zoomOut).toHaveBeenCalledWith(1)
    expect(toggle.ariaControls({ appConfig })).toBe('land-map-map-controls-content')
    expect(toggle.enableWhen({ mapState: { isMapReady: true } })).toBe(true)

    toggle.onClick(null, { appState })
    appState.expandedButtons.add('mapControls')
    toggle.onClick(null, { appState })
    expect(appState.dispatch.mock.calls.map(([action]) => action.payload.isExpanded)).toEqual([true, false])
  })
})
