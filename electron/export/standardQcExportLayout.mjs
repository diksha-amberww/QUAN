import { comparisonOutcomeForKey, imageSimilarityPercent } from '../qc/listingCompare.mjs'
import { evaluateQcResult } from '../qc/qcResultEvaluation.mjs'

export const STANDARD_QC_EXPORT_COLUMNS = [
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

function identityValue(result, ...keys) {
  for (const key of keys) {
    const field = (result.identity ?? []).find((f) => f.key === key)
    if (field?.value?.trim()) return field.value.trim()
  }
  return ''
}

function comparisonPair(result, key) {
  const field = (result.comparisons ?? []).find((c) => c.key === key)
  return {
    source: field?.sourceValue?.trim() || '—',
    target: field?.targetValue?.trim() || '—',
  }
}

function outcomeToYesNo(outcome) {
  if (outcome === 'MATCH') return 'YES'
  if (outcome === 'MISMATCH') return 'NO'
  return '—'
}

function verdictLabel(verdict) {
  return String(verdict).replace(/_/g, ' ')
}

function formatAttrValue(value) {
  if (value == null) return ''
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value).trim()
  }
  if (Array.isArray(value)) {
    return value
      .map((entry) => {
        if (entry && typeof entry === 'object' && 'value' in entry) return formatAttrValue(entry.value)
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

function flattenAttributes(obj, prefix = '') {
  const out = []
  if (!obj || typeof obj !== 'object') return out
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (value && typeof value === 'object' && !Array.isArray(value) && path.split('.').length < 4) {
      const nested = value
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

function collectPackLines(attrs) {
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

function collectSpecifications(attrs, spApiRoot) {
  const lines = []
  if (attrs) {
    const flat = flattenAttributes(attrs)
    for (const row of flat) {
      if (
        !PACK_KEY_RE.test(row.key) &&
        !/price|currency|scrape|token|confidence|lastCrawled|templatePlaceholder/i.test(row.key)
      ) {
        lines.push(`${row.key}: ${row.value}`)
      }
    }
  }
  if (spApiRoot?.attributes) {
    for (const row of flattenAttributes(spApiRoot.attributes, 'spApi.attributes')) {
      if (!PACK_KEY_RE.test(row.key)) lines.push(`${row.key}: ${row.value}`)
    }
  }
  return [...new Set(lines)].join(' · ') || '—'
}

function pickDescription(extract) {
  const attrs = extract?.rawAttributes
  if (!attrs) return '—'
  for (const key of ['description', 'product_description', 'productDescription', 'longDescription']) {
    const v = formatAttrValue(attrs[key])
    if (v) return v
  }
  return '—'
}

function resolvedOutcome(evaluation, key) {
  const field = evaluation.comparisons.find((c) => c.key === key)
  return field?.outcome ?? null
}

function specsComparisonYesNo(specsVendor, specsAmazon) {
  if (specsVendor === '—' && specsAmazon === '—') return '—'
  const a = specsVendor.replace(/\s+/g, ' ').trim().toLowerCase()
  const b = specsAmazon.replace(/\s+/g, ' ').trim().toLowerCase()
  if (!a || !b || a === '—' || b === '—') return '—'
  return a === b ? 'YES' : 'NO'
}

export function buildStandardQcExportMatrix(results, resolution) {
  const thresholds = {
    titleSimilarityPercent: resolution?.titleSimilarityPercent ?? 70,
    imageSimilarityPercent: resolution?.imageSimilarityPercent ?? 70,
  }
  const brandAliases = resolution?.brandAliases ?? []

  const headers = STANDARD_QC_EXPORT_COLUMNS.map((c) => c.label)
  const rows = results.map((result) => {
    const evaluation = evaluateQcResult(result, thresholds, brandAliases)
    const vendor = result.sourceRawExtract
    const amazon = result.targetRawExtract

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

    const imagePct =
      image.source !== '—' && image.target !== '—'
        ? String(imageSimilarityPercent(image.source, image.target))
        : '—'

    const vendorAttrs = vendor?.rawAttributes
    const amazonAttrs = amazon?.rawAttributes
    const specsVendor = collectSpecifications(vendorAttrs)
    const specsAmazon = collectSpecifications(amazonAttrs, amazonAttrs?.spApi)

    let descVendor =
      result.comparisons?.find((c) => c.key === 'description')?.sourceValue?.trim() || '—'
    let descAmazon =
      result.comparisons?.find((c) => c.key === 'description')?.targetValue?.trim() || '—'
    if (descVendor === '—') descVendor = pickDescription(vendor)
    if (descAmazon === '—') descAmazon = pickDescription(amazon)

    const titleOutcome = resolvedOutcome(evaluation, 'title')

    const values = {
      asin,
      vendor_model: vendorModel,
      verdict: verdictLabel(evaluation.verdict),
      pack_vendor: pack.source,
      pack_amazon: pack.target,
      pack_result: outcomeToYesNo(resolvedOutcome(evaluation, 'pack')),
      brand_vendor: brand.source,
      brand_amazon: brand.target,
      brand_result: outcomeToYesNo(resolvedOutcome(evaluation, 'brand')),
      title_vendor: title.source,
      title_amazon: title.target,
      title_result: outcomeToYesNo(titleOutcome),
      title_comparison: outcomeToYesNo(titleOutcome),
      model_vendor: model.source,
      model_amazon: model.target,
      model_result: outcomeToYesNo(resolvedOutcome(evaluation, 'model')),
      upc_vendor: upc.source,
      upc_amazon: upc.target,
      upc_result: outcomeToYesNo(resolvedOutcome(evaluation, 'upc')),
      image_pct: imagePct,
      image_result: outcomeToYesNo(resolvedOutcome(evaluation, 'image')),
      pack_attrs_vendor: collectPackLines(vendorAttrs),
      pack_attrs_amazon: collectAmazonPackData(amazon, amazonAttrs),
      specs_amazon: specsAmazon,
      specs_vendor: specsVendor,
      specs_result: specsComparisonYesNo(specsVendor, specsAmazon),
      desc_vendor: descVendor,
      desc_amazon: descAmazon,
      desc_result: descriptionResultYesNo(result, thresholds, brandAliases, descVendor, descAmazon),
      sku: vendorModel,
      vendor_url: vendor?.pageUrl || '—',
      amazon_url:
        amazon?.listingUrl ||
        (asin && asin !== '—' ? `https://www.amazon.com/dp/${asin}` : '—'),
      price_vendor: price.source !== '—' ? price.source : formatPrice(vendor),
      price_amazon: price.target !== '—' ? price.target : formatPrice(amazon),
      price_result: outcomeToYesNo(resolvedOutcome(evaluation, 'price')),
      fail_reason: evaluation.failReason === '—' ? '—' : evaluation.failReason,
    }

    return STANDARD_QC_EXPORT_COLUMNS.map((col) => values[col.key] ?? '—')
  })

  return { headers, rows }
}

function collectAmazonPackData(amazon, amazonAttrs) {
  const parts = []
  if (amazon?.packSize?.trim()) parts.push(`packSize: ${amazon.packSize}`)
  if (amazonAttrs?.spApi?.attributes) {
    const packFromCatalog = collectPackLines(amazonAttrs.spApi.attributes)
    if (packFromCatalog !== '—') parts.push(packFromCatalog)
  }
  return parts.length ? parts.join(' · ') : '—'
}

function formatPrice(extract) {
  const n = extract?.rawAttributes?.priceUsd
  if (typeof n === 'number' && Number.isFinite(n)) return n.toFixed(2)
  return '—'
}

function descriptionResultYesNo(result, thresholds, brandAliases, vendor, amazon) {
  const field =
    result.comparisons?.find((c) => c.key === 'description') ??
    result.comparisons?.find((c) => c.key === 'desc')
  if (field) {
    return outcomeToYesNo(
      comparisonOutcomeForKey(field.key, field.sourceValue, field.targetValue, thresholds, brandAliases),
    )
  }
  if (vendor === '—' || amazon === '—') return '—'
  return vendor.trim().toLowerCase() === amazon.trim().toLowerCase() ? 'YES' : 'NO'
}