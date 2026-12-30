/**
 * Parse Quantum Storage product pages (Magento / Porto theme).
 * Field rules mirror vendor extraction spec — no guessing beyond page content.
 */

export const QUAN_NOT_AVAILABLE = 'Not Available'

const PACK_TEXT_PATTERNS = [
  /\((\d+)\s*-\s*[Pp]ack\)/,
  /(\d+)\s*-\s*[Pp]ack\b/,
  /[Ss]old as an?\s+(\d+)\s*-\s*[Pp]ack/,
  /[Pp]ack of\s+(\d+)/,
  /\b(\d+)\s*[Pp]ack\b/,
  /\b(\d+)\s*pieces?\b/i,
]

function isPackSizeSpecificationLabelExcluded(label) {
  const normalized = label.replace(/\s+/g, ' ').trim()
  const lower = normalized.toLowerCase()
  if (/\bwt\.?\b/i.test(normalized)) return true
  if (/\bweight\b/i.test(lower)) return true
  if (/\bcapacity\b/i.test(lower)) return true
  if (/\bshelves\b/i.test(lower)) return true
  if (/^height\b/i.test(normalized)) return true
  if (/^width\b/i.test(normalized)) return true
  if (/^dimensions?\b/i.test(normalized)) return true
  return false
}

/** True when the spec row label denotes units-per-package count (not weight or dimensions). */
function isPackSizeSpecificationLabel(label) {
  const normalized = label.replace(/\s+/g, ' ').trim()
  if (!normalized) return false
  if (isPackSizeSpecificationLabelExcluded(normalized)) return false

  const knownQuantityLabels = [
    /^carton\s*qty\.?/i,
    /^container\s+quantity$/i,
    /^quantity$/i,
    /^qty\.?$/i,
    /^pack\s+size$/i,
    /^case\s+pack$/i,
    /^units\s+per\s+carton$/i,
    /^pieces\s+per\s+pack$/i,
  ]
  if (knownQuantityLabels.some((re) => re.test(normalized))) return true

  const lower = normalized.toLowerCase()
  if (/\bqty\.?\b/i.test(normalized)) return true
  if (/\bquantity\b/i.test(lower)) return true
  if (/units\s+per\b/i.test(lower)) return true
  if (/pieces\s+per\b/i.test(lower)) return true
  if (/carton/i.test(lower) && (/\bqty\b/i.test(normalized) || /\bquantity\b/i.test(lower))) {
    return true
  }

  return false
}

function parseAttributeListRows(tableInnerHtml) {
  const rows = []
  const rowRe =
    /<tr[^>]*>[\s\S]*?<th[^>]*>([\s\S]*?)<\/th>[\s\S]*?<td[^>]*>([\s\S]*?)<\/td>[\s\S]*?<\/tr>/gi
  for (const match of tableInnerHtml.matchAll(rowRe)) {
    const label = stripTags(match[1])
    const value = stripTags(match[2])
    if (label && value) rows.push({ label, value })
  }
  return rows
}

function extractPackSizeFromAttributeList(html) {
  const tableMatches = html.matchAll(
    /<table\s+class="attribute-list"[^>]*>([\s\S]*?)<\/table>/gi,
  )
  for (const tableMatch of tableMatches) {
    const rows = parseAttributeListRows(tableMatch[1])
    for (const { label, value } of rows) {
      if (isPackSizeSpecificationLabel(label)) return value.trim()
    }
  }
  return ''
}

function extractProductDescriptionValue(html) {
  const m = html.match(/<div\s+class="value"[^>]*>([\s\S]*?)<\/div>/i)
  return m ? stripTags(m[1]) : ''
}

function packSizeFromTitleAndDescription(titleText, descriptionText) {
  const corpus = [titleText, descriptionText].filter(Boolean).join('\n')
  if (!corpus) return ''

  for (const pattern of PACK_TEXT_PATTERNS) {
    const m = corpus.match(pattern)
    if (m) {
      if (m[0].includes('-Pack') || m[0].includes('-pack')) {
        return m[0].replace(/[()]/g, '').replace(/\s+/g, ' ').trim()
      }
      const n = m[1]
      if (n) return `${n}-Pack`
    }
  }
  return ''
}

function decodeHtmlEntities(input) {
  return String(input)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number.parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim()
}

function firstMatch(html, pattern) {
  const m = html.match(pattern)
  return m ? decodeHtmlEntities(m[1].trim()) : ''
}

