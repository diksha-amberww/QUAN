import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material'
import { PageFrame } from '../components/layout/PageFrame'
import { Pagination, getPageItemRange, DEFAULT_PAGE_SIZE_OPTIONS } from '../components/pagination'
import { useBatchDemo } from '../context/BatchDemoContext'
import { useErrorEngine } from '../context/ErrorEngineContext'
import { useQcResultEvaluations } from '../hooks/useQcResolution'
import { ComparisonDialog } from '../components/compare/ComparisonDialog'
import { LiveOutputYesNoChip } from '../components/live/LiveOutputYesNoChip'
import { QcControlBar, liveOutputControlBtnSx } from '../components/live/QcControlBar'
import { QcVerdictChip } from '../components/status'
import { useAppTheme } from '../theme'
import { useLogs } from '../context/LogsContext'
import { logLiveOutputDetailOpened } from '../services/activityLogging'
import type { QcResult } from '../types/qc'
import {
  liveOutputAsin,
  liveOutputBrand,
  liveOutputCompareYesNoFromEvaluation,
  liveOutputComparisonColumns,
  liveOutputReasonFromEvaluation,
  liveOutputSku,
  liveOutputSource,
} from '../utils/liveOutputTable'

const PAGE_SIZE_OPTIONS = [...DEFAULT_PAGE_SIZE_OPTIONS]
const DEFAULT_PAGE_SIZE = 25

const TABLE_COLUMN_COUNT = 13

const headCellSx = {
  fontSize: '10px',
  fontWeight: 700,
  letterSpacing: '0.06em',
  textTransform: 'uppercase',
  whiteSpace: 'nowrap',
  py: 1.15,
  px: 1.25,
  borderBottom: '1px solid',
  borderColor: 'divider',
  bgcolor: 'background.paper',
  color: 'text.secondary',
} as const

const bodyCellSx = {
  fontSize: '11.5px',
  py: 0.85,
  px: 1.25,
  borderBottom: '1px solid',
  borderColor: 'divider',
  verticalAlign: 'middle',
} as const

