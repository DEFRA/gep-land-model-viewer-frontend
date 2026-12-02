const PAGE_LINKS = [
  { text: 'Accessibility statement', href: '/accessibility-statement' },
  { text: 'End User Licence Agreement', href: '/eula' },
  { text: 'Cookies', href: '/cookies' },
  { text: 'Privacy', href: '/privacy' }
]

export function InfoLinks ({ pluginConfig }) {
  const { guidanceUrl, satisfactionSurveyUrl } = pluginConfig

  const externalLinks = [
    { text: 'Guidance', href: guidanceUrl },
    satisfactionSurveyUrl && { text: 'Give feedback', href: satisfactionSurveyUrl }
  ].filter(Boolean)
  const links = [...externalLinks, ...PAGE_LINKS]

  return (
    <div className='govuk-!-margin-top-4 govuk-!-margin-bottom-2'>
      {links.map(({ text, href }) => (
        <p className='govuk-body-s' key={href}>
          <a className='govuk-link govuk-link--no-visited-state' href={href} target='_blank' rel='noopener noreferrer'>
            {text} (opens in new tab)
          </a>
        </p>
      ))}
    </div>
  )
}
