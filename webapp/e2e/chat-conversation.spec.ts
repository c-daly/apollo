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
    sophia_voice: boolean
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

function providerContext(turn: { messages: ChatMessage[]; reply: string }) {
  // The echo provider sees Hermes' system message immediately before the
  // current question. Verify the rest of the submitted transcript exactly.
  const prefix = `[echo] ${transcript(turn.messages.slice(0, -1))}\n`
  const suffix = `\n${transcript(turn.messages.slice(-1))}`
  expect(turn.reply.startsWith(prefix)).toBe(true)
  expect(turn.reply.endsWith(suffix)).toBe(true)
  return turn.reply.slice(prefix.length, -suffix.length)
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
  const [response] = await Promise.all([
    page.waitForResponse(
      response =>
        new URL(response.url()).pathname === '/api/chat/stream' &&
        response.request().method() === 'POST',
      { timeout: 60_000 }
    ),
    box.press('Enter'),
  ])
  expect(serviceOrigin(response.url())).toBe(serviceOrigin(apolloUrl))
  expect(response.ok()).toBe(true)
  const sent = response.request().postDataJSON() as ChatRequest
  const { metadata, messages } = sent
  expect(metadata.session_id).toBeTruthy()
  expect(metadata.conversation_id).toBe(metadata.session_id)
  expect(metadata.surface).toBe('apollo-webapp.chat-panel')
  expect(metadata.message_count).toBe(
    messages.filter(message => message.role !== 'system').length
  )
  expect(metadata.sophia_voice).toBe(true)
  expect(metadata.persona_context_used).toBe(false)
  expect(messages[0].content).toContain('You are Sophia.')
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
    request_id?: string
    conversation_id?: string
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

  expect(end.request_id).toBe(response.headers()['x-request-id'])
  expect(end.request_id).toBeTruthy()
  expect(end.conversation_id).toBe(metadata.conversation_id)
  // Even one foreground turn can span pages. Force that boundary and keep
  // both the verified prefix and cursor while the next read is pending.
  let afterSequence = 0
  const retained: string[][] = []
  await expect
    .poll(
      async () => {
        const history = await page.request.get(
          `${apolloUrl}/api/chat/messages`,
          {
            params: {
              conversation_id: metadata.conversation_id,
              after_sequence: afterSequence,
              limit: 1,
            },
          }
        )
        if (history.status() === 503) {
          expect(history.headers()['retry-after']).toBe('1')
          return []
        }
        expect(history.ok()).toBe(true)
        const result = await history.json()
        expect(result.next_sequence).toBeGreaterThanOrEqual(afterSequence)
        if (result.has_more) {
          expect(result.next_sequence).toBeGreaterThan(afterSequence)
        }
        afterSequence = result.next_sequence
        for (const event of result.messages) {
          if (
            event.request_id === end.request_id &&
            event.kind === 'foreground'
          ) {
            retained.push([event.role, event.text])
          }
        }
        return retained
      },
      { timeout: contextTimeout * 1000 }
    )
    .toEqual([
      ['user', prompt],
      ['assistant', reply],
    ])
  return { ...sent, reply }
}

test.describe('Connected Apollo chat', () => {
  test.skip(
    process.env.RUN_FULL_STACK !== '1' || process.env.LOGOS_E2E_CLISTE !== '1',
    'Requires the correlated conversation stack (RUN_FULL_STACK=1 LOGOS_E2E_CLISTE=1)'
  )

  test('preserves streamed turns, consumes completed context, restores history and isolates a new chat', async ({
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
    const voice = providerContext(first)
    expect(voice).toMatch(/^system: Speak as Sophia\.[^\r\n]*$/)
    expect(first.messages.filter(message => message.role !== 'system')).toEqual(
      [{ role: 'user', content: seedPrompt }]
    )
    const session = first.metadata.conversation_id
    const warmRequired = process.env.LOGOS_E2E_ML === '1'
    const previous = await waitForContext(session, undefined, !warmRequired)

    // Follow up from a fresh page. Only the conversation scope survives
    // locally, so both messages must come back from Sophia before sending.
    await page.reload()
    await expect(page.locator('.chat-messages .message-content')).toHaveText(
      [seedPrompt, first.reply],
      { timeout: contextTimeout * 1000 }
    )
    const followupPrompt = `What was mentioned about Maya? Reference ${id}.`
    const followup = await sendTurn(page, apolloUrl, followupPrompt)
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
    const injected = providerContext(followup)
    if (previous.items.length) {
      expect(injected).toMatch(
        /^system: (Relevant knowledge from memory:|Recalled prior experiences)/
      )
      expect(injected.endsWith(voice.slice('system: '.length))).toBe(true)
      expect(
        previous.items.some(item => item.name && injected.includes(item.name))
      ).toBe(true)
    } else {
      expect(injected).toBe(voice)
      testInfo.annotations.push({
        type: 'warm-context',
        description:
          'The completed prior generation was empty; warm-only assertions were not applicable.',
      })
    }
    const newer = await waitForContext(session, previous.generation, true)
    expect(newer.generation > previous.generation).toBe(true)

    await page.reload()
    const turns = page.locator('.message.user .message-content')
    await expect(turns).toHaveText([seedPrompt, followupPrompt], {
      timeout: contextTimeout * 1000,
    })
    await expect(
      page.locator('.message.assistant .message-content')
    ).toHaveText([first.reply, followup.reply], {
      timeout: contextTimeout * 1000,
    })
    const conversation = page.getByRole('link', {
      name: 'Investigate conversation',
    })
    await expect(conversation).toHaveAttribute(
      'href',
      `/investigate?conversation_id=${session}`
    )
    await page.getByRole('button', { name: 'New conversation' }).click()
    await expect(turns).toHaveCount(0)
    const independent = await sendTurn(
      page,
      apolloUrl,
      `An independent conversation about London. Reference ${id}.`
    )
    expect(independent.metadata.conversation_id).not.toBe(session)
    expect(
      independent.messages.filter(message => message.role !== 'system')
    ).toEqual([
      {
        role: 'user',
        content: `An independent conversation about London. Reference ${id}.`,
      },
    ])
    // Compare the complete transcript to exclude cached context from the earlier chat.
    expect(providerContext(independent)).toBe(voice)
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
