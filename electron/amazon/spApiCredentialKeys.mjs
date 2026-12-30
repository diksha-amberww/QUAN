export const SP_API_LWA_KEYS = [
  'SP_API_CLIENT_ID',
  'SP_API_CLIENT_SECRET',
  'SP_API_REFRESH_TOKEN',
]

/** Optional IAM signing (not used for OAuth-only SP-API setups). */
export const SP_API_SIGNING_KEYS = [
  'SP_API_AWS_ACCESS_KEY_ID',
  'SP_API_AWS_SECRET_ACCESS_KEY',
  'SP_API_AWS_ROLE_ARN',
]

/** Credentials required for catalog fetch in this project (OAuth2 / LWA only). */
export const SP_API_OAUTH_KEYS = [...SP_API_LWA_KEYS, 'SP_API_MARKETPLACE_ID']

export const SP_API_ALL_KEYS = [...SP_API_OAUTH_KEYS, ...SP_API_SIGNING_KEYS]

/**
 * @param {Record<string, string | undefined>} values
 */
export function hasAwsSigningCredentials(values) {
  return SP_API_SIGNING_KEYS.every((key) => Boolean(values[key]?.trim()))
}

export const DEFAULT_MARKETPLACE_ID = 'ATVPDKIKX0DER'

export const SP_API_HOST = 'sellingpartnerapi-na.amazon.com'
export const SP_API_REGION = 'us-east-1'
