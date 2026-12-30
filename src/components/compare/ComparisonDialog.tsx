import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Chip,
  Dialog,
  DialogContent,
  Box,
  Typography,
  Table,
  TableBody,
  TableRow,
  TableCell,
  TableHead,
  IconButton,
} from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import { useTheme } from '@mui/material/styles'
import { useQcResultEvaluation } from '../../hooks/useQcResolution'
import type { QcResult, QcVerdict } from '../../types/qc'
import { fontFamilyMono } from '../../theme/typography'
import { formatUsd, tokenCostUsd } from '../../utils/aiPricing'
import { liveOutputAsin, liveOutputBrand, liveOutputSku } from '../../utils/liveOutputTable'
import { resolveQcImageUrls } from '../../utils/qcImages'
import {
  imageSimilarityPercent,
  normalizeLoose,
  normalizeModelNumber,
  titleSimilarityPercent,
  type QcCompareOutcome,
  type QcResolvedComparison,
  type QcResultEvaluation,
} from '../../utils/qcThresholdComparison'
import { RawScrapeComparePair } from '../sandbox/RawScrapeComparePair'
import { selectableTextSx } from '../../theme/selectableText'
import { QcProductImage } from './QcProductImage'

type ComparisonDialogProps = {
  open: boolean
  result: QcResult | null
  /** When omitted, resolved from current settings inside the dialog. */
  evaluation?: QcResultEvaluation | null
  onClose: () => void
}

const DETAIL_FIELD_ORDER = ['title', 'brand', 'model', 'pack', 'upc', 'image'] as const

function outcomeChipColor(o: QcCompareOutcome): 'success' | 'error' | 'warning' {
  if (o === 'MATCH') return 'success'
  if (o === 'MISMATCH') return 'error'
  return 'warning'
}

function outcomeChipLabel(o: QcCompareOutcome): string {
  if (o === 'MATCH') return 'MATCH'
  if (o === 'MISMATCH') return 'NO MATCH'
  return 'REVIEW'
}

function overallVerdictChip(verdict: QcVerdict): { label: string; color: 'success' | 'error' | 'warning' } {
  if (verdict === 'PASS') return { label: 'MATCH', color: 'success' }
  if (verdict === 'FAIL') return { label: 'NO MATCH', color: 'error' }
  return { label: 'REVIEW', color: 'warning' }
}

function looksLikeUrl(value: string): boolean {
  return /^https?:\/\//i.test(value.trim())
}

function identityValue(result: QcResult, key: string): string | undefined {
  return result.identity.find((f) => f.key === key)?.value
}

function displayFieldLabel(key: string, label: string): string {
  if (key === 'brand') return 'Brand Name'
  return label
}

function fieldSimilarityPercent(field: QcResolvedComparison): number | null {
  if (field.key !== 'title' && field.key !== 'image') return null
  if (field.similarityPercent != null) return field.similarityPercent
  if (field.key === 'title') return titleSimilarityPercent(field.sourceValue, field.targetValue)
  if (looksLikeUrl(field.sourceValue) || looksLikeUrl(field.targetValue)) {
    return imageSimilarityPercent(field.sourceValue, field.targetValue)
  }
  return null
}

function titleMismatchNote(source: string, target: string, score: number): string {
  const tokensA = normalizeLoose(source).split(' ').filter(Boolean)
  const tokensB = new Set(normalizeLoose(target).split(' ').filter(Boolean))
  const shared = tokensA.filter((t) => tokensB.has(t) && t.length > 2)
  const hook =
    shared.length >= 2
      ? `Both listings mention ${shared.slice(0, 5).join(', ')}, but`
      : 'The vendor and Amazon titles look related, but'
  const vendorBit = source.length > 72 ? `${source.slice(0, 72).trim()}…` : source
  return `${hook} the vendor title (${vendorBit}) does not align closely with the Amazon listing wording (${score}% similarity).`
}

