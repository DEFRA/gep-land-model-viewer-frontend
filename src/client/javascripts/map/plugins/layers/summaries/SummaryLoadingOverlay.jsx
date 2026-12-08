import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

const DEFAULT_SHOW_DELAY_MS = 2000
// Allow the renderer to start the next batch after layer setup or a tile load finishes.
const SETTLE_DELAY_MS = 150
const DISPLAY_TIMEOUT_MS = 30000
const MESSAGE = 'Loading map data'

/** @param {{ container: HTMLElement, announce: (message: string) => void, isLoading: boolean, showDelayMs?: number }} props */
export function SummaryLoadingOverlay ({ container, announce, isLoading, showDelayMs = DEFAULT_SHOW_DELAY_MS }) {
  const [visible, setVisible] = useState(false)
  const startedAt = useRef(null)
  const hasShown = useRef(false)

  useLayoutEffect(() => {
    if (!isLoading) {
      if (startedAt.current === null) {
        return undefined
      }

      const settleTimer = setTimeout(() => {
        startedAt.current = null
        hasShown.current = false
        setVisible(false)
      }, SETTLE_DELAY_MS)
      return () => clearTimeout(settleTimer)
    }

    startedAt.current ??= performance.now()
    if (hasShown.current) {
      return undefined
    }

    const elapsed = performance.now() - startedAt.current
    const showTimer = setTimeout(() => {
      hasShown.current = true
      setVisible(true)
      announce(MESSAGE)
    }, Math.max(0, Math.ceil(showDelayMs - elapsed)))
    return () => clearTimeout(showTimer)
  }, [announce, isLoading, showDelayMs])

  useEffect(() => {
    if (!visible) {
      return undefined
    }
    const timeoutTimer = setTimeout(() => setVisible(false), DISPLAY_TIMEOUT_MS)
    return () => clearTimeout(timeoutTimer)
  }, [visible])

  return visible && createPortal(
    <div className='app-map__summary-loading' aria-hidden='true'>
      <span className='app-map__summary-loading-spinner' />
      <span>{MESSAGE}</span>
    </div>,
    container
  )
}
