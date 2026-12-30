import { getDecryptedValues } from '../credentialsStore.mjs'
import { ANTHROPIC_API_KEY_STORAGE, CLAUDE_QC_COMPARE_MODEL } from './claudeQcConfig.mjs'

async function loadAnthropicApiKey() {
  const values = await getDecryptedValues([ANTHROPIC_API_KEY_STORAGE])
  return values[ANTHROPIC_API_KEY_STORAGE]?.trim() || ''
}

const MISSING_KEY_MESSAGE =
  'Claude API key is not configured. Open Credentials → Claude AI and save your Anthropic API key.'

async function fetchImageContentBlock(url) {
  const trimmed = String(url ?? '').trim()
  if (!trimmed || trimmed === '—') return null
  try {
    const res = await fetch(trimmed, { signal: AbortSignal.timeout(20_000) })
    if (!res.ok) return null
    const mediaType = res.headers.get('content-type')?.split(';')[0]?.trim() || 'image/jpeg'
    if (!mediaType.startsWith('image/')) return null
    const data = Buffer.from(await res.arrayBuffer()).toString('base64')
    return {
      type: 'image',
      source: { type: 'base64', media_type: mediaType, data },
    }
  } catch {
    return null
  }
}

function parseSimilarityPayload(text) {
  const trimmed = String(text).trim()
  let parsed
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/)
    if (!match) throw new Error('Claude returned a non-JSON similarity response.')
    parsed = JSON.parse(match[0])
  }
  const titleSimilarityPercent = Math.round(Number(parsed.titleSimilarityPercent))
  const imageSimilarityPercent = Math.round(Number(parsed.imageSimilarityPercent))
  if (!Number.isFinite(titleSimilarityPercent) || !Number.isFinite(imageSimilarityPercent)) {
    throw new Error('Claude similarity response is missing numeric scores.')
  }
  return {
    titleSimilarityPercent: Math.min(100, Math.max(0, titleSimilarityPercent)),
    imageSimilarityPercent: Math.min(100, Math.max(0, imageSimilarityPercent)),
  }
}

/**
 * Score vendor vs Amazon title and product images with Claude Haiku 5.5.
 * API key is read only from the encrypted Credentials store.
 */
/**
 * Claude title/image matching — step 3 only. Never used for vendor HTML or Amazon OAuth fetches.
 * @returns {Promise<
 *   | { ok: true, titleSimilarityPercent: number, imageSimilarityPercent: number, inputTokens: number, outputTokens: number }
 *   | { ok: false, error: string }
 * >}
 */
export async function claudeTitleImageSimilarityScores({
  vendorTitle,
  amazonTitle,
  vendorImageUrl,
  amazonImageUrl,
}) {
  const apiKey = await loadAnthropicApiKey()
  if (!apiKey) {
    return { ok: false, error: MISSING_KEY_MESSAGE }
  }

  const content = [
    {
      type: 'text',
      text: `You are a product listing QC assistant. Compare the vendor listing to the Amazon listing.

Vendor title:
${vendorTitle || '—'}

Amazon title:
${amazonTitle || '—'}

The following images (if any) are the vendor product image first, then the Amazon product image.

Return ONLY valid JSON with no markdown:
{"titleSimilarityPercent":<0-100>,"imageSimilarityPercent":<0-100>}

titleSimilarityPercent: semantic similarity — would a shopper think these titles describe the same product?
imageSimilarityPercent: visual similarity of product/packaging; if either image is missing, use 0.`,
    },
  ]

  const vendorImage = await fetchImageContentBlock(vendorImageUrl)
  const amazonImage = await fetchImageContentBlock(amazonImageUrl)
  if (vendorImage) content.push(vendorImage)
  if (amazonImage) content.push(amazonImage)

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: CLAUDE_QC_COMPARE_MODEL,
      max_tokens: 256,
      thinking: { type: 'disabled' },
      messages: [{ role: 'user', content }],
    }),
  })

  const rawBody = await res.text()
  if (!res.ok) {
    return {
      ok: false,
      error: `Claude API request failed (${res.status}): ${rawBody.slice(0, 240)}`,
    }
  }

  let data
  try {
    data = JSON.parse(rawBody)
  } catch {
    return { ok: false, error: 'Claude API returned an invalid response.' }
  }

  try {
    const textBlock = Array.isArray(data.content)
      ? data.content.find((block) => block?.type === 'text')?.text
      : ''
    const scores = parseSimilarityPayload(textBlock ?? '')
    return {
      ok: true,
      ...scores,
      inputTokens: Number(data.usage?.input_tokens) || 0,
      outputTokens: Number(data.usage?.output_tokens) || 0,
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Claude similarity parse failed.'
    return { ok: false, error: message }
  }
}