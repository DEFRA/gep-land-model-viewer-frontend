import { useEffect, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-preact'
import { SummaryList } from '../../panels/shared/SummaryList.jsx'
import { formatGridSize } from './format.js'
import { parseBngRef } from '../grid/bng-reference.js'

const COPY_CONFIRMATION_MS = 3000

function CopyIdentifier ({ label, value }) {
  const [result, setResult] = useState('')
  const latestAttempt = useRef(0)
  const copied = result === 'copied'
  const Icon = copied ? Check : Copy

  useEffect(() => {
    if (!copied) {
      return undefined
    }

    const timeout = setTimeout(() => setResult(''), COPY_CONFIRMATION_MS)
    return () => clearTimeout(timeout)
  }, [copied])

  const copy = async () => {
    latestAttempt.current += 1
    const attempt = latestAttempt.current
    setResult('')
    let outcome = 'copied'
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      outcome = 'failed'
    }
    if (attempt === latestAttempt.current) {
      setResult(outcome)
    }
  }

  let message
  if (copied) {
    message = `${label} copied`
  } else if (result === 'failed') {
    message = `Could not copy ${label}. Select the identifier to copy it.`
  } else {
    message = ''
  }

  return (
    <>
      <button className='app-map__summary-copy' type='button' onClick={copy} title={copied ? undefined : `Copy ${label} to clipboard`} aria-label={`Copy ${label} ${value}`}>
        <span>{value}</span>
        <Icon className={copied ? 'app-map__summary-copy-check' : undefined} aria-hidden='true' />
        {copied && <span className='app-map__summary-copy-popup' aria-hidden='true'>Copied!</span>}
      </button>
      <output className='govuk-visually-hidden' aria-atomic='true'>{message}</output>
    </>
  )
}

/** @param {import('../model.js').GridUnit | import('../model.js').FeatureUnit} unit */
function identifierRows (unit) {
  if (unit.kind === 'grid') {
    return [{ label: 'Grid square', value: <CopyIdentifier key={unit.bngRef} label='grid reference' value={parseBngRef(unit.bngRef)?.formatted ?? unit.bngRef} /> }]
  }

  return [
    { label: 'OSID', value: <CopyIdentifier key={unit.osid} label='OSID' value={unit.osid} /> },
    ...(unit.toid ? [{ label: 'TOID', value: unit.toid }] : [])
  ]
}

/** @param {{ unit: import('../model.js').GridUnit | import('../model.js').FeatureUnit }} props */
export function SummaryHeader ({ unit }) {
  return (
    <header className='app-map__summary-header'>
      <SummaryList className='app-map__summary-ids' noBorder rows={identifierRows(unit)} />
      {unit.kind === 'grid' && <p className='app-map__summary-size'>{formatGridSize(unit.cellSize)}</p>}
    </header>
  )
}