function comparisonResultNote(field: QcResolvedComparison): string | undefined {
  const { key, sourceValue, targetValue, outcome } = field
  if (outcome === 'MATCH') {
    if (key === 'brand') {
      return normalizeLoose(sourceValue) === normalizeLoose(targetValue)
        ? 'exact same name'
        : 'brand alias match'
    }
    if (key === 'model') {
      return normalizeModelNumber(sourceValue) === normalizeModelNumber(targetValue)
        ? 'symbols removed — same model'
        : 'partial model match'
    }
    return undefined
  }
  if (key === 'title' && outcome === 'MISMATCH') {
    const score = fieldSimilarityPercent(field)
    if (score != null) return titleMismatchNote(sourceValue, targetValue, score)
  }
  return undefined
}

function rowBg(outcome: QcCompareOutcome, isDark: boolean): string | undefined {
  if (outcome === 'MATCH') {
    return isDark ? 'rgba(34, 197, 94, 0.08)' : 'rgba(34, 197, 94, 0.1)'
  }
  if (outcome === 'MISMATCH') {
    return isDark ? 'rgba(239, 68, 68, 0.1)' : 'rgba(239, 68, 68, 0.08)'
  }
  return isDark ? 'rgba(245, 158, 11, 0.08)' : 'rgba(245, 158, 11, 0.1)'
}

function buildDetailRows(
  result: QcResult,
  evaluation: QcResultEvaluation,
): QcResolvedComparison[] {
  const { sourceUrl, targetUrl } = resolveQcImageUrls(result)
  const byKey = new Map(
    evaluation.comparisons
      .filter((c) => c.key !== 'error' && c.key !== 'price')
      .map((c) => [c.key, c]),
  )
  if (!byKey.has('image') && (sourceUrl || targetUrl)) {
    const existing = evaluation.comparisons.find((c) => c.key === 'image')
    byKey.set(
      'image',
      existing ?? {
        key: 'image',
        label: 'Image',
        sourceValue: sourceUrl ?? '',
        targetValue: targetUrl ?? '',
        outcome: 'REVIEW',
      },
    )
  }
  return DETAIL_FIELD_ORDER.map((key) => byKey.get(key)).filter(
    (row): row is QcResolvedComparison => row != null,
  )
}

function headerIdentityLine(result: QcResult): string {
  const parts = [liveOutputSku(result), liveOutputAsin(result), liveOutputBrand(result)].filter(
    (v) => v && v !== '—',
  )
  return parts.join(' · ') || result.id
}

const outcomeChipSx = {
  height: 22,
  fontSize: '10px',
  fontWeight: 800,
  letterSpacing: '0.04em',
  borderRadius: 0.5,
} as const

