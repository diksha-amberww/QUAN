import type { AmazonListingExtract, VendorListingExtract } from '../types/listingExtract'
import type { QcResult } from '../types/qc'
import type { QcResolutionParams } from '../types/qcResolution'
import {
  imageSimilarityPercent,
  resolveQcResultEvaluation,
  resolvedComparisonOutcome,
  comparisonOutcomeForKey,
  type QcCompareOutcome,
} from './qcThresholdComparison'

export type StandardExportColumn = {
  key: string
  label: string
}

/** User-required batch Excel column order and headers. */
export const STANDARD_QC_EXPORT_COLUMNS: StandardExportColumn[] = [
  { key: 'asin', label: 'ASIN' },
  { key: 'vendor_model', label: 'VENDOR MODEL' },
  { key: 'verdict', label: 'VERDICT' },
  { key: 'pack_vendor', label: 'Pack Size Vendor' },
  { key: 'pack_amazon', label: 'Pack Size Amazon' },
  { key: 'pack_result', label: 'Pack Size Result' },
  { key: 'brand_vendor', label: 'Brand Vendor' },
  { key: 'brand_amazon', label: 'Brand Amazon' },
  { key: 'brand_result', label: 'Brand Result' },
  { key: 'title_vendor', label: 'Title Vendor' },
  { key: 'title_amazon', label: 'Title Amazon' },
  { key: 'title_result', label: 'Title Result' },
  { key: 'title_comparison', label: 'Title Comparison' },
  { key: 'model_vendor', label: 'Model Number Vendor' },
  { key: 'model_amazon', label: 'Model Number Amazon' },
  { key: 'model_result', label: 'Model Number Result' },
  { key: 'upc_vendor', label: 'UPC Vendor' },
  { key: 'upc_amazon', label: 'UPC Amazon' },
  { key: 'upc_result', label: 'UPC Result' },
  { key: 'image_pct', label: 'Image Comparison Percentage' },
  { key: 'image_result', label: 'Image Result' },
  { key: 'pack_attrs_vendor', label: 'All Pack Size related Attributes from Vendor' },
  { key: 'pack_attrs_amazon', label: 'All Pack Size related data from Amazon' },
  { key: 'specs_amazon', label: 'Specifications full list Amazon' },
  { key: 'specs_vendor', label: 'Specifications full list vendor' },
  { key: 'specs_result', label: 'Specifications Result' },
  { key: 'desc_vendor', label: 'Description Vendor' },
  { key: 'desc_amazon', label: 'Description Amazon' },
  { key: 'desc_result', label: 'Description Result' },
  { key: 'sku', label: 'Vendor SKU' },
  { key: 'vendor_url', label: 'Vendor URL' },
  { key: 'amazon_url', label: 'Amazon URL' },
  { key: 'price_vendor', label: 'Price Vendor' },
  { key: 'price_amazon', label: 'Price Amazon' },
  { key: 'price_result', label: 'Price Result' },
  { key: 'fail_reason', label: 'QC Fail Reason' },
]

const PACK_KEY_RE =
  /pack|package|quantity|volume|items|unit.?count|case.?of|pack.?of|number_of_items|item_package/i

function identityValue(result: QcResult, ...keys: string[]): string {
  for (const key of keys) {
    const field = result.identity.find((f) => f.key === key)
    if (field?.value?.trim()) return field.value.trim()
  }
  return ''
}

function comparisonPair(result: QcResult, key: string): { source: string; target: string } {
  const field = result.comparisons.find((c) => c.key === key)
  return {
    source: field?.sourceValue?.trim() || '—',
    target: field?.targetValue?.trim() || '—',
  }
}

function outcomeToYesNo(outcome: QcCompareOutcome | null | undefined): string {
  if (outcome === 'MATCH') return 'YES'
  if (outcome === 'MISMATCH') return 'NO'
  return '—'
}

function verdictLabel(verdict: string): string {
  return verdict.replace(/_/g, ' ')
}

function asVendorExtract(raw: unknown): VendorListingExtract | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as VendorListingExtract
  if (o.source === 'vendor_website') return o
  return raw as VendorListingExtract
}

function asAmazonExtract(raw: unknown): AmazonListingExtract | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as AmazonListingExtract
  if (o.source === 'amazon') return o
  return raw as AmazonListingExtract
}

function formatAttrValue(value: unknown): string {
  if (value == null) return ''
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value).trim()
  }
  if (Array.isArray(value)) {
    return value
      .map((entry) => {
        if (entry && typeof entry === 'object' && 'value' in entry) {
          return formatAttrValue((entry as { value: unknown }).value)
        }
        return formatAttrValue(entry)
      })
      .filter(Boolean)
      .join(', ')
  }
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value)
    } catch {
      return ''
    }
  }
  return ''
}

function flattenAttributes(obj: Record<string, unknown>, prefix = ''): Array<{ key: string; value: string }> {
  const out: Array<{ key: string; value: string }> = []
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (value && typeof value === 'object' && !Array.isArray(value) && path.split('.').length < 4) {
      const nested = value as Record<string, unknown>
      if ('value' in nested && Object.keys(nested).length <= 3) {
        const formatted = formatAttrValue(nested.value)
        if (formatted) out.push({ key: path, value: formatted })
      } else {
        out.push(...flattenAttributes(nested, path))
      }
    } else {
      const formatted = formatAttrValue(value)
      if (formatted) out.push({ key: path, value: formatted })
    }
  }
  return out
}

