// @vitest-environment jsdom
import '../contents/test-helpers/browser-mocks.js'
import { vi, describe, test, expect, beforeEach } from 'vitest'
import { useReducer } from 'react'
import { act, fireEvent, render } from '@testing-library/preact'
import { initialState, actions } from '../../reducer.js'
import { DATASET_INFO_PANEL_ID } from '../../constants.js'
import { LayersPanel } from './LayersPanel.jsx'

const DATASETS = [
  { id: 'peat', title: 'Peaty Soils', inspireTheme: 'Soil' },
  { id: 'habitats', title: 'Meadow habitats', inspireTheme: 'Habitats and biotopes' },
  { id: 'woodland', title: 'Ancient Woodland', inspireTheme: 'Habitats and biotopes' },
  { id: 'flood', title: 'Flood Zones', inspireTheme: 'Natural risk zones' }
]

let view
let announce
let dispatch
let appDispatch
let updateState
let currentQuery

function TestPanel ({ initial = {}, visible = true }) {
  const { query = '', expandedThemes = [], results = DATASETS, ...rest } = initial
  const [state, reduce] = useReducer((state, { type, payload }) => actions[type](state, payload), {
    ...initialState,
    ...rest,
    catalogue: { ...initialState.catalogue, query, expandedThemes, results, total: results.length, status: 'ready' }
  })
  updateState = reduce
  currentQuery = state.catalogue.query

  return visible && (
    <LayersPanel
      pluginState={{
        ...state,
        dispatch: action => {
          dispatch(action)
          reduce(action)
        }
      }}
      services={{ announce }}
      appState={{ dispatch: appDispatch }}
    />
  )
}

function renderPanel (state = {}) {
  view = render(<TestPanel initial={state} />)
  return view
}

function receiveResults (results = DATASETS) {
  act(() => updateState({ type: 'CATALOGUE_LOADED', payload: { results, total: results.length, query: currentQuery } }))
}

const labels = () => [...view.container.querySelectorAll('.govuk-checkboxes__label')]
  .map(label => label.textContent.trim())
const datasetTheme = name => view.getByText(name, { selector: '.govuk-details__summary-text' }).closest('details')
const count = name => datasetTheme(name).querySelector('.app-map__dataset-theme-count').textContent.trim()

beforeEach(() => {
  announce = vi.fn()
  dispatch = vi.fn()
  appDispatch = vi.fn()
})

