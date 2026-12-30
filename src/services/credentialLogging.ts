import type { AppendLogInput } from '../types/log'
import { redactSecrets } from '../utils/redactSecrets'

type AppendLog = (input: AppendLogInput) => void

export function logCredentialEvent(
  appendLog: AppendLog,
  message: string,
  detail?: string,
  category: AppendLogInput['category'] = 'CREDENTIALS',
  credentialGroupId?: string,
) {
  appendLog({
    category,
    message: redactSecrets(message),
    detail: detail ? redactSecrets(detail) : undefined,
    credentialGroupId,
  })
}

export function credentialLogCategoryForGroup(
  groupId: string,
  groupCategory: string,
): AppendLogInput['category'] {
  if (groupCategory === 'portal') return 'LOGIN'
  if (groupCategory === 'ai') return 'AI'
  if (groupId === 'amazon_sp_api') return 'SCRAPING'
  return 'CREDENTIALS'
}

export function logCredentialTestLine(
  appendLog: AppendLog,
  groupId: string,
  line: string,
  category: AppendLogInput['category'] = 'CREDENTIALS',
) {
  const trimmed = line.trim()
  if (!trimmed) return
  appendLog({
    category,
    message: redactSecrets(trimmed),
    credentialGroupId: groupId,
  })
}
