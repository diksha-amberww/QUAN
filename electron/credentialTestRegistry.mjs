import net from 'node:net'
import { fetchLwaAccessToken } from './amazon/lwaToken.mjs'
import { testBitrix24Connection } from './bitrix24/bitrix24Api.mjs'

const REDACT =
  /(?:sk-[a-zA-Z0-9_-]{8,}|xox[baprs]-\S+|Bearer\s+\S+|password[=:]\s*\S+|api[_-]?key[=:]\s*\S+)/gi

function redact(text) {
  return String(text).replace(REDACT, '[redacted]')
}

function logLine(lines, message, onLogLine) {
  const text = redact(message)
  lines.push(text)
  if (onLogLine) onLogLine(text)
}

function createTestLog(onLogLine) {
  const log = []
  const emit = (message) => logLine(log, message, onLogLine)
  emit.log = log
  return emit
}

function throwIfAborted(signal) {
  if (signal?.aborted) {
    const err = new Error('Test cancelled.')
    err.name = 'AbortError'
    throw err
  }
}

function isAbortError(err) {
  return (
    err?.name === 'AbortError' ||
    (err instanceof Error && err.message === 'Test cancelled.')
  )
}

function buildCancelledResult(log) {
  logLine(log, 'Cancelled by user.')
  return { ok: false, message: 'Test cancelled.', log, cancelled: true }
}

function readResponse(socket, signal) {
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      socket.destroy()
      const err = new Error('Test cancelled.')
      err.name = 'AbortError'
      reject(err)
    }
    if (signal?.aborted) {
      onAbort()
      return
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    socket.once('data', (buf) => {
      signal?.removeEventListener('abort', onAbort)
      resolve(buf.toString('utf8'))
    })
    socket.once('error', (err) => {
      signal?.removeEventListener('abort', onAbort)
      reject(err)
    })
    socket.setTimeout(12_000, () => {
      signal?.removeEventListener('abort', onAbort)
      reject(new Error('SMTP response timed out.'))
    })
  })
}

function writeLine(socket, line) {
  socket.write(`${line}\r\n`)
}

async function smtpAuthTest(values, config, emit, signal) {
  const log = emit.log
  throwIfAborted(signal)
  const host = values[config.hostKey]?.trim()
  const port = Number.parseInt(values[config.portKey]?.trim() ?? '', 10)
  const user = values[config.userKey]?.trim()
  const pass = values[config.passKey]?.trim()

  if (!host || !port || !user || !pass) {
    emit( 'Missing SMTP host, port, username, or password.')
    return { ok: false, message: 'Save required SMTP credentials before testing.', log }
  }

  emit( `Connecting to ${host}:${port}`)

  return await new Promise((resolve) => {
    const socket = net.createConnection({ host, port })
    let settled = false

    const finish = (result) => {
      if (settled) return
      settled = true
      signal?.removeEventListener('abort', onAbort)
      socket.destroy()
      resolve(result)
    }

    const onAbort = () => {
      emit( 'Cancelled by user.')
      finish(buildCancelledResult(log))
    }

    signal?.addEventListener('abort', onAbort, { once: true })

    socket.setTimeout(15_000, () => {
      emit( 'Connection timed out.')
      finish({ ok: false, message: 'SMTP connection timed out.', log })
    })

    socket.on('error', (err) => {
      if (signal?.aborted) {
        finish(buildCancelledResult(log))
        return
      }
      emit( err.message)
      finish({ ok: false, message: 'Could not connect to SMTP server.', log })
    })

    socket.on('connect', async () => {
      try {
        throwIfAborted(signal)
        const greeting = await readResponse(socket, signal)
        emit( `Server: ${greeting.trim()}`)
        if (!greeting.startsWith('220')) {
          return finish({ ok: false, message: 'Unexpected SMTP greeting.', log })
        }

        writeLine(socket, 'EHLO quan')
        await readResponse(socket, signal)
        emit( 'EHLO accepted')

        writeLine(socket, 'AUTH LOGIN')
        const authPrompt = await readResponse(socket, signal)
        if (!authPrompt.startsWith('334')) {
          emit( `AUTH LOGIN: ${authPrompt.trim()}`)
          return finish({ ok: false, message: 'SMTP server did not accept AUTH LOGIN.', log })
        }

        writeLine(socket, Buffer.from(user, 'utf8').toString('base64'))
        await readResponse(socket, signal)
        writeLine(socket, Buffer.from(pass, 'utf8').toString('base64'))
        const authResult = await readResponse(socket, signal)
        emit( `AUTH result code: ${authResult.slice(0, 3)}`)

        if (authResult.startsWith('235')) {
          writeLine(socket, 'QUIT')
          return finish({ ok: true, message: 'SMTP authentication succeeded.', log })
        }

        return finish({ ok: false, message: 'SMTP authentication failed.', log })
      } catch (err) {
        if (isAbortError(err)) {
          return finish(buildCancelledResult(log))
        }
        const msg = err instanceof Error ? err.message : 'SMTP test failed.'
        emit( msg)
        return finish({ ok: false, message: 'SMTP test failed.', log })
      }
    })
  })
}

