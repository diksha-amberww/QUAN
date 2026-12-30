/** True when vendor listing is missing (HTTP 404 / not on catalog). Not retryable. */
export function isVendorProductNotFound(message: string): boolean {
  const lower = message.toLowerCase()
  return (
    lower.includes('404') ||
    lower.includes('not found') ||
    lower.includes('product not found')
  )
}

/** Stable row key for batch live output (duplicate SKUs get distinct ids). */
export function batchUploadRowId(rowIndex: number): string {
  return `upload-row-${rowIndex}`
}