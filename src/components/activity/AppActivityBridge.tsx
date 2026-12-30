import { useEffect, useRef } from 'react'
import { useAppTheme } from '../../theme'
import { useLogs } from '../../context/LogsContext'
import { logAppearanceChange } from '../../services/activityLogging'

/** Observes global UI state that lives outside feature-specific pages and writes activity logs. */
export function AppActivityBridge() {
  const { appendLog } = useLogs()
  const { mode } = useAppTheme()
  const prevModeRef = useRef<'light' | 'dark' | null>(null)

  useEffect(() => {
    if (prevModeRef.current === null) {
      prevModeRef.current = mode
      return
    }
    if (prevModeRef.current !== mode) {
      logAppearanceChange(appendLog, `Theme: ${prevModeRef.current} → ${mode}`)
      prevModeRef.current = mode
    }
  }, [appendLog, mode])

  return null
}