async function testAnthropic(values, emit, signal) {
  const log = emit.log
  throwIfAborted(signal)
  const apiKey = values.ANTHROPIC_API_KEY?.trim()
  if (!apiKey) {
    return { ok: false, message: 'Save an API key before testing.', log: ['Missing API key.'] }
  }

  emit( 'POST api.anthropic.com/v1/messages (minimal request)')
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    signal,
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: 'claude-haiku-5-5',
      max_tokens: 1,
      messages: [{ role: 'user', content: 'ping' }],
    }),
  })

  throwIfAborted(signal)
  emit( `HTTP ${res.status} ${res.statusText}`)
  if (res.status === 401 || res.status === 403) {
    return { ok: false, message: 'Authentication failed. Check the API key.', log }
  }
  if (res.ok) {
    return { ok: true, message: 'Anthropic API accepted the credentials.', log }
  }
  if (res.status >= 400 && res.status < 500) {
    return { ok: true, message: 'API key reached Anthropic (see log for HTTP details).', log }
  }
  return { ok: false, message: 'Could not verify Anthropic credentials.', log }
}

async function testOpenAi(values, emit, signal) {
  const log = emit.log
  throwIfAborted(signal)
  const apiKey = values.OPENAI_API_KEY?.trim()
  if (!apiKey) {
    return { ok: false, message: 'Save an API key before testing.', log: ['Missing API key.'] }
  }

  emit( 'GET api.openai.com/v1/models')
  const res = await fetch('https://api.openai.com/v1/models', {
    signal,
    headers: { Authorization: `Bearer ${apiKey}` },
  })
  throwIfAborted(signal)
  emit( `HTTP ${res.status} ${res.statusText}`)
  if (res.status === 401) {
    return { ok: false, message: 'Authentication failed. Check the API key.', log }
  }
  if (res.ok) {
    return { ok: true, message: 'OpenAI API accepted the credentials.', log }
  }
  return { ok: false, message: 'Could not verify OpenAI credentials.', log }
}

async function testHttpBearer(values, config, emit, signal) {
  const log = emit.log
  throwIfAborted(signal)
  const baseUrl = values[config.baseUrlKey]?.trim().replace(/\/+$/, '')
  const token = values[config.tokenKey]?.trim()
  if (!baseUrl || !token) {
    emit( 'Missing base URL or token.')
    return { ok: false, message: 'Save base URL and API token before testing.', log }
  }

  const healthPath = config.healthPath ?? '/health'
  const url = `${baseUrl}${healthPath.startsWith('/') ? healthPath : `/${healthPath}`}`
  emit( `GET ${url}`)
  const res = await fetch(url, {
    signal,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  })
  throwIfAborted(signal)
  emit( `HTTP ${res.status} ${res.statusText}`)

  if (res.status === 401 || res.status === 403) {
    return { ok: false, message: 'API authentication failed.', log }
  }
  if (res.ok) {
    return { ok: true, message: 'API health check succeeded.', log }
  }

  if (res.status === 404) {
    emit( 'Health route not found; trying base URL.')
    const rootRes = await fetch(baseUrl, {
      signal,
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    })
    throwIfAborted(signal)
    emit( `HTTP ${rootRes.status} ${rootRes.statusText}`)
    if (rootRes.status === 401 || rootRes.status === 403) {
      return { ok: false, message: 'API authentication failed.', log }
    }
    if (rootRes.ok || rootRes.status < 500) {
      return { ok: true, message: 'API responded (see log).', log }
    }
  }

  return { ok: false, message: 'API did not respond successfully.', log }
}

async function testAmazonSpApi(values, emit, signal) {
  const log = emit.log
  throwIfAborted(signal)
  emit( 'POST api.amazon.com/auth/o2/token (refresh_token grant)')
  const lwa = await fetchLwaAccessToken(
    {
      clientId: values.SP_API_CLIENT_ID,
      clientSecret: values.SP_API_CLIENT_SECRET,
      refreshToken: values.SP_API_REFRESH_TOKEN,
    },
    signal,
  )

  throwIfAborted(signal)
  if (!lwa.ok) {
    emit( lwa.error)
    return { ok: false, message: 'Amazon LWA authentication failed. Check SP-API credentials.', log }
  }

  emit( 'Access token issued successfully.')
  return { ok: true, message: 'Amazon SP-API credentials validated (LWA token refresh).', log }
}

