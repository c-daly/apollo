/* global process */
import { test, expect, type Page } from '@playwright/test'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const run = promisify(execFile)
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const contextTimeout = Number(process.env.LOGOS_E2E_CONTEXT_TIMEOUT || '90')

interface ChatMessage {
  role: string
  content: string
}

interface ChatRequest {
  messages: ChatMessage[]
  metadata: {
    session_id: string
    conversation_id: string
    surface: string
    message_count: number
    persona_context_used: boolean
    hermes_provider_hint?: string
  }
}

interface ContextSnapshot {
  generation: string
  items: { name?: string }[]
  complete: boolean
}

async function observeContext(args: string[]) {
  const { stdout } = await run(
    process.env.E2E_PYTHON || 'python',
    ['-m', 'tests.e2e.conversation_context', ...args],
    {
      cwd: repoRoot,
      timeout: (contextTimeout + 5) * 1000,
      maxBuffer: 8 * 1024 * 1024,
    }
  )
  return JSON.parse(stdout)
}

async function waitForContext(
  session: string,
  previous?: string,
  allowEmpty = false
): Promise<ContextSnapshot> {
  const args = ['wait', session]
  if (previous) args.push('--previous-generation', previous)
  if (allowEmpty) args.push('--allow-empty')
  return observeContext(args)
}

function transcript(messages: ChatMessage[]): string {
  return messages
    .map(message => `${message.role}: ${message.content}`)
    .join('\n')
    .trim()
}

function serviceOrigin(value: string): string {
  const url = new URL(value)
  const host = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    ? 'loopback'
    : url.hostname
  return `${url.protocol}//${host}:${url.port}`
}

async function sendTurn(page: Page, apolloUrl: string, prompt: string) {
  const box = page.locator('.chat-input')
  await expect(box).toBeEnabled()
  await box.fill(prompt)
  const [response, diary] = await Promise.all([
    page.waitForResponse(
      response =>
        new URL(response.url()).pathname === '/api/chat/stream' &&
        response.request().method() === 'POST',
      { timeout: 60_000 }
    ),
    page.waitForResponse(
      response =>
        new URL(response.url()).pathname === '/persona/entries' &&
        response.request().method() === 'GET',
      { timeout: 60_000 }
    ),
    box.press('Enter'),
  ])
  expect(serviceOrigin(response.url())).toBe(serviceOrigin(apolloUrl))
  expect(response.ok()).toBe(true)
  expect(diary.ok()).toBe(true)
  const sophiaUrl = process.env.SOPHIA_URL
  if (!sophiaUrl) throw new Error('SOPHIA_URL is required')
  expect(serviceOrigin(diary.url())).toBe(serviceOrigin(sophiaUrl))
  const { entries } = await diary.json()
  expect(Array.isArray(entries)).toBe(true)
  const sent = response.request().postDataJSON() as ChatRequest
  const { metadata, messages } = sent
  expect(metadata.session_id).toBeTruthy()
  expect(metadata.conversation_id).toBe(metadata.session_id)
  expect(metadata.surface).toBe('apollo-webapp.chat-panel')
  expect(metadata.message_count).toBe(
    messages.filter(message => message.role !== 'system').length
  )
  expect(metadata.persona_context_used).toBe(entries.length > 0)
  expect(messages[messages.length - 1]).toEqual({
    role: 'user',
    content: prompt,
  })

  const events = (await response.text())
    .split('\n')
    .filter(line => line.startsWith('data:'))
    .map(line => JSON.parse(line.slice(5))) as {
    type: string
    content?: string
  }[]
  expect(events.filter(event => event.type === 'end')).toHaveLength(1)
  expect(
    events.every(event => event.type === 'chunk' || event.type === 'end')
  ).toBe(true)
  const chunks = events.filter(event => event.type === 'chunk')
  expect(chunks.length).toBeGreaterThan(1)
  const end = events[events.length - 1]
  expect(end.type).toBe('end')
  const reply = chunks.map(event => event.content).join('')
  expect(reply).toBe(end.content)
  await expect(box).toBeEnabled()
  expect(
    await page
      .locator('.message.assistant .message-content')
      .last()
      .textContent()
  ).toBe(reply)

  const personaResponse = await page.request.get(
    `${apolloUrl}/api/persona/entries`,
    { params: { limit: 100 } }
  )
  expect(personaResponse.ok()).toBe(true)
  const records = (await personaResponse.json()) as {
    summary: string
    content: string
    metadata: Record<string, unknown>
  }[]
  const matches = records.filter(
    record =>
      record.summary === prompt &&
      record.metadata.conversation_id === metadata.conversation_id
  )
  expect(matches).toHaveLength(1)
  expect(matches[0].content).toBe(reply)
  expect(matches[0].metadata).toMatchObject({
    session_id: metadata.session_id,
    conversation_id: metadata.conversation_id,
    surface: metadata.surface,
    message_count: metadata.message_count,
    persona_context_used: metadata.persona_context_used,
    hermes_provider: 'echo',
  })
  return { ...sent, reply }
}