describe('LayersPanel', () => {
  test.each([
    { list: 'grouped list', query: '' },
    { list: 'search results', query: 'wood' }
  ])('opens dataset information from the $list', ({ query }) => {
    renderPanel({
      query,
      expandedThemes: ['Habitats and biotopes']
    })
    const button = view.getByRole('button', { name: 'About Ancient Woodland' })
    fireEvent.click(button)

    expect(button.getAttribute('aria-haspopup')).toBe('dialog')
    expect(appDispatch).toHaveBeenCalledWith({
      type: 'OPEN_PANEL',
      payload: {
        panelId: DATASET_INFO_PANEL_ID,
        props: { datasetId: 'woodland', title: 'Ancient Woodland', triggeringElement: button }
      }
    })
  })

  test('starts with collapsed alphabetical dataset themes, keeping catalogue order within each theme', () => {
    renderPanel()

    const groups = [...view.container.querySelectorAll('details')]
    expect(groups.map(group => group.querySelector('.govuk-details__summary-text').textContent)).toEqual([
      'Habitats and biotopes', 'Natural risk zones', 'Soil'
    ])
    expect(groups.every(group => !group.open)).toBe(true)
    expect(count('Habitats and biotopes')).toBe('2 datasets')
    expect(count('Soil')).toBe('1 dataset')
    expect(labels()).toEqual(['Grid squares', 'Features', 'Meadow habitats', 'Ancient Woodland', 'Flood Zones', 'Peaty Soils'])
    expect(view.queryByRole('button', { name: 'Clear search' })).toBeNull()
  })

  test('remembers independently expanded dataset themes across searching and panel reopening', async () => {
    renderPanel()
    fireEvent.click(datasetTheme('Habitats and biotopes').querySelector('summary'))
    fireEvent.click(datasetTheme('Soil').querySelector('summary'))
    await vi.waitFor(() => expect(dispatch).toHaveBeenCalledWith({
      type: 'SET_DATASET_THEME_EXPANDED', payload: { datasetTheme: 'Soil', expanded: true }
    }))

    fireEvent.input(view.getByRole('searchbox'), { target: { value: 'flood' } })
    expect(view.container.querySelector('details')).toBeNull()
    fireEvent.click(view.getByText('Clear search', { selector: 'button' }))
    receiveResults()
    expect(datasetTheme('Habitats and biotopes').open).toBe(true)
    expect(datasetTheme('Soil').open).toBe(true)
    expect(datasetTheme('Natural risk zones').open).toBe(false)

    view.rerender(<TestPanel visible={false} />)
    view.rerender(<TestPanel />)
    expect(datasetTheme('Habitats and biotopes').open).toBe(true)
    expect(datasetTheme('Soil').open).toBe(true)

    fireEvent.click(datasetTheme('Soil').querySelector('summary'))
    await vi.waitFor(() => expect(dispatch).toHaveBeenCalledWith({
      type: 'SET_DATASET_THEME_EXPANDED', payload: { datasetTheme: 'Soil', expanded: false }
    }))
    expect(datasetTheme('Soil').open).toBe(false)
    expect(datasetTheme('Habitats and biotopes').open).toBe(true)
  })

  test('displays catalogue search results without filtering their labels again', () => {
    renderPanel()
    fireEvent.input(view.getByRole('searchbox'), { target: { value: '  water ' } })
    receiveResults([DATASETS[3]])

    expect(labels()).toEqual(['Grid squares', 'Features', 'Flood Zones'])
    expect(view.container.querySelector('details')).toBeNull()
    expect(view.container.querySelector('[data-app-layer-empty]').hidden).toBe(true)
    expect(dispatch).toHaveBeenCalledWith({ type: 'SET_QUERY', payload: '  water ' })
  })

  test('shows grouped dataset themes for whitespace-only input', () => {
    renderPanel({ query: '  ' })

    expect(view.container.querySelectorAll('details')).toHaveLength(3)
    expect(view.container.querySelector('[data-app-layer-empty]').hidden).toBe(true)
  })

  test('shows and announces an empty catalogue search', () => {
    renderPanel({ query: '  Natural risk  ', results: [] })

    const empty = view.container.querySelector('[data-app-layer-empty]')
    expect(empty.hidden).toBe(false)
    expect(empty.textContent.trim()).toBe('No datasets match "Natural risk"')
    expect(announce).toHaveBeenCalledWith('No datasets match "Natural risk"')
    expect(labels()).toEqual(['Grid squares', 'Features'])
    expect(view.container.querySelector('details')).toBeNull()

    fireEvent.input(view.getByRole('searchbox'), { target: { value: 'Unknown' } })
    receiveResults([])
    expect(empty.textContent.trim()).toBe('No datasets match "Unknown"')
    expect(announce).toHaveBeenLastCalledWith('No datasets match "Unknown"')
  })

  test.each(['inline', 'below results'])('%s clear control clears a search and returns to the existing input', (position) => {
    renderPanel({ query: 'wood' })
    const input = view.getByRole('searchbox')
    const clear = position === 'inline'
      ? view.getByRole('search').querySelector('button')
      : view.getByText('Clear search', { selector: 'button' })

    clear.focus()
    fireEvent.click(clear)
    receiveResults()

    expect(input.value).toBe('')
    expect(view.getByRole('searchbox')).toBe(input)
    expect(document.activeElement).toBe(input)
    expect(view.container.querySelectorAll('details')).toHaveLength(3)
    expect(view.queryByRole('button', { name: 'Clear search' })).toBeNull()
  })

  test('clearing by deleting the input text restores grouped dataset themes', () => {
    renderPanel({ query: 'wood' })
    fireEvent.input(view.getByRole('searchbox'), { target: { value: '' } })
    receiveResults()

    expect(dispatch).toHaveBeenCalledWith({ type: 'SET_QUERY', payload: '' })
    expect(view.container.querySelectorAll('details')).toHaveLength(3)
  })

  test('selection in search results is retained and counted after clearing', () => {
    renderPanel({ query: 'wood' })
    fireEvent.click(view.getByRole('checkbox', { name: 'Ancient Woodland' }))

    expect(dispatch).toHaveBeenCalledWith({ type: 'DATASET_LOADING', payload: { id: 'woodland', title: 'Ancient Woodland' } })
    fireEvent.click(view.getByText('Clear search', { selector: 'button' }))
    receiveResults()
    expect(count('Habitats and biotopes')).toBe('1 of 2 selected')
    expect(view.container.querySelector('#layer-woodland').checked).toBe(true)
  })

  test('keeps focus during loading, prevents repeat activation and allows removal when ready', () => {
    renderPanel({ expandedThemes: ['Habitats and biotopes'] })
    const input = view.getByRole('checkbox', { name: 'Ancient Woodland' })
    input.focus()
    fireEvent.click(input)

    expect(input.checked).toBe(true)
    expect(input.disabled).toBe(false)
    expect(input.getAttribute('aria-disabled')).toBe('true')
    expect(document.activeElement).toBe(input)

    fireEvent.click(input)
    expect(input.checked).toBe(true)
    expect(dispatch).toHaveBeenCalledTimes(1)

    act(() => updateState({ type: 'LAYER_LOADED', payload: { id: 'woodland' } }))
    expect(input.hasAttribute('aria-disabled')).toBe(false)
    expect(document.activeElement).toBe(input)
    fireEvent.click(input)

    expect(dispatch).toHaveBeenCalledWith({ type: 'REMOVE_LAYER', payload: { id: 'woodland' } })
    expect(count('Habitats and biotopes')).toBe('2 datasets')
  })

  test('displays a message when the catalogue has more datasets than the result limit', () => {
    renderPanel()
    expect(view.container.querySelector('[data-app-layer-limit]')).toBeNull()

    act(() => updateState({ type: 'CATALOGUE_LOADED', payload: { results: DATASETS, total: 600, query: '' } }))

    expect(view.getByText('Showing 4 of 600 datasets. Search to find others.')).toBeTruthy()
  })

  test('shows a catalogue failure and retries the search', () => {
    renderPanel()
    act(() => updateState({ type: 'CATALOGUE_FAILED', payload: { query: '' } }))

    expect(view.getByRole('alert').textContent).toContain('Datasets could not be loaded.')
    fireEvent.click(view.getByRole('button', { name: 'Try again' }))

    expect(dispatch).toHaveBeenCalledWith({ type: 'RETRY_CATALOGUE' })
    expect(view.getByRole('status').parentElement.className).toContain('govuk-hint')
  })

  test('shows a failed dataset visibly, clears it on retry, and updates selected counts', () => {
    renderPanel({
      layers: [{ id: 'woodland', ready: false }, { id: 'habitats', ready: true, hidden: true }, { id: 'grid', ready: true }]
    })

    expect(count('Habitats and biotopes')).toBe('2 of 2 selected')
    expect(count('Soil')).toBe('1 dataset')
    const input = view.container.querySelector('#layer-woodland')
    expect(input.checked).toBe(true)
    expect(input.getAttribute('aria-disabled')).toBe('true')
    expect(input.closest('.govuk-checkboxes__item').getAttribute('aria-busy')).toBe('true')

    act(() => updateState({ type: 'LAYER_FAILED', payload: { id: 'woodland' } }))
    expect(count('Habitats and biotopes')).toBe('1 of 2 selected')
    const failed = view.container.querySelector('#layer-woodland')
    expect(failed.checked).toBe(false)
    expect(failed.getAttribute('aria-describedby')).toBe('layer-woodland-error')
    const error = view.container.querySelector('#layer-woodland-error')
    expect(error.className).toContain('govuk-error-message')
    expect(error.textContent).toBe('Error: This dataset could not be added. Try again later.')

    fireEvent.click(view.getByRole('checkbox', { name: 'Ancient Woodland' }))
    expect(view.container.querySelector('#layer-woodland-error')).toBeNull()
    expect(view.container.querySelector('#layer-woodland').hasAttribute('aria-describedby')).toBe(false)
  })

  test('keeps a dataset failure across searches until it is added again', () => {
    renderPanel({ layers: [{ id: 'woodland', title: 'Ancient Woodland', ready: false }] })
    act(() => updateState({ type: 'LAYER_FAILED', payload: { id: 'woodland' } }))

    fireEvent.input(view.getByRole('searchbox'), { target: { value: 'wood' } })
    receiveResults([DATASETS[2]])

    expect(view.container.querySelector('#layer-woodland-error').textContent).toBe('Error: This dataset could not be added. Try again later.')
  })

  test.each([
    { from: 'grid', to: 'features' },
    { from: 'features', to: 'grid' }
  ])('selecting $to switches from $from and can then be deselected', ({ from, to }) => {
    renderPanel({ layers: [{ id: from, ready: true }] })
    const previous = view.container.querySelector(`#summary-${from}`)
    const next = view.container.querySelector(`#summary-${to}`)

    expect(previous.checked).toBe(true)
    expect(next.disabled).toBe(false)
    expect(view.getByText('or').className).toBe('app-map__summary-divider')
    fireEvent.click(next)

    expect(dispatch).toHaveBeenLastCalledWith({ type: 'SET_SUMMARY', payload: { id: to, enabled: true } })
    expect(previous.checked).toBe(false)
    expect(next.checked).toBe(true)

    fireEvent.click(next)

    expect(dispatch).toHaveBeenLastCalledWith({ type: 'SET_SUMMARY', payload: { id: to, enabled: false } })
    expect(previous.checked).toBe(false)
    expect(next.checked).toBe(false)
  })

  test('shows a failed land summary error under its checkbox until it is ticked again', () => {
    renderPanel({ layers: [{ id: 'features', ready: true }] })

    act(() => updateState({ type: 'LAYER_FAILED', payload: { id: 'features' } }))
    const failed = view.container.querySelector('#summary-features')
    expect(failed.checked).toBe(false)
    expect(failed.getAttribute('aria-describedby')).toBe('summary-features-error')
    const error = view.container.querySelector('#summary-features-error')
    expect(error.className).toContain('govuk-error-message')
    expect(error.textContent).toBe('Error: This land summary could not be added. Try again later.')

    fireEvent.click(view.getByRole('checkbox', { name: 'Features' }))
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'SET_SUMMARY', payload: { id: 'features', enabled: true } })
    expect(view.container.querySelector('#summary-features').checked).toBe(true)
    expect(view.container.querySelector('#summary-features-error')).toBeNull()
    expect(view.container.querySelector('#summary-features').hasAttribute('aria-describedby')).toBe(false)
  })

  test('opens summary information on activation and dismisses it with Escape without closing the panel', async () => {
    renderPanel()
    const button = view.getByRole('button', { name: 'About Grid squares' })
    const panelKeyDown = vi.fn()
    view.container.addEventListener('keydown', panelKeyDown)

    act(() => button.focus())
    fireEvent.mouseEnter(button)
    expect(view.queryByRole('dialog')).toBeNull()

    fireEvent.click(button)
    const popup = await view.findByRole('dialog', { name: 'About Grid squares' })
    expect(popup.textContent).toBe('Uniform squares based on the British National Grid.')
    expect(document.getElementById(popup.getAttribute('aria-describedby')).textContent).toBe(popup.textContent)
    expect(popup.closest('.app-map__land-summary')).toBeTruthy()
    await vi.waitFor(() => expect(document.activeElement).toBe(popup))

    fireEvent.keyDown(popup, { key: 'Escape' })
    await vi.waitFor(() => expect(view.queryByRole('dialog')).toBeNull())
    expect(panelKeyDown).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(document.activeElement).toBe(button))
  })

  test('shows information for either land summary when one is selected', async () => {
    renderPanel({ layers: [{ id: 'grid', ready: true }] })
    const gridInfo = view.getByRole('button', { name: 'About Grid squares' })
    const featuresInfo = view.getByRole('button', { name: 'About Features' })

    fireEvent.click(featuresInfo)
    expect((await view.findByRole('dialog', { name: 'About Features' })).textContent)
      .toBe('Real-world boundaries derived from Ordnance Survey.')

    fireEvent.click(gridInfo)
    await view.findByRole('dialog', { name: 'About Grid squares' })
    expect(view.getAllByRole('dialog')).toHaveLength(1)
    expect(featuresInfo.getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(gridInfo)
    await vi.waitFor(() => expect(view.queryByRole('dialog')).toBeNull())
  })

  test('keeps hidden datasets checked and visually mutes their label', () => {
    renderPanel({ layers: [{ id: 'woodland', ready: true, hidden: true }] })

    const input = view.container.querySelector('#layer-woodland')
    expect(input.checked).toBe(true)
    expect(input.getAttribute('aria-label')).toBe('Ancient Woodland, hidden')
    expect(input.nextElementSibling.querySelector('.app-map__layers-label--hidden').textContent).toBe('Ancient Woodland')
  })

  test('visually mutes the active land summary when hidden', () => {
    renderPanel({ layers: [{ id: 'grid', ready: true, hidden: true }] })

    const input = view.container.querySelector('#summary-grid')
    const label = view.container.querySelector('label[for="summary-grid"]')
    expect(input.checked).toBe(true)
    expect(input.getAttribute('aria-label')).toBe('Grid squares, hidden')
    expect(label.querySelector('.app-map__layers-label--hidden').textContent).toBe('Grid squares')
  })
})