function collectPackLines(attrs: Record<string, unknown> | undefined): string {
  if (!attrs) return '—'
  const flat = flattenAttributes(attrs)
  const packLines = flat.filter((row) => PACK_KEY_RE.test(row.key) || PACK_KEY_RE.test(row.value))
  if (packLines.length === 0) {
    const packSize = formatAttrValue(attrs.packSize)
    if (packSize) return `packSize: ${packSize}`
    return '—'
  }
  return packLines.map((row) => `${row.key}: ${row.value}`).join(' · ')
}

function amazonCatalogAttributes(raw: unknown): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const spApi = (raw as { spApi?: { attributes?: Record<string, unknown> } }).spApi
  if (spApi?.attributes && typeof spApi.attributes === 'object') return spApi.attributes
  const attrs = (raw as { attributes?: Record<string, unknown> }).attributes
  return attrs && typeof attrs === 'object' ? attrs : undefined
}

function collectAmazonPackData(amazonRaw: unknown): string {
  const extract = asAmazonExtract(amazonRaw)
  const parts: string[] = []
  if (extract?.packSize?.trim()) parts.push(`packSize: ${extract.packSize}`)
  const catalogAttrs = amazonCatalogAttributes(extract?.rawAttributes)
  if (catalogAttrs) {
    const packFromCatalog = collectPackLines(catalogAttrs)
    if (packFromCatalog !== '—') parts.push(packFromCatalog)
  }
  return parts.length ? parts.join(' · ') : '—'
}

function collectSpecifications(attrs: Record<string, unknown> | undefined, spApiRoot?: unknown): string {
  const lines: string[] = []
  if (attrs) {
    const flat = flattenAttributes(attrs)
    const specLike = flat.filter(
      (row) =>
        !PACK_KEY_RE.test(row.key) &&
        !/price|currency|scrape|token|confidence|lastCrawled|templatePlaceholder/i.test(row.key),
    )
    for (const row of specLike) {
      lines.push(`${row.key}: ${row.value}`)
    }
  }
  if (spApiRoot && typeof spApiRoot === 'object') {
    const root = spApiRoot as { attributes?: Record<string, unknown> }
    if (root.attributes) {
      const flat = flattenAttributes(root.attributes, 'spApi.attributes')
      for (const row of flat) {
        if (!PACK_KEY_RE.test(row.key)) lines.push(`${row.key}: ${row.value}`)
      }
    }
  }
  const unique = [...new Set(lines)]
  return unique.length ? unique.join(' · ') : '—'
}

function pickDescription(extract: VendorListingExtract | AmazonListingExtract | null): string {
  if (!extract?.rawAttributes) return '—'
  const attrs = extract.rawAttributes
  for (const key of ['description', 'product_description', 'productDescription', 'longDescription']) {
    const v = formatAttrValue(attrs[key])
    if (v) return v
  }
  return '—'
}

function descriptionFromComparison(result: QcResult): { vendor: string; amazon: string } {
  const field =
    result.comparisons.find((c) => c.key === 'description') ??
    result.comparisons.find((c) => c.key === 'desc') ??
    result.comparisons.find((c) => c.key === 'product_description')
  if (field) {
    return {
      vendor: field.sourceValue?.trim() || '—',
      amazon: field.targetValue?.trim() || '—',
    }
  }
  const vendor = asVendorExtract(result.sourceRawExtract)
  const amazon = asAmazonExtract(result.targetRawExtract)
  return {
    vendor: pickDescription(vendor),
    amazon: pickDescription(amazon),
  }
}

function specsComparisonYesNo(specsVendor: string, specsAmazon: string): string {
  if (specsVendor === '—' && specsAmazon === '—') return '—'
  const a = specsVendor.replace(/\s+/g, ' ').trim().toLowerCase()
  const b = specsAmazon.replace(/\s+/g, ' ').trim().toLowerCase()
  if (!a || !b || a === '—' || b === '—') return '—'
  return a === b ? 'YES' : 'NO'
}

function descriptionResultYesNo(
  result: QcResult,
  params: QcResolutionParams,
  brandAliases: QcResolutionParams['brandAliases'],
): string {
  const field =
    result.comparisons.find((c) => c.key === 'description') ??
    result.comparisons.find((c) => c.key === 'desc') ??
    result.comparisons.find((c) => c.key === 'product_description')
  if (field) {
    return outcomeToYesNo(
      comparisonOutcomeForKey(field.key, field.sourceValue, field.targetValue, params, {
        brandAliases,
      }),
    )
  }
  const { vendor, amazon } = descriptionFromComparison(result)
  if (vendor === '—' || amazon === '—') return '—'
  return vendor.trim().toLowerCase() === amazon.trim().toLowerCase() ? 'YES' : 'NO'
}

