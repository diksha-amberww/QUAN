import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Box } from '@mui/material'
import { ThemeContextProvider } from './theme'
import { AiUsageProvider } from './context/AiUsageContext'
import { QcToolConfigProvider } from './context/QcToolConfigContext'
import { BatchDemoProvider, useBatchDemo, type StartQcPayload } from './context/BatchDemoContext'
import { ErrorEngineProvider } from './context/ErrorEngineContext'
import { LogsProvider } from './context/LogsContext'
import { BrandAliasProvider } from './context/BrandAliasContext'
import { SettingsProvider } from './context/SettingsContext'
import { ToastProvider } from './components/toast'
import { AppHeader } from './components/layout/AppHeader'
import { AppSidebar, type NavItemKey } from './components/layout/AppSidebar'
import { UploadPage } from './pages/UploadPage'
import { LiveOutputPage } from './pages/LiveOutputPage'
import { ExportPage } from './pages/ExportPage'
import { ExportCustomizationPage } from './pages/ExportCustomizationPage'
import { LogsPage } from './pages/LogsPage'
import { SandboxPage } from './pages/SandboxPage'
import { AiCostsPage } from './pages/AiCostsPage'
import { CredentialsPage } from './pages/CredentialsPage'
import { SettingsPage } from './pages/SettingsPage'
import { BrandAliasPage } from './pages/BrandAliasPage'
import { Bitrix24IntegrationPage } from './pages/Bitrix24IntegrationPage'
import { Bitrix24SettingsProvider } from './context/Bitrix24SettingsContext'
import { Bitrix24NotificationBridge } from './context/Bitrix24NotificationBridge'
import { AppActivityBridge } from './components/activity/AppActivityBridge'
import { useLogs } from './context/LogsContext'
import { logSectionOpened, NAV_SECTION_LABELS } from './services/activityLogging'
import { QC_STARTUP_REVEAL_DELAY_MS } from './constants/qcStartup'

/** Wait after QC starts before navigating to Live Output. */
const LIVE_OUTPUT_REVEAL_DELAY_MS = QC_STARTUP_REVEAL_DELAY_MS
/** Cross-fade duration when switching to Live Output. */
const LIVE_OUTPUT_TAB_FADE_MS = 450

const NAV_KEYS: NavItemKey[] = [
  'upload',
  'live',
  'export',
  'exportCustomize',
  'logs',
  'sandbox',
  'costs',
  'credentials',
  'settings',
  'brandAlias',
  'bitrix24',
]

function AppShell() {
  const [activeTab, setActiveTab] = useState<NavItemKey>('upload')
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const { start } = useBatchDemo()
  const { appendLog } = useLogs()
  const initialSectionLogged = useRef(false)
  const revealDelayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const revealFadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [mainPaneOpacity, setMainPaneOpacity] = useState(1)

  const cancelLiveOutputReveal = useCallback(() => {
    if (revealDelayTimerRef.current) {
      window.clearTimeout(revealDelayTimerRef.current)
      revealDelayTimerRef.current = null
    }
    if (revealFadeTimerRef.current) {
      window.clearTimeout(revealFadeTimerRef.current)
      revealFadeTimerRef.current = null
    }
    setMainPaneOpacity(1)
  }, [])

  useEffect(() => () => cancelLiveOutputReveal(), [cancelLiveOutputReveal])

  useEffect(() => {
    if (initialSectionLogged.current) return
    initialSectionLogged.current = true
    logSectionOpened(appendLog, NAV_SECTION_LABELS.upload)
  }, [appendLog])

  const revealLiveOutputTab = useCallback(() => {
    setMainPaneOpacity(0)
    revealFadeTimerRef.current = window.setTimeout(() => {
      revealFadeTimerRef.current = null
      setActiveTab((prev) => {
        if (prev !== 'live') {
          logSectionOpened(appendLog, NAV_SECTION_LABELS.live)
        }
        return 'live'
      })
      window.requestAnimationFrame(() => {
        setMainPaneOpacity(1)
      })
    }, LIVE_OUTPUT_TAB_FADE_MS)
  }, [appendLog])

  const scheduleRevealLiveOutput = useCallback(() => {
    cancelLiveOutputReveal()
    revealDelayTimerRef.current = window.setTimeout(() => {
      revealDelayTimerRef.current = null
      revealLiveOutputTab()
    }, LIVE_OUTPUT_REVEAL_DELAY_MS)
  }, [cancelLiveOutputReveal, revealLiveOutputTab])

  const handleSelectTab = useCallback(
    (tab: NavItemKey) => {
      cancelLiveOutputReveal()
      setActiveTab((prev) => {
        if (prev !== tab) {
          logSectionOpened(appendLog, NAV_SECTION_LABELS[tab])
        }
        return tab
      })
    },
    [appendLog, cancelLiveOutputReveal],
  )

  const handleStartQc = useCallback(
    async (payload: StartQcPayload) => {
      const launched = await start(payload)
      if (launched) scheduleRevealLiveOutput()
      return launched
    },
    [scheduleRevealLiveOutput, start],
  )

  const pageNodes = useMemo(
    () => ({
      upload: <UploadPage onStartQc={handleStartQc} />,
      live: <LiveOutputPage />,
      export: <ExportPage />,
      exportCustomize: <ExportCustomizationPage />,
      logs: <LogsPage />,
      sandbox: <SandboxPage onPublishedToLiveOutput={scheduleRevealLiveOutput} />,
      costs: <AiCostsPage />,
      credentials: <CredentialsPage />,
      settings: <SettingsPage />,
      brandAlias: <BrandAliasPage />,
      bitrix24: <Bitrix24IntegrationPage />,
    }),
    [handleStartQc, scheduleRevealLiveOutput],
  )

  return (
    <Box sx={{ display: 'flex', height: '100vh', overflow: 'hidden', bgcolor: 'background.default', color: 'text.primary' }}>
      <AppSidebar
        isOpen={sidebarOpen}
        currentTab={activeTab}
        onSelectTab={handleSelectTab}
        onToggle={() => setSidebarOpen((open) => !open)}
        menuLabel="MAIN MENU"
      />
      <Box sx={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
        <AppHeader />
        <Box
          component="main"
          sx={{
            flex: 1,
            minHeight: 0,
            overflow: 'hidden',
            position: 'relative',
            opacity: mainPaneOpacity,
            transition: `opacity ${LIVE_OUTPUT_TAB_FADE_MS}ms ease-in-out`,
          }}
        >
          {NAV_KEYS.map((key) => (
            <Box
              key={key}
              sx={{
                display: activeTab === key ? 'block' : 'none',
                height: '100%',
                overflow: 'hidden',
              }}
              aria-hidden={activeTab !== key}
            >
              {pageNodes[key]}
            </Box>
          ))}
        </Box>
      </Box>
    </Box>
  )
}

function App() {
  return (
    <ThemeContextProvider>
      <ToastProvider>
        <LogsProvider>
          <SettingsProvider>
            <Bitrix24SettingsProvider>
              <QcToolConfigProvider>
                <BrandAliasProvider>
                  <AiUsageProvider>
                    <ErrorEngineProvider>
                      <BatchDemoProvider>
                        <Bitrix24NotificationBridge>
                          <AppActivityBridge />
                          <AppShell />
                        </Bitrix24NotificationBridge>
                      </BatchDemoProvider>
                    </ErrorEngineProvider>
                  </AiUsageProvider>
                </BrandAliasProvider>
              </QcToolConfigProvider>
            </Bitrix24SettingsProvider>
          </SettingsProvider>
        </LogsProvider>
      </ToastProvider>
    </ThemeContextProvider>
  )
}

export default App
