import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { Bitrix24Settings } from '../types/bitrix24'
import {
  DEFAULT_BITRIX24_SETTINGS,
  loadBitrix24Settings,
  normalizeBitrix24Settings,
  saveBitrix24Settings,
} from '../utils/bitrix24SettingsStorage'
import { useLogs } from './LogsContext'

type Bitrix24SettingsContextValue = {
  bitrix24: Bitrix24Settings
  updateBitrix24: (patch: Partial<Bitrix24Settings>) => void
  resetBitrix24: () => void
}

const Bitrix24SettingsContext = createContext<Bitrix24SettingsContextValue | null>(null)

export function Bitrix24SettingsProvider({ children }: { children: ReactNode }) {
  const { appendLog } = useLogs()
  const [bitrix24, setBitrix24] = useState<Bitrix24Settings>(() => loadBitrix24Settings())

  useEffect(() => {
    saveBitrix24Settings(bitrix24)
  }, [bitrix24])

  const updateBitrix24 = useCallback(
    (patch: Partial<Bitrix24Settings>) => {
      setBitrix24((prev) => {
        const next = normalizeBitrix24Settings({ ...prev, ...patch })
        const details: string[] = []
        if (patch.enabled !== undefined && prev.enabled !== next.enabled) {
          details.push(`enabled: ${prev.enabled ? 'ON' : 'OFF'} → ${next.enabled ? 'ON' : 'OFF'}`)
        }
        if (
          patch.progressSkuInterval !== undefined &&
          prev.progressSkuInterval !== next.progressSkuInterval
        ) {
          details.push(
            `progress SKU interval: ${prev.progressSkuInterval} → ${next.progressSkuInterval}`,
          )
        }
        if (
          patch.periodicStatusMinutes !== undefined &&
          prev.periodicStatusMinutes !== next.periodicStatusMinutes
        ) {
          details.push(
            `periodic status minutes: ${prev.periodicStatusMinutes} → ${next.periodicStatusMinutes}`,
          )
        }
        if (patch.triggers !== undefined) {
          for (const key of Object.keys(patch.triggers) as (keyof Bitrix24Settings['triggers'])[]) {
            const prevOn = prev.triggers[key]
            const nextOn = next.triggers[key]
            if (prevOn !== nextOn) {
              details.push(`trigger ${key}: ${prevOn ? 'ON' : 'OFF'} → ${nextOn ? 'ON' : 'OFF'}`)
            }
          }
        }
        if (patch.templates !== undefined) {
          for (const key of Object.keys(patch.templates) as (keyof Bitrix24Settings['templates'])[]) {
            if (prev.templates[key] !== next.templates[key]) {
              details.push(`template ${key} updated`)
            }
          }
        }
        if (details.length > 0) {
          appendLog({
            category: 'SETTINGS',
            message: 'Bitrix24 settings updated',
            detail: details.join(' · '),
          })
        }
        return next
      })
    },
    [appendLog],
  )

  const resetBitrix24 = useCallback(() => {
    setBitrix24({ ...DEFAULT_BITRIX24_SETTINGS, templates: { ...DEFAULT_BITRIX24_SETTINGS.templates } })
    appendLog({ category: 'SYSTEM', message: 'Bitrix24 settings reset to defaults' })
  }, [appendLog])

  const value = useMemo(
    () => ({
      bitrix24,
      updateBitrix24,
      resetBitrix24,
    }),
    [bitrix24, updateBitrix24, resetBitrix24],
  )

  return (
    <Bitrix24SettingsContext.Provider value={value}>{children}</Bitrix24SettingsContext.Provider>
  )
}

export function useBitrix24Settings() {
  const ctx = useContext(Bitrix24SettingsContext)
  if (!ctx) throw new Error('useBitrix24Settings must be used within Bitrix24SettingsProvider')
  return ctx
}
