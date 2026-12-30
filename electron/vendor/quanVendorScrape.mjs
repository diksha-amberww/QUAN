import {
  isQuantumProductPage,
  parseQuantumStorageProductHtml,
  QUAN_NOT_AVAILABLE,
} from './quanParseProductHtml.mjs'

const BASE_URL = 'https://www.quantumstorage.com'
const FETCH_TIMEOUT_MS = 45_000

const BROWSER_HEADERS = {
  accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
  'accept-language': 'en-US,en;q=0.9',
  'upgrade-insecure-requests': '1',
  'user-agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
}

function pick(row, ...keys) {
  for (const key of keys) {
    const v = row[key]
    if (typeof v === 'string' && v.trim()) return v.trim()
  }
  return ''
}

function productUrlCandidates(sku) {
  const trimmed = String(sku).trim()
  const encoded = encodeURIComponent(trimmed).replace(/%2F/g, '/')
  const paths = [encoded]
  const lower = trimmed.toLowerCase()
  if (lower !== trimmed) paths.push(encodeURIComponent(lower).replace(/%2F/g, '/'))
  return [...new Set(paths)].map((segment) => `${BASE_URL}/${segment}`)
}

/**
 * @param {string} url
 */
async function fetchProductHtml(url) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: BROWSER_HEADERS,
    })
    const html = await res.text()
    return { ok: res.ok, status: res.status, html, finalUrl: res.url || url }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * @param {string} sku
 */
async function loadProductPageHtml(sku) {
  const urls = productUrlCandidates(sku)
  let lastStatus = 0
  let lastError = 'Product page could not be loaded.'

  for (const url of urls) {
    try {
      const result = await fetchProductHtml(url)
      lastStatus = result.status
      if (!result.ok && result.status === 404) continue
      if (isQuantumProductPage(result.html)) {
        return { ok: true, html: result.html, pageUrl: result.finalUrl }
      }
      if (result.ok && !isQuantumProductPage(result.html)) {
        lastError = `URL responded but is not a product page (${url}).`
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (err?.name === 'AbortError') {
        lastError = `Timed out fetching ${url}`
      } else {
        lastError = message
      }
    }
  }

  return {
    ok: false,
    kind: lastStatus === 404 ? 'not_found' : 'network',
    error: `Quantum Storage product not found for SKU "${sku}" (HTTP ${lastStatus || 'n/a'}). ${lastError}`,
  }
}

/**
 * @param {import('./vendorScrapeTypes.mjs').VendorScrapeContext} ctx
 */
export async function quanVendorScrapeListing(ctx) {
  const row = ctx.row ?? {}
  const sku = pick(row, 'part_sku', 'sku')
  if (!sku) {
    return { ok: false, kind: 'parse', error: 'Row is missing part_sku / sku for Quantum Storage scrape.' }
  }

  const pageLoad = await loadProductPageHtml(sku)
  if (!pageLoad.ok) {
    return { ok: false, kind: pageLoad.kind, error: pageLoad.error }
  }

  const fields = parseQuantumStorageProductHtml(pageLoad.html)
  const modelNumber = fields.modelNumber !== QUAN_NOT_AVAILABLE ? fields.modelNumber : sku
  const title = fields.title !== QUAN_NOT_AVAILABLE ? fields.title : QUAN_NOT_AVAILABLE
  const brand = fields.brand !== QUAN_NOT_AVAILABLE ? fields.brand : QUAN_NOT_AVAILABLE
  const packSize = fields.packSize
  /** UPC is not on Quantum vendor pages — always use the upload / sandbox row value. */
  const upc = pick(row, 'upc')
  const imageUrl = fields.image !== QUAN_NOT_AVAILABLE ? fields.image : ''
  const line = fields.productCategory || ''

  const extract = {
    source: 'vendor_website',
    sku: modelNumber !== QUAN_NOT_AVAILABLE ? modelNumber : sku,
    title,
    brand,
    line,
    modelNumber,
    packSize,
    upc,
    imageUrl,
    pageUrl: pageLoad.pageUrl,
    rawAttributes: {
      packSize,
      brand,
      title,
      modelNumber,
      upc,
      image: fields.image,
      productCategory: fields.productCategory || QUAN_NOT_AVAILABLE,
      scrapeConfidence: 1,
      templatePlaceholder: false,
      lastCrawledAt: new Date().toISOString(),
    },
  }

  return { ok: true, extract }
}