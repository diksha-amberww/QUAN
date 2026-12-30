import { claudeTitleImageSimilarityScores } from './claudeListingSimilarity.mjs'

const DEFAULT_PRICE_VARIANCE_PERCENT = 15

function normalizeLoose(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function tokenSet(value) {
  return normalizeLoose(value).split(' ').filter(Boolean)
}

function titleSimilarityPercent(source, target) {
  const a = tokenSet(source)
  const b = tokenSet(target)
  if (a.length === 0 && b.length === 0) return 100
  if (a.length === 0 || b.length === 0) return 0
  const setB = new Set(b)
  const matches = a.filter((w) => setB.has(w)).length
  return Math.round((matches / Math.max(a.length, b.length)) * 100)
}

function picsumSeed(url) {
  const match = String(url).match(/\/seed\/([^/]+)\//)
  return match ? decodeURIComponent(match[1]) : url
}

export function imageSimilarityPercent(sourceUrl, targetUrl) {
  if (!sourceUrl || !targetUrl) return 0
  if (sourceUrl === targetUrl) return 100
  return titleSimilarityPercent(picsumSeed(sourceUrl), picsumSeed(targetUrl))
}

function priceVariancePercent(source, target) {
  const parse = (value) => {
    const n = Number.parseFloat(String(value).replace(/[^0-9.-]+/g, ''))
    return Number.isFinite(n) ? n : null
  }
  const s = parse(source)
  const t = parse(target)
  if (s === null || t === null) return 100
  if (s === 0 && t === 0) return 0
  const base = Math.max(Math.abs(s), Math.abs(t))
  if (base === 0) return 0
  return Math.round((Math.abs(s - t) / base) * 100)
}

function exactCompareOutcome(source, target) {
  if (!source || source === '—' || !target || target === '—') return 'REVIEW'
  return normalizeLoose(source) === normalizeLoose(target) ? 'MATCH' : 'MISMATCH'
}

function normalizeModelNumber(value) {
  return String(value).toLowerCase().replace(/[^a-z0-9]/g, '')
}

function longestCommonSubstringLength(a, b) {
  if (!a.length || !b.length) return 0
  let max = 0
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      let len = 0
      while (i + len < a.length && j + len < b.length && a[i + len] === b[j + len]) {
        len++
      }
      if (len > max) max = len
    }
  }
  return max
}

function modelNumbersEquivalent(source, target) {
  const a = normalizeModelNumber(source)
  const b = normalizeModelNumber(target)
  if (!a || !b) return false
  if (a === b) return true

  const shorter = a.length <= b.length ? a : b
  const longer = a.length <= b.length ? b : a

  if (shorter.length >= 2 && longer.includes(shorter)) return true

  const common = longestCommonSubstringLength(a, b)
  if (common >= 3 && common >= Math.ceil(shorter.length * 0.6)) return true

  return false
}

function modelCompareOutcome(source, target) {
  if (!source || source === '—' || !target || target === '—') return 'REVIEW'
  return modelNumbersEquivalent(source, target) ? 'MATCH' : 'MISMATCH'
}

function isBrandAliasMatch(vendorBrand, amazonBrand, aliases) {
  const vendor = String(vendorBrand).trim()
  const amazon = String(amazonBrand).trim()
  if (!vendor || !amazon || !Array.isArray(aliases) || aliases.length === 0) return false
  return aliases.some(
    (row) => String(row.vendorBrand ?? '').trim() === vendor && String(row.amazonBrand ?? '').trim() === amazon,
  )
}

export function outcomeFromSimilarityPercent(sim, thresholdPercent) {
  if (sim >= thresholdPercent) return 'MATCH'
  if (sim >= Math.round(thresholdPercent * 0.65)) return 'REVIEW'
  return 'MISMATCH'
}

export function comparisonOutcomeForKey(
  key,
  sourceValue,
  targetValue,
  thresholds,
  brandAliases,
  similarityPercent,
) {
  switch (key) {
    case 'title': {
      const sim =
        similarityPercent != null ? similarityPercent : titleSimilarityPercent(sourceValue, targetValue)
      return outcomeFromSimilarityPercent(sim, thresholds.titleSimilarityPercent)
    }
    case 'image': {
      const sim =
        similarityPercent != null ? similarityPercent : imageSimilarityPercent(sourceValue, targetValue)
      return outcomeFromSimilarityPercent(sim, thresholds.imageSimilarityPercent)
    }
    case 'price': {
      const variance = priceVariancePercent(sourceValue, targetValue)
      if (variance <= DEFAULT_PRICE_VARIANCE_PERCENT) return 'MATCH'
      if (variance <= DEFAULT_PRICE_VARIANCE_PERCENT + 10) return 'REVIEW'
      return 'MISMATCH'
    }
    case 'brand': {
      if (isBrandAliasMatch(sourceValue, targetValue, brandAliases)) return 'MATCH'
      return exactCompareOutcome(sourceValue, targetValue)
    }
    case 'model':
      return modelCompareOutcome(sourceValue, targetValue)
    default:
      return exactCompareOutcome(sourceValue, targetValue)
  }
}

export function deriveVerdictFromOutcomes(comparisons) {
  if (comparisons.some((c) => c.outcome === 'MISMATCH')) return 'FAIL'
  if (comparisons.some((c) => c.outcome === 'REVIEW')) return 'MANUAL_REVIEW'
  return 'PASS'
}

function deriveVerdict(comparisons) {
  return deriveVerdictFromOutcomes(comparisons)
}

function pickRow(row, ...keys) {
  for (const key of keys) {
    const v = row[key]
    if (typeof v === 'string' && v.trim()) return v.trim()
  }
  return ''
}

