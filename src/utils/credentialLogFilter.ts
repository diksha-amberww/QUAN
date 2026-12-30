import type { QcLogEntry } from '../types/log'

/** Logs shown on a credential section (vendor login + credential testing for that group only). */
export function logsForCredentialGroup(
  logs: readonly QcLogEntry[],
  groupId: string,
): QcLogEntry[] {
  return logs.filter((entry) => entry.credentialGroupId === groupId)
}