export function ComparisonDialog({ open, result, evaluation: evaluationProp, onClose }: ComparisonDialogProps) {
  const theme = useTheme()
  const isDark = theme.palette.mode === 'dark'
  const evaluatedInside = useQcResultEvaluation(open && result ? result : null)
  if (!result) return null

  const evaluation = evaluationProp ?? evaluatedInside
  const displayVerdict = evaluation?.verdict ?? result.verdict
  const overall = overallVerdictChip(displayVerdict)

  const sourceLabel = result.sourceColumnLabel ?? 'Vendor'
  const targetLabel = result.targetColumnLabel ?? 'Amazon'
  const rows = evaluation ? buildDetailRows(result, evaluation) : []

  const sku = liveOutputSku(result)
  const asin = liveOutputAsin(result)
  const brand = liveOutputBrand(result)
  const skuMeta = identityValue(result, 'sku') ?? sku

  const hasRawScrapes = result.sourceRawExtract != null || result.targetRawExtract != null
  const inputTokens = result.inputTokens ?? 0
  const outputTokens = result.outputTokens ?? 0
  const cost =
    result.inputTokens != null && result.outputTokens != null
      ? tokenCostUsd(result.inputTokens, result.outputTokens)
      : null
  const hasTokens = result.inputTokens != null || result.outputTokens != null

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="lg"
      fullWidth
      slotProps={{
        paper: {
          sx: {
            borderRadius: 0.5,
            maxHeight: '92vh',
            border: '1px solid',
            borderColor: 'divider',
          },
        },
      }}
    >
      <DialogContent sx={{ p: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <Box
          sx={{
            px: 2,
            pt: 1.75,
            pb: 1.25,
            borderBottom: '1px solid',
            borderColor: 'divider',
            flexShrink: 0,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.25, minWidth: 0 }}>
            <Chip
              size="small"
              label={overall.label}
              color={overall.color}
              sx={{ ...outcomeChipSx, mt: 0.15, flexShrink: 0 }}
            />
            <Typography
              sx={{
                flex: 1,
                minWidth: 0,
                fontSize: '14px',
                fontWeight: 700,
                lineHeight: 1.35,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {headerIdentityLine(result)}
            </Typography>
            <IconButton size="small" onClick={onClose} aria-label="Close" sx={{ mt: -0.5, mr: -0.5 }}>
              <CloseIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </Box>

          <Box
            sx={{
              mt: 1,
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 1.25,
              rowGap: 0.5,
            }}
          >
            <Typography sx={{ fontSize: '10px', color: 'text.secondary', fontFamily: fontFamilyMono }}>
              SKU: {skuMeta}
            </Typography>
            <Typography sx={{ fontSize: '10px', color: 'text.secondary', fontFamily: fontFamilyMono }}>
              ASIN: {asin}
            </Typography>
            <Typography sx={{ fontSize: '10px', color: 'text.secondary', fontFamily: fontFamilyMono }}>
              BRAND: {brand}
            </Typography>
            <Typography
              sx={{ fontSize: '10px', fontWeight: 700, letterSpacing: '0.06em', color: 'text.secondary' }}
            >
              {rows.length} FIELDS · {sourceLabel.toUpperCase()} VS {targetLabel.toUpperCase()}
            </Typography>
            {hasTokens && (
              <Typography
                sx={{
                  fontSize: '10px',
                  fontWeight: 700,
                  letterSpacing: '0.04em',
                  color: 'text.secondary',
                  fontFamily: fontFamilyMono,
                  ml: { sm: 'auto' },
                }}
              >
                IN {inputTokens.toLocaleString()} OUT {outputTokens.toLocaleString()}{' '}
                {cost != null ? formatUsd(cost) : ''}
              </Typography>
            )}
          </Box>
        </Box>

        <Box sx={{ flex: 1, minHeight: 0, overflow: 'auto', px: 2, py: 1.5, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {rows.length === 0 ? (
            <Typography sx={{ fontSize: '12px', color: 'text.secondary' }}>
              No comparison fields for this result.
            </Typography>
          ) : (
            <Box sx={selectableTextSx}>
              <Typography
                sx={{
                  fontSize: '10px',
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  color: 'text.secondary',
                  mb: 1,
                }}
              >
                QC COMPARISONS
              </Typography>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    {['Field', sourceLabel, targetLabel, 'Result'].map((col) => (
                      <TableCell
                        key={col}
                        sx={{
                          fontSize: '10px',
                          fontWeight: 700,
                          letterSpacing: '0.06em',
                          textTransform: 'uppercase',
                          color: 'text.secondary',
                          borderColor: 'divider',
                          py: 0.85,
                          width: col === 'Field' ? 108 : col === 'Result' ? 200 : undefined,
                        }}
                      >
                        {col}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.map((field) => {
                    const outcome = field.outcome
                    const isImage =
                      field.key === 'image' ||
                      looksLikeUrl(field.sourceValue) ||
                      looksLikeUrl(field.targetValue)
                    const score = fieldSimilarityPercent(field)
                    const showScore =
                      (field.key === 'title' || field.key === 'image') &&
                      score != null &&
                      outcome !== 'MATCH'
                    const note = comparisonResultNote(field)
                    const monoValue = field.key !== 'title' && field.key !== 'brand'

                    return (
                      <TableRow key={field.key} sx={{ bgcolor: rowBg(outcome, isDark) }}>
                        <TableCell
                          sx={{
                            fontSize: '11px',
                            fontWeight: 700,
                            verticalAlign: 'top',
                            borderColor: 'divider',
                          }}
                        >
                          {displayFieldLabel(field.key, field.label)}
                        </TableCell>
                        <TableCell
                          sx={{
                            fontSize: '12px',
                            fontFamily: monoValue ? fontFamilyMono : undefined,
                            verticalAlign: 'top',
                            wordBreak: 'break-word',
                            borderColor: 'divider',
                            maxWidth: 280,
                          }}
                        >
                          {isImage && looksLikeUrl(field.sourceValue) ? (
                            <QcProductImage src={field.sourceValue} alt={`${sourceLabel} image`} size="sm" />
                          ) : (
                            field.sourceValue || '—'
                          )}
                        </TableCell>
                        <TableCell
                          sx={{
                            fontSize: '12px',
                            fontFamily: monoValue ? fontFamilyMono : undefined,
                            verticalAlign: 'top',
                            wordBreak: 'break-word',
                            borderColor: 'divider',
                            maxWidth: 280,
                          }}
                        >
                          {isImage && looksLikeUrl(field.targetValue) ? (
                            <QcProductImage src={field.targetValue} alt={`${targetLabel} image`} size="sm" />
                          ) : (
                            field.targetValue || '—'
                          )}
                        </TableCell>
                        <TableCell sx={{ verticalAlign: 'top', borderColor: 'divider' }}>
                          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, maxWidth: 260 }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                              <Chip
                                size="small"
                                label={outcomeChipLabel(outcome)}
                                color={outcomeChipColor(outcome)}
                                sx={outcomeChipSx}
                              />
                              {showScore && (
                                <Typography
                                  sx={{ fontSize: '11px', fontWeight: 700, color: 'text.secondary' }}
                                >
                                  Score {score}%
                                </Typography>
                              )}
                            </Box>
                            {note && (
                              <Typography
                                sx={{ fontSize: '11px', color: 'text.secondary', lineHeight: 1.45 }}
                              >
                                {note}
                              </Typography>
                            )}
                          </Box>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </Box>
          )}

          {hasRawScrapes && (
            <Accordion
              disableGutters
              elevation={0}
              sx={{
                ...selectableTextSx,
                borderRadius: '4px !important',
                border: '1px solid',
                borderColor: 'divider',
                bgcolor: isDark ? 'rgba(0,0,0,0.12)' : 'background.paper',
                '&:before': { display: 'none' },
                overflow: 'hidden',
                flexShrink: 0,
              }}
            >
              <AccordionSummary
                expandIcon={<ExpandMoreIcon sx={{ fontSize: 20, color: 'text.secondary' }} />}
                sx={{ minHeight: 40, px: 1.5, '& .MuiAccordionSummary-content': { my: 0.75 } }}
              >
                <Typography
                  sx={{
                    fontSize: '10px',
                    fontWeight: 700,
                    letterSpacing: '0.06em',
                    color: 'text.secondary',
                  }}
                >
                  RAW SCRAPE DATA
                </Typography>
              </AccordionSummary>
              <AccordionDetails sx={{ px: 1.5, pt: 0, pb: 1.5, borderTop: '1px solid', borderColor: 'divider' }}>
                <RawScrapeComparePair
                  amazonData={result.targetRawExtract}
                  vendorData={result.sourceRawExtract}
                  asin={asin !== '—' ? asin : identityValue(result, 'listing_id')}
                  sku={sku !== '—' ? sku : skuMeta}
                  maxHeight={{ xs: 200, lg: 240 }}
                />
              </AccordionDetails>
            </Accordion>
          )}
        </Box>
      </DialogContent>
    </Dialog>
  )
}