test.describe('Connected Apollo chat', () => {
  test.skip(
    process.env.RUN_FULL_STACK !== '1' || process.env.LOGOS_E2E_CLISTE !== '1',
    'Requires the correlated conversation stack (RUN_FULL_STACK=1 LOGOS_E2E_CLISTE=1)'
  )

  test('preserves streamed turns, consumes the completed context and isolates a remounted chat', async ({
    page,
  }, testInfo) => {
    test.setTimeout((contextTimeout * 3 + 120) * 1000)
    const apolloUrl = process.env.APOLLO_API_URL?.replace(/\/$/, '')
    expect(
      apolloUrl,
      'Set APOLLO_API_URL to the disposable test API'
    ).toBeTruthy()
    expect(
      process.env.BASE_URL,
      'Set BASE_URL to the already-running test webapp'
    ).toBeTruthy()
    if (!apolloUrl) throw new Error('APOLLO_API_URL is required')
    expect(await observeContext(['verify'])).toEqual({ marker_verified: true })
    await page.route(
      url => url.pathname === '/api/chat/stream',
      async route => {
        const request = route.request()
        const actual = serviceOrigin(request.url())
        const expected = serviceOrigin(apolloUrl)
        if (request.method() === 'POST' && actual !== expected) {
          await route.abort('blockedbyclient')
          throw new Error(`Chat POST targeted ${actual}; expected ${expected}`)
        }
        await route.continue()
      }
    )
    const id = randomUUID().slice(0, 8)
    await page.goto('/')
    const seedPrompt = `Maya visited Bristol with Alice and carried a red  notebook. Café 🐦, reference ${id}.`
    const first = await sendTurn(page, apolloUrl, seedPrompt)
    expect(first.reply).toBe(`[echo] ${transcript(first.messages)}`)
    expect(
      first.messages.filter(message => message.role !== 'system')
    ).toHaveLength(2)
    const session = first.metadata.conversation_id
    const warmRequired = process.env.LOGOS_E2E_ML === '1'
    const previous = await waitForContext(session, undefined, !warmRequired)

    const followup = await sendTurn(
      page,
      apolloUrl,
      `What was mentioned about Maya? Reference ${id}.`
    )
    expect(followup.metadata.conversation_id).toBe(session)
    const firstHistory = first.messages.filter(
      message => message.role !== 'system'
    )
    const followupHistory = followup.messages.filter(
      message => message.role !== 'system'
    )
    expect(followupHistory.slice(0, -1)).toEqual([
      ...firstHistory,
      { role: 'assistant', content: first.reply },
    ])
    const prefix = `[echo] ${transcript(followup.messages.slice(0, -1))}\n`
    const suffix = `\n${transcript(followup.messages.slice(-1))}`
    let injected: string | null = null
    if (previous.items.length) {
      expect(followup.reply.startsWith(prefix)).toBe(true)
      expect(followup.reply.endsWith(suffix)).toBe(true)
      injected = followup.reply.slice(prefix.length, -suffix.length)
      expect(injected).toMatch(
        /^system: (Relevant knowledge from memory:|Recalled prior experiences)/
      )
      expect(
        previous.items.some(item => item.name && injected?.includes(item.name))
      ).toBe(true)
    } else {
      expect(followup.reply).toBe(`[echo] ${transcript(followup.messages)}`)
      testInfo.annotations.push({
        type: 'warm-context',
        description:
          'The completed prior generation was empty; warm-only assertions were not applicable.',
      })
    }
    const newer = await waitForContext(session, previous.generation, true)
    expect(newer.generation > previous.generation).toBe(true)

    await page.reload()
    const independent = await sendTurn(
      page,
      apolloUrl,
      `An independent conversation about London. Reference ${id}.`
    )
    expect(independent.metadata.conversation_id).not.toBe(session)
    expect(
      independent.messages.filter(message => message.role !== 'system')
    ).toEqual([
      firstHistory[0],
      {
        role: 'user',
        content: `An independent conversation about London. Reference ${id}.`,
      },
    ])
    // Persona context is shared by design. Comparing the exact submitted transcript
    // excludes any additional cached conversation context from the earlier chat.
    expect(independent.reply).toBe(`[echo] ${transcript(independent.messages)}`)
    const independentContext = await waitForContext(
      independent.metadata.conversation_id,
      undefined,
      true
    )
    await testInfo.attach('conversation-generations', {
      body: JSON.stringify(
        {
          session,
          previousGeneration: previous.generation,
          priorContextItems: previous.items.length,
          nextGeneration: newer.generation,
          injected,
          independentSession: independent.metadata.conversation_id,
          independentGeneration: independentContext.generation,
        },
        null,
        2
      ),
      contentType: 'application/json',
    })
  })
})
