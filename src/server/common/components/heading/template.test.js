import { renderComponent } from '../../../../../test-helpers/component-helpers.js'

describe('Heading Component', () => {
  let document

  describe('With caption', () => {
    beforeEach(() => {
      document = renderComponent('heading', {
        text: 'Services',
        caption: 'A page showing available services'
      })
    })

    test('Should render app heading component', () => {
      expect(document.querySelectorAll('[data-testid="app-heading"]')).toHaveLength(1)
    })

    test('Should contain expected heading', () => {
      expect(document.querySelector('[data-testid="app-heading-title"]').textContent.trim()).toBe('Services')
    })

    test('Should have expected heading caption', () => {
      expect(document.querySelector('[data-testid="app-heading-caption"]').textContent.trim()).toBe('A page showing available services')
    })
  })
})
