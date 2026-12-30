import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Box, IconButton, Paper, Tooltip, Typography } from '@mui/material'
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import { LogEntryRow } from '../logs/LogEntryRow'
import { useLogs } from '../../context/LogsContext'
import { logsForCredentialGroup } from '../../utils/credentialLogFilter'
import { formatLogEntriesForCopy } from '../../utils/logFormat'

const COPY_RESET_MS = 2000
const MAX_VISIBLE = 80

type Props = {
  groupId: string
  title?: string
}

export const CredentialSectionLogPanel = memo(function CredentialSectionLogPanel({
  groupId,
  title = 'Section activity log',
}: Props) {
  const { logs } = useLogs()
  const listRef = useRef<HTMLDivElement | null>(null)
  const prevLenRef = useRef(0)
  const [copyAllOk, setCopyAllOk] = useState(false)

  const sectionLogs = useMemo(() => logsForCredentialGroup(logs, groupId), [logs, groupId])
  const visible = useMemo(
    () => sectionLogs.slice(-MAX_VISIBLE),
    [sectionLogs],
  )

  useEffect(() => {
    if (sectionLogs.length <= prevLenRef.current) {
      prevLenRef.current = sectionLogs.length
      return
    }
    prevLenRef.current = sectionLogs.length
    const el = listRef.current
    if (!el) return
    window.requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight
    })
  }, [sectionLogs.length])

  const handleCopyAll = useCallback(async () => {
    if (sectionLogs.length === 0) return
    try {
      await navigator.clipboard.writeText(formatLogEntriesForCopy(sectionLogs))
      setCopyAllOk(true)
      window.setTimeout(() => setCopyAllOk(false), COPY_RESET_MS)
    } catch {
      setCopyAllOk(false)
    }
  }, [sectionLogs])

  return (
    <Paper
      variant="outlined"
      sx={{
        borderRadius: 0.5,
        overflow: 'hidden',
        bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(0,0,0,0.2)' : 'action.hover'),
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
          px: 1.25,
          py: 0.75,
          borderBottom: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Typography sx={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.06em', color: 'text.secondary' }}>
          {title.toUpperCase()}
        </Typography>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
          <Typography sx={{ fontSize: '10px', color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>
            {sectionLogs.length} · live
          </Typography>
          <Tooltip title={copyAllOk ? 'Copied' : 'Copy all section logs'}>
            <span>
              <IconButton
                size="small"
                disabled={sectionLogs.length === 0}
                onClick={() => void handleCopyAll()}
                aria-label="Copy all credential section logs"
                sx={{
                  width: 28,
                  height: 28,
                  borderRadius: 0.5,
                  border: '1px solid',
                  borderColor: copyAllOk ? 'success.main' : 'divider',
                  color: copyAllOk ? 'success.main' : 'text.secondary',
                }}
              >
                {copyAllOk ? (
                  <CheckRoundedIcon sx={{ fontSize: 16 }} />
                ) : (
                  <ContentCopyOutlinedIcon sx={{ fontSize: 14 }} />
                )}
              </IconButton>
            </span>
          </Tooltip>
        </Box>
      </Box>
      <Box
        ref={listRef}
        sx={{
          maxHeight: 180,
          overflow: 'auto',
          minHeight: sectionLogs.length === 0 ? 56 : 0,
        }}
      >
        {sectionLogs.length === 0 ? (
          <Typography sx={{ fontSize: '11px', color: 'text.secondary', p: 1.25 }}>
            Login and credential test events for this section appear here in real time.
          </Typography>
        ) : (
          <Box component="ul" sx={{ m: 0, p: 0 }}>
            {visible.map((entry) => (
              <LogEntryRow key={entry.id} entry={entry} layout="compact" />
            ))}
          </Box>
        )}
      </Box>
    </Paper>
  )
})