/**
 * @param {import('../vendor/vendorScrapeTypes.mjs').VendorListingExtract} vendorExtract
 * @param {object} amazonExtract
 * @param {Record<string, string>} row
 * @param {object} thresholds
 * @param {Array<{ amazonBrand: string, vendorBrand: string }>} brandAliases
 * @param {{ titleSimilarityPercent: number, imageSimilarityPercent: number, inputTokens: number, outputTokens: number }} aiScores
 * @param {string} [claudeCompareError]
 */
function buildListingQcPayload(
  vendorExtract,
  amazonExtract,
  row,
  thresholds,
  brandAliases,
  aiScores,
  claudeCompareError,
) {
  /** Vendor site has no UPC — compare and export using the user-provided row UPC only. */
  const inputUpc = pickRow(row, 'upc')
  const vendorExtractOut = {
    ...vendorExtract,
    upc: inputUpc,
    rawAttributes: { ...vendorExtract.rawAttributes, upc: inputUpc },
  }

  const titleAiReady = aiScores != null
  const comparisons = [
    {
      key: 'title',
      label: 'Title',
      sourceValue: vendorExtract.title,
      targetValue: amazonExtract.title,
      similarityPercent: titleAiReady ? aiScores.titleSimilarityPercent : undefined,
      outcome: titleAiReady
        ? comparisonOutcomeForKey(
            'title',
            vendorExtract.title,
            amazonExtract.title,
            thresholds,
            brandAliases,
            aiScores.titleSimilarityPercent,
          )
        : 'REVIEW',
    },
    {
      key: 'image',
      label: 'Image',
      sourceValue: vendorExtract.imageUrl,
      targetValue: amazonExtract.imageUrl,
      similarityPercent: titleAiReady ? aiScores.imageSimilarityPercent : undefined,
      outcome: titleAiReady
        ? comparisonOutcomeForKey(
            'image',
            vendorExtract.imageUrl,
            amazonExtract.imageUrl,
            thresholds,
            brandAliases,
            aiScores.imageSimilarityPercent,
          )
        : 'REVIEW',
    },
    {
      key: 'brand',
      label: 'Brand',
      sourceValue: vendorExtract.brand,
      targetValue: amazonExtract.brand,
      outcome: comparisonOutcomeForKey(
        'brand',
        vendorExtract.brand,
        amazonExtract.brand,
        thresholds,
        brandAliases,
      ),
    },
    {
      key: 'model',
      label: 'Model Number',
      sourceValue: vendorExtract.modelNumber,
      targetValue: amazonExtract.modelNumber,
      outcome: comparisonOutcomeForKey(
        'model',
        vendorExtract.modelNumber,
        amazonExtract.modelNumber,
        thresholds,
        brandAliases,
      ),
    },
    {
      key: 'pack',
      label: 'Pack Size',
      sourceValue: vendorExtract.packSize,
      targetValue: amazonExtract.packSize,
      outcome: comparisonOutcomeForKey(
        'pack',
        vendorExtract.packSize,
        amazonExtract.packSize,
        thresholds,
        brandAliases,
      ),
    },
    {
      key: 'upc',
      label: 'UPC',
      sourceValue: inputUpc,
      targetValue: amazonExtract.upc,
      outcome: comparisonOutcomeForKey('upc', inputUpc, amazonExtract.upc, thresholds, brandAliases),
    },
  ]

  if (claudeCompareError) {
    comparisons.push({
      key: 'claude_title_image',
      label: 'Title/Image (Claude)',
      sourceValue: '—',
      targetValue: claudeCompareError.slice(0, 280),
      outcome: 'REVIEW',
    })
  }

  const sku = vendorExtract.sku || pickRow(row, 'part_sku', 'sku') || 'SKU-UNKNOWN'
  const asin = amazonExtract.asin || pickRow(row, 'asin')
  const brand = vendorExtract.brand || pickRow(row, 'brand')

  return {
    identity: [
      { key: 'sku', label: 'SKU', value: sku },
      { key: 'listing_id', label: 'ASIN', value: asin },
      { key: 'brand', label: 'Brand', value: brand },
    ],
    verdict: claudeCompareError ? 'MANUAL_REVIEW' : deriveVerdict(comparisons),
    comparisons,
    asinExtract: amazonExtract,
    vendorExtract: vendorExtractOut,
    inputTokens: aiScores?.inputTokens ?? 0,
    outputTokens: aiScores?.outputTokens ?? 0,
    claudeCompareError: claudeCompareError || undefined,
  }
}

/**
 * Step 3 — Claude title/image match only (vendor + Amazon data must already be loaded).
 * @param {import('../vendor/vendorScrapeTypes.mjs').VendorListingExtract} vendorExtract
 * @param {object} amazonExtract
 * @param {Record<string, string>} row
 * @param {object} thresholds
 * @param {Array<{ amazonBrand: string, vendorBrand: string }>} brandAliases
 */
export async function compareListings(vendorExtract, amazonExtract, row, thresholds, brandAliases = []) {
  const aiResult = await claudeTitleImageSimilarityScores({
    vendorTitle: vendorExtract.title,
    amazonTitle: amazonExtract.title,
    vendorImageUrl: vendorExtract.imageUrl,
    amazonImageUrl: amazonExtract.imageUrl,
  })

  if (!aiResult.ok) {
    return buildListingQcPayload(
      vendorExtract,
      amazonExtract,
      row,
      thresholds,
      brandAliases,
      null,
      aiResult.error,
    )
  }

  return buildListingQcPayload(
    vendorExtract,
    amazonExtract,
    row,
    thresholds,
    brandAliases,
    aiResult,
    undefined,
  )
}