async function testPortalReachability(values, config, emit, signal) {
  const log = emit.log
  throwIfAborted(signal)
  const portalUrl = values.QC_PORTAL_URL?.trim().replace(/\/+$/, '')
  const username = values.QC_PORTAL_USERNAME?.trim()
  const password = values.QC_PORTAL_PASSWORD?.trim()

  if (!portalUrl || !username || !password) {
    emit( 'Missing portal URL, username, or password.')
    return { ok: false, message: 'Save portal credentials before testing.', log }
  }

  emit( `GET ${portalUrl}`)
  const rootRes = await fetch(portalUrl, { method: 'GET', redirect: 'follow', signal })
  throwIfAborted(signal)
  emit( `Portal root HTTP ${rootRes.status}`)

  const loginPath = config.loginPath ?? '/login'
  const loginUrl = `${portalUrl}${loginPath.startsWith('/') ? loginPath : `/${loginPath}`}`
  emit( `GET ${loginUrl}`)
  const loginRes = await fetch(loginUrl, { method: 'GET', redirect: 'follow', signal })
  throwIfAborted(signal)
  emit( `Login page HTTP ${loginRes.status}`)

  if (rootRes.status >= 500 || loginRes.status >= 500) {
    return { ok: false, message: 'Portal returned a server error.', log }
  }

  if (rootRes.status === 401 || rootRes.status === 403) {
    return { ok: false, message: 'Portal rejected the request (check URL).', log }
  }

  return {
    ok: true,
    message:
      'Portal is reachable. Extend the portal test handler for vendor-specific login flows.',
    log,
  }
}

async function testBitrix24Webhook(values, _config, emit, signal) {
  const log = emit.log
  throwIfAborted(signal)
  const webhookUrl = values.BITRIX24_WEBHOOK_URL?.trim()
  const apiToken = values.BITRIX24_API_TOKEN?.trim()
  if (!webhookUrl && !apiToken) {
    emit( 'Missing webhook URL and API token.')
    return { ok: false, message: 'Save webhook URL or API token before testing.', log }
  }
  emit( 'GET user.current via Bitrix24 REST')
  const result = await testBitrix24Connection({ webhookUrl, apiToken }, { signal })
  throwIfAborted(signal)
  if (!result.ok) {
    emit( result.error ?? 'Connection failed')
    return { ok: false, message: result.error ?? 'Bitrix24 connection failed.', log }
  }
  emit( result.message ?? 'OK')
  return { ok: true, message: result.message ?? 'Bitrix24 connection verified.', log }
}

const HANDLERS = {
  bitrix24_webhook: (values, config, emit, signal) => testBitrix24Webhook(values, config, emit, signal),
  anthropic_api: (values, config, emit, signal) => testAnthropic(values, emit, signal),
  openai_api: (values, config, emit, signal) => testOpenAi(values, emit, signal),
  http_bearer: (values, config, emit, signal) => testHttpBearer(values, config, emit, signal),
  amazon_sp_api: (values, config, emit, signal) => testAmazonSpApi(values, emit, signal),
  portal_reachability: (values, config, emit, signal) =>
    testPortalReachability(values, config, emit, signal),
  smtp_auth: (values, config, emit, signal) => smtpAuthTest(values, config, emit, signal),
}

/**
 * @param {string} handlerId
 * @param {Record<string, string>} values
 * @param {Record<string, string>} testConfig
 * @param {AbortSignal} [signal]
 */
/**
 * @param {((line: string) => void) | undefined} onLogLine
 */
export async function runCredentialTestHandler(handlerId, values, testConfig, signal, onLogLine) {
  const emit = createTestLog(onLogLine)
  const log = emit.log
  if (signal?.aborted) {
    return buildCancelledResult(log)
  }

  const handler = HANDLERS[handlerId]
  if (!handler) {
    emit(`No test handler registered for "${handlerId}".`)
    return {
      ok: false,
      message: 'No connection test is configured for this group.',
      log,
    }
  }

  try {
    const result = await handler(values, testConfig ?? {}, emit, signal)
    return { ...result, log: result.log ?? log }
  } catch (err) {
    if (isAbortError(err)) {
      return buildCancelledResult(log)
    }
    const msg = err instanceof Error ? err.message : 'Connection test failed.'
    emit(msg)
    return { ok: false, message: redact(msg), log }
  }
}