export function LiveOutputPage() {
  const { completed, total, status, pause, resume, stop, reset } = useBatchDemo()
  const { phase, statusMessage } = useErrorEngine()
  const resultEvaluations = useQcResultEvaluations(completed)
  const evaluationById = useMemo(() => {
    const map = new Map<string, (typeof resultEvaluations)[number]>()
    completed.forEach((row, index) => {
      map.set(row.id, resultEvaluations[index])
    })
    return map
  }, [completed, resultEvaluations])
  const { mode } = useAppTheme()
  const { appendLog } = useLogs()
  const isDark = mode === 'dark'

  const [viewResult, setViewResult] = useState<QcResult | null>(null)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const tableScrollRef = useRef<HTMLDivElement | null>(null)

  const comparisonColumns = useMemo(() => liveOutputComparisonColumns(), [])

  useEffect(() => {
    if (completed.length === 0) return
    setPage(1)
    const el = tableScrollRef.current
    if (!el) return
    window.requestAnimationFrame(() => {
      el.scrollTo({ top: 0, behavior: 'smooth' })
    })
  }, [completed.length])

  const counts = useMemo(() => {
    let pass = 0
    let fail = 0
    let manual = 0
    resultEvaluations.forEach((evaluation) => {
      if (evaluation.verdict === 'PASS') pass++
      else if (evaluation.verdict === 'FAIL') fail++
      else manual++
    })
    return { pass, fail, manual }
  }, [resultEvaluations])

  const progressTotal = total > 0 ? total : completed.length

  /** Newest-first view order — does not mutate `completed`. */
  const displayOrder = useMemo(() => [...completed].reverse(), [completed])
  const { start: rangeStart, end: rangeEnd } = getPageItemRange(page, pageSize, displayOrder.length)
  const visibleRows = displayOrder.slice(rangeStart, rangeEnd)

  const openDetail = (result: QcResult) => {
    const identity =
      liveOutputSku(result) ||
      liveOutputAsin(result) ||
      result.identity.map((f) => f.value).filter(Boolean).join(' · ') ||
      result.id
    logLiveOutputDetailOpened(appendLog, identity)
    setViewResult(result)
  }

  return (
    <PageFrame
      title="Live output"
      subtitle="Unified results from Sandbox single-runs and Upload batch runs. Click a row for Vendor vs Amazon detail and the verdict reason."
      actions={
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
          <Button variant="outlined" onClick={() => void reset()} sx={liveOutputControlBtnSx}>
            Reset
          </Button>
          <QcControlBar
            status={status}
            allowStart={false}
            onStart={() => {}}
            onPause={() => void pause()}
            onResume={() => void resume()}
            onStop={() => void stop()}
          />
        </Box>
      }
    >
      {statusMessage && phase !== 'idle' && (
        <Alert
          severity={
            phase === 'recovery_failed' ? 'error' : phase === 'recovered' ? 'success' : 'warning'
          }
          sx={{ borderRadius: 0.5, '& .MuiAlert-message': { fontSize: '12px', fontWeight: 600 } }}
        >
          {statusMessage}
        </Alert>
      )}

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
          gap: 1.25,
          '@media (max-width: 720px)': {
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          },
        }}
      >
        {(
          [
            ['Passed', counts.pass, 'success.main'],
            ['Failed', counts.fail, 'error.main'],
            ['Manual review', counts.manual, 'warning.main'],
            ['Progress', `${completed.length} / ${progressTotal}`, 'text.primary'],
          ] as const
        ).map(([label, value, color]) => (
          <Paper
            key={label}
            sx={{
              p: 1.5,
              borderRadius: 0.5,
              border: '1px solid',
              borderColor: 'divider',
              bgcolor: isDark ? 'rgba(0,0,0,0.2)' : 'background.paper',
            }}
          >
            <Typography
              sx={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.08em', color: 'text.secondary' }}
            >
              {label.toUpperCase()}
            </Typography>
            <Typography sx={{ fontSize: '26px', fontWeight: 800, lineHeight: 1.15, color, mt: 0.35 }}>
              {value}
            </Typography>
          </Paper>
        ))}
      </Box>

      <Paper
        sx={{
          borderRadius: 0.5,
          border: '1px solid',
          borderColor: 'divider',
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          bgcolor: isDark ? 'rgba(0,0,0,0.12)' : 'background.paper',
        }}
      >
        <Box ref={tableScrollRef} sx={{ flex: 1, overflow: 'auto' }}>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell sx={headCellSx}>Verdict</TableCell>
                <TableCell sx={headCellSx}>Source</TableCell>
                <TableCell sx={headCellSx}>SKU</TableCell>
                <TableCell sx={headCellSx}>ASIN</TableCell>
                <TableCell sx={headCellSx}>Brand</TableCell>
                {comparisonColumns.map((col) => (
                  <TableCell key={col.key} sx={headCellSx}>
                    {col.header}
                  </TableCell>
                ))}
                <TableCell sx={headCellSx}>Reason</TableCell>
                <TableCell sx={headCellSx} align="right">
                  View
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {completed.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={TABLE_COLUMN_COUNT}
                    sx={{ fontSize: '12px', color: 'text.secondary', py: 3, px: 1.25 }}
                  >
                    {status === 'running'
                      ? 'QC in progress — waiting for the first result…'
                      : 'Run Sandbox QC or start a batch from Upload — finished rows appear here automatically.'}
                  </TableCell>
                </TableRow>
              )}
              {visibleRows.map((result, rowIndex) => {
                const evaluation = evaluationById.get(result.id)
                if (!evaluation) return null
                return (
                <TableRow
                  key={result.id}
                  hover
                  className="animate-fade-in"
                  onClick={() => openDetail(result)}
                  sx={{
                    cursor: 'pointer',
                    bgcolor:
                      rowIndex % 2 === 1
                        ? isDark
                          ? 'rgba(255,255,255,0.02)'
                          : 'rgba(15,23,42,0.025)'
                        : 'transparent',
                    '&:last-child td': { borderBottom: 0 },
                  }}
                >
                  <TableCell sx={bodyCellSx}>
                    <QcVerdictChip verdict={evaluation.verdict} />
                  </TableCell>
                  <TableCell sx={{ ...bodyCellSx, fontSize: '11px', color: 'text.secondary' }}>
                    {liveOutputSource(result)}
                  </TableCell>
                  <TableCell sx={{ ...bodyCellSx, fontFamily: 'monospace', fontSize: '11px' }}>
                    {liveOutputSku(result)}
                  </TableCell>
                  <TableCell sx={{ ...bodyCellSx, fontFamily: 'monospace', fontSize: '11px' }}>
                    {liveOutputAsin(result)}
                  </TableCell>
                  <TableCell sx={bodyCellSx}>{liveOutputBrand(result)}</TableCell>
                  {comparisonColumns.map((col) => (
                    <TableCell key={col.key} sx={bodyCellSx}>
                      <LiveOutputYesNoChip
                        value={liveOutputCompareYesNoFromEvaluation(evaluation, col.key)}
                      />
                    </TableCell>
                  ))}
                  <TableCell
                    sx={{
                      ...bodyCellSx,
                      fontSize: '11px',
                      color: evaluation.verdict === 'FAIL' ? 'error.main' : 'text.secondary',
                      maxWidth: 200,
                    }}
                  >
                    {liveOutputReasonFromEvaluation(evaluation)}
                  </TableCell>
                  <TableCell align="right" sx={bodyCellSx} onClick={(e) => e.stopPropagation()}>
                    <Button
                      variant="text"
                      onClick={() => openDetail(result)}
                      sx={{
                        minWidth: 0,
                        fontSize: '10px',
                        fontWeight: 800,
                        letterSpacing: '0.08em',
                        color: 'primary.main',
                        px: 0.5,
                      }}
                    >
                      View
                    </Button>
                  </TableCell>
                </TableRow>
              )})}
            </TableBody>
          </Table>
        </Box>
        <Pagination
          totalItems={displayOrder.length}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          onPageSizeChange={(next) => {
            setPageSize(next)
            setPage(1)
          }}
          boundaryCount={3}
        />
      </Paper>

      <ComparisonDialog
        open={Boolean(viewResult)}
        result={viewResult}
        evaluation={viewResult ? evaluationById.get(viewResult.id) ?? null : null}
        onClose={() => setViewResult(null)}
      />
    </PageFrame>
  )
}