function extractUrl(raw: unknown, ...paths: string[]): string {
  if (!raw || typeof raw !== 'object') return ''
  const obj = raw as Record<string, unknown>
  for (const path of paths) {
    const v = obj[path]
    if (typeof v === 'string' && v.trim()) return v.trim()
  }
  return ''
}

function formatPrice(raw: unknown): string {
  if (!raw || typeof raw !== 'object') return '—'
  const attrs = (raw as { rawAttributes?: { priceUsd?: number } }).rawAttributes
  const n = attrs?.priceUsd
  if (typeof n === 'number' && Number.isFinite(n)) return n.toFixed(2)
  return '—'
}

export function buildStandardQcExportRow(result: QcResult, params: QcResolutionParams): Record<string, string> {
  const evaluation = resolveQcResultEvaluation(result, params, { brandAliases: params.brandAliases })
  const vendor = asVendorExtract(result.sourceRawExtract)
  const amazon = asAmazonExtract(result.targetRawExtract)

  const asin = identityValue(result, 'listing_id', 'asin') || amazon?.asin || '—'
  const vendorModel =
    identityValue(result, 'sku', 'part_sku', 'vendor_sku') ||
    vendor?.sku ||
    vendor?.modelNumber ||
    comparisonPair(result, 'model').source ||
    result.id ||
    '—'

  const pack = comparisonPair(result, 'pack')
  const brand = comparisonPair(result, 'brand')
  const title = comparisonPair(result, 'title')
  const model = comparisonPair(result, 'model')
  const upc = comparisonPair(result, 'upc')
  const price = comparisonPair(result, 'price')
  const image = comparisonPair(result, 'image')

  const imagePct = image.source !== '—' && image.target !== '—'
    ? String(imageSimilarityPercent(image.source, image.target))
    : '—'

  const vendorAttrs = vendor?.rawAttributes as Record<string, unknown> | undefined
  const amazonAttrs = amazon?.rawAttributes as Record<string, unknown> | undefined
  const specsVendor = collectSpecifications(vendorAttrs)
  const specsAmazon = collectSpecifications(amazonAttrs, amazonAttrs?.spApi)
  const desc = descriptionFromComparison(result)
  if (desc.vendor === '—' && vendor) desc.vendor = pickDescription(vendor)
  if (desc.amazon === '—' && amazon) desc.amazon = pickDescription(amazon)

  const titleOutcome = resolvedComparisonOutcome(evaluation, 'title')

  return {
    asin,
    vendor_model: vendorModel,
    verdict: verdictLabel(evaluation.verdict),
    pack_vendor: pack.source,
    pack_amazon: pack.target,
    pack_result: outcomeToYesNo(resolvedComparisonOutcome(evaluation, 'pack')),
    brand_vendor: brand.source,
    brand_amazon: brand.target,
    brand_result: outcomeToYesNo(resolvedComparisonOutcome(evaluation, 'brand')),
    title_vendor: title.source,
    title_amazon: title.target,
    title_result: outcomeToYesNo(titleOutcome),
    title_comparison: outcomeToYesNo(titleOutcome),
    model_vendor: model.source,
    model_amazon: model.target,
    model_result: outcomeToYesNo(resolvedComparisonOutcome(evaluation, 'model')),
    upc_vendor: upc.source,
    upc_amazon: upc.target,
    upc_result: outcomeToYesNo(resolvedComparisonOutcome(evaluation, 'upc')),
    image_pct: imagePct,
    image_result: outcomeToYesNo(resolvedComparisonOutcome(evaluation, 'image')),
    pack_attrs_vendor: collectPackLines(vendorAttrs),
    pack_attrs_amazon: collectAmazonPackData(amazon),
    specs_amazon: specsAmazon,
    specs_vendor: specsVendor,
    specs_result: specsComparisonYesNo(specsVendor, specsAmazon),
    desc_vendor: desc.vendor,
    desc_amazon: desc.amazon,
    desc_result: descriptionResultYesNo(result, params, params.brandAliases),
    sku: vendorModel,
    vendor_url:
      extractUrl(vendor, 'pageUrl', 'url') || extractUrl(result.sourceRawExtract, 'pageUrl', 'url') || '—',
    amazon_url:
      extractUrl(amazon, 'listingUrl', 'pageUrl') ||
      (asin && asin !== '—' ? `https://www.amazon.com/dp/${asin}` : '—'),
    price_vendor: price.source !== '—' ? price.source : formatPrice(vendor),
    price_amazon: price.target !== '—' ? price.target : formatPrice(amazon),
    price_result: outcomeToYesNo(resolvedComparisonOutcome(evaluation, 'price')),
    fail_reason: evaluation.failReason === '—' ? '—' : evaluation.failReason,
  }
}

export function buildStandardQcExportMatrix(
  results: QcResult[],
  params: QcResolutionParams,
): { headers: string[]; rows: string[][] } {
  const headers = STANDARD_QC_EXPORT_COLUMNS.map((c) => c.label)
  const rows = results.map((result) => {
    const values = buildStandardQcExportRow(result, params)
    return STANDARD_QC_EXPORT_COLUMNS.map((col) => values[col.key] ?? '—')
  })
  return { headers, rows }
}