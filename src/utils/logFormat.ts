import type { QcLogEntry } from '../types/log'

export function formatLogTimestamp(at: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      year: '2-digit',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      fractionalSecondDigits: 3,
      hour12: false,
    }).format(new Date(at))
  } catch {
    const d = new Date(at)
    return `${d.toLocaleDateString()} ${d.toLocaleTimeString()}.${String(d.getMilliseconds()).padStart(3, '0')}`
  }
}

export function formatLogEntryForCopy(entry: QcLogEntry): string {
  const ts = formatLogTimestamp(entry.at)
  const meta = [entry.batchLabel, entry.detail].filter(Boolean).join(' · ')
  if (meta) {
    return `${ts}\t${entry.category}\t${entry.message}\t${meta}`
  }
  return `${ts}\t${entry.category}\t${entry.message}`
}

export function formatLogEntriesForCopy(entries: readonly QcLogEntry[]): string {
  return entries.map(formatLogEntryForCopy).join('\n')
}