function stripTags(fragment) {
  return decodeHtmlEntities(fragment.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
}

export function isQuantumProductPage(html) {
  return /catalog-product-view/.test(html) && /product-info-main/.test(html)
}

function extractTitleTag(html) {
  return firstMatch(html, /<title[^>]*>([\s\S]*?)<\/title>/i)
}

function extractBrand(html) {
  const titleTag = extractTitleTag(html)
  if (titleTag) {
    const parts = titleTag.split(' - ').map((p) => p.trim()).filter(Boolean)
    const last = parts[parts.length - 1]
    if (last && /quantum storage/i.test(last)) return last
  }
  const metaDesc = firstMatch(html, /<meta\s+name="description"\s+content="([^"]*)"/i)
  if (/quantum storage/i.test(metaDesc)) {
    const m = metaDesc.match(/(Quantum Storage[^.]*)/i)
    if (m) return decodeHtmlEntities(m[1].trim())
  }
  return QUAN_NOT_AVAILABLE
}

function extractH1Title(html) {
  const h1 =
    firstMatch(
      html,
      /<h1[^>]*class="[^"]*page-title[^"]*"[^>]*>[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>/i,
    ) ||
    firstMatch(html, /<h1[^>]*class="[^"]*page-title[^"]*"[^>]*>([\s\S]*?)<\/h1>/i)
  if (h1) return stripTags(h1)

  const ogTitle = firstMatch(html, /<meta\s+property="og:title"\s+content="([^"]*)"/i)
  if (ogTitle) return ogTitle

  const titleTag = extractTitleTag(html)
  if (!titleTag) return QUAN_NOT_AVAILABLE
  const parts = titleTag.split(' - ').map((p) => p.trim()).filter(Boolean)
  if (parts.length >= 2) return parts.slice(1, -1).join(' - ').trim() || parts[0]
  return parts[0] || QUAN_NOT_AVAILABLE
}

function extractModelNumber(html) {
  const fromInfo = firstMatch(
    html,
    /<div\s+class="product-info-content">\s*Model\s*#\s*<span>([^<]*)<\/span>/i,
  )
  if (fromInfo) return fromInfo

  const dataSku = firstMatch(html, /"product_sku"\s*:\s*"([^"]+)"/i)
  if (dataSku) return dataSku

  return QUAN_NOT_AVAILABLE
}

function extractQtyDefault(html) {
  const qtyBlock = html.match(/<input[^>]*\bname="qty"[^>]*>/i)?.[0] ?? ''
  let value = ''
  if (qtyBlock) {
    const valueMatch = qtyBlock.match(/\bvalue="([^"]*)"/i)
    value = valueMatch?.[1]?.trim() ?? ''
  }
  if (!value) {
    value = firstMatch(html, /<input[^>]*\bname="qty"[^>]*\bvalue="([^"]*)"/i)
  }
  return value || ''
}

function extractPackSize(html, titleText) {
  const fromSpecs = extractPackSizeFromAttributeList(html)
  if (fromSpecs) return fromSpecs

  const description = extractProductDescriptionValue(html)
  const fromTitleDesc = packSizeFromTitleAndDescription(titleText, description)
  if (fromTitleDesc) return fromTitleDesc

  const qty = extractQtyDefault(html)
  if (qty) return qty

  return QUAN_NOT_AVAILABLE
}

function extractImage(html) {
  const og = firstMatch(html, /<meta\s+property="og:image"\s+content="([^"]*)"/i)
  if (og) return og

  const gallery =
    firstMatch(html, /<img[^>]*class="[^"]*gallery-placeholder[^"]*"[^>]*\bsrc="([^"]+)"/i) ||
    firstMatch(html, /"full":"(https?:[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i) ||
    firstMatch(
      html,
      /<img[^>]*\bdata-src="(https?:\/\/www\.quantumstorage\.com\/media\/catalog\/product[^"]+)"/i,
    )
  if (gallery) return gallery.replace(/\\\//g, '/')

  return QUAN_NOT_AVAILABLE
}

function extractProductCategory(html) {
  const raw = firstMatch(html, /"product_category"\s*:\s*"([^"]+)"/i)
  if (!raw) return ''
  return raw.replace(/\\u([0-9a-f]{4})/gi, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)))
}

/**
 * @param {string} html Full product page HTML
 * @returns {{
 *   packSize: string
 *   brand: string
 *   title: string
 *   modelNumber: string
 *   upc: string
 *   image: string
 *   productCategory: string
 * }}
 */
export function parseQuantumStorageProductHtml(html) {
  const title = extractH1Title(html)
  return {
    packSize: extractPackSize(html, title),
    brand: extractBrand(html),
    title,
    modelNumber: extractModelNumber(html),
    /** UPC is supplied from user upload/sandbox input, not vendor HTML. */
    upc: QUAN_NOT_AVAILABLE,
    image: extractImage(html),
    productCategory: extractProductCategory(html) || '',
  }
}

/**
 * @param {ReturnType<typeof parseQuantumStorageProductHtml>} fields
 */
export function quantumFieldsToCsvRow(fields) {
  const cols = ['Pack Size', 'Brand', 'Title', 'Model Number', 'UPC', 'Image']
  const values = [
    fields.packSize,
    fields.brand,
    fields.title,
    fields.modelNumber,
    fields.upc,
    fields.image,
  ]
  return { columns: cols, values }
}