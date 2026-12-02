// @vitest-environment jsdom
import { describe, test, expect } from 'vitest'
import { render } from '@testing-library/preact'
import { InfoLinks } from './InfoLinks.jsx'

const GUIDANCE_URL = 'https://guidance.example.test/'
const SATISFACTION_SURVEY_URL = 'https://survey.example.test/'

describe('InfoLinks', () => {
  test('renders each link, opening in a new tab', () => {
    const { getAllByRole } = render(<InfoLinks pluginConfig={{ guidanceUrl: GUIDANCE_URL, satisfactionSurveyUrl: SATISFACTION_SURVEY_URL }} />)
    const links = getAllByRole('link')

    expect(links.map(link => link.getAttribute('href'))).toEqual([
      GUIDANCE_URL,
      SATISFACTION_SURVEY_URL,
      '/accessibility-statement',
      '/eula',
      '/cookies',
      '/privacy'
    ])
    expect(links.map(link => link.textContent.trim())).toEqual([
      'Guidance (opens in new tab)',
      'Give feedback (opens in new tab)',
      'Accessibility statement (opens in new tab)',
      'End User Licence Agreement (opens in new tab)',
      'Cookies (opens in new tab)',
      'Privacy (opens in new tab)'
    ])
    expect(links.every(link => link.getAttribute('rel') === 'noopener noreferrer' && link.getAttribute('target') === '_blank')).toBe(true)
  })

  test('hides the feedback link when no survey URL is set', () => {
    const { queryByRole } = render(<InfoLinks pluginConfig={{ guidanceUrl: GUIDANCE_URL }} />)

    expect(queryByRole('link', { name: /Give feedback/ })).toBeNull()
  })
})
