import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, onTestFinished, vi } from 'vitest'
import ChatPanel from '../components/ChatPanel'
import { sophiaClient } from '../lib/sophia-client'
import {
  rememberConversation,
  mergeConversationPage,
  parseConversationPage,
  restoreConversation,
  type ChatMessage,
} from '../lib/chat-conversation'

vi.mock('../lib/sophia-client', () => ({
  sophiaClient: {
    getPersonaEntries: vi.fn(async () => ({
      success: true,
      data: {
        entries: [
          {
            entry_id: 'entry-1',
            entry_type: 'observation',
            timestamp: '2026-01-01T00:00:00Z',
            content: 'Prior fact',
            sentiment: 'neutral',
          },
        ],
      },
    })),
  },
}))

beforeEach(() => {
  sessionStorage.clear()
  vi.mocked(fetch).mockReset()
  vi.mocked(sophiaClient.getPersonaEntries).mockClear()
  // jsdom has no layout or scrolling.
  if (typeof HTMLElement.prototype.scrollIntoView !== 'function') {
    HTMLElement.prototype.scrollIntoView = vi.fn()
    onTestFinished(() => {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
    })
  }
  vi.stubEnv('VITE_HERMES_LLM_PROVIDER', 'echo')
  vi.stubEnv('VITE_HERMES_SYSTEM_PROMPT', '')
  vi.stubEnv('VITE_HERMES_LLM_MODEL', 'test-model')
  vi.stubEnv('VITE_HERMES_LLM_TEMPERATURE', '0.4')
  vi.stubEnv('VITE_HERMES_LLM_MAX_TOKENS', '200')
  onTestFinished(() => {
    vi.unstubAllEnvs()
  })
})

function streamReply(
  content: string,
  conversationId: string,
  requestId: string
) {
  const events = [
    { type: 'chunk', content: content.slice(0, 5) },
    { type: 'chunk', content: content.slice(5) },
    {
      type: 'end',
      content,
      request_id: requestId,
      conversation_id: conversationId,
    },
  ]
  return new Response(
    events.map(event => `data: ${JSON.stringify(event)}\n\n`).join(''),
    {
      headers: {
        'X-Conversation-ID': conversationId,
        'X-Request-ID': requestId,
      },
    }
  )
}

it('keeps one conversation across foreground requests even without a Sophia feed', async () => {
  const requests: {
    messages: { role: string; content: string }[]
    metadata: Record<string, unknown>
    provider: string
    model: string
    temperature: number
    max_tokens: number
  }[] = []
  const reply = (text: string) => ` \treply ${text}\nCafé  🐦 `
  vi.mocked(fetch).mockImplementation(async (url, init) => {
    if (!String(url).endsWith('/api/chat/stream')) {
      return new Response(null, { status: 503 })
    }
    const request = JSON.parse(String(init?.body))
    requests.push(request)
    const content = reply(request.messages.at(-1).content)
    return streamReply(
      content,
      request.metadata.conversation_id,
      `request-${requests.length}`
    )
  })
  const send = async (text: string) => {
    const content = reply(text)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: text } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    const renderedReply = await screen.findByText(`reply ${text} Café 🐦`)
    expect(renderedReply.textContent).toBe(content)
    await waitFor(() => expect(screen.getByRole('textbox')).toBeEnabled())
    const request = requests[requests.length - 1]
    const { metadata } = request
    expect(metadata.session_id).toBeTruthy()
    expect(metadata.conversation_id).toBe(metadata.session_id)
    expect(metadata.surface).toBe('apollo-webapp.chat-panel')
    expect(metadata.version).toBeTruthy()
    expect(metadata.hermes_provider_hint).toBe('echo')
    expect(metadata.hermes_model_hint).toBe('test-model')
    expect(request.provider).toBe('echo')
    expect(request.model).toBe('test-model')
    expect(request.temperature).toBe(0.4)
    expect(request.max_tokens).toBe(200)
    expect(metadata.sophia_voice).toBe(true)
    expect(metadata.persona_context_used).toBe(false)
    expect(metadata.persona_entry_ids).toBeUndefined()
    expect(metadata.persona_context_block).toBeUndefined()
    expect(request.messages[0].content).toContain(
      'You are Sophia. Speak in the first person.'
    )
    expect(request.messages[0].content).toContain('current state')
    expect(request.messages[0].content).toContain('uncertainty')
    expect(request.messages[0].content).not.toContain('Prior fact')
    expect(request.messages[request.messages.length - 1]).toEqual({
      role: 'user',
      content: text,
    })
  }

  render(<ChatPanel />)
  expect(screen.getByText('Hello, I’m Sophia.')).toBeInTheDocument()
  await send('first')
  expect(screen.getByText('🤖 Sophia')).toBeInTheDocument()
  expect(screen.queryByText('Hello, I’m Sophia.')).not.toBeInTheDocument()
  expect(requests[0].messages.slice(1)).toEqual([
    { role: 'user', content: 'first' },
  ])
  await send('follow-up')
  fireEvent.click(screen.getByRole('button', { name: 'New conversation' }))
  await send('another')
  expect(requests[1].metadata.conversation_id).toBe(
    requests[0].metadata.conversation_id
  )
  expect(requests[2].metadata.conversation_id).not.toBe(
    requests[0].metadata.conversation_id
  )
  expect(sophiaClient.getPersonaEntries).not.toHaveBeenCalled()
  expect(requests.map(request => request.metadata.message_count)).toEqual([
    1, 3, 1,
  ])
  expect(requests[1].messages).toContainEqual({
    role: 'assistant',
    content: reply('first'),
  })
  expect(requests[2].messages).not.toContainEqual({
    role: 'assistant',
    content: reply('first'),
  })
})

it('keeps custom prompt and diary context separate from the default voice', async () => {
  vi.stubEnv('VITE_HERMES_SYSTEM_PROMPT', 'Only translate.')
  const requests: {
    messages: { role: string; content: string }[]
    metadata: Record<string, unknown>
  }[] = []
  vi.mocked(fetch).mockImplementation(async (url, init) => {
    if (!String(url).endsWith('/api/chat/stream')) {
      return new Response(null, { status: 503 })
    }
    const request = JSON.parse(String(init?.body))
    requests.push(request)
    return streamReply('Salut', request.metadata.conversation_id, 'custom')
  })
  render(<ChatPanel />)
  expect(screen.getByText('Start a conversation.')).toBeInTheDocument()
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Hi' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await screen.findByText('Salut')
  expect(screen.getByText('🤖 Assistant')).toBeInTheDocument()
  expect(sophiaClient.getPersonaEntries).toHaveBeenCalledWith({ limit: 5 })
  const { messages, metadata } = requests[0]
  expect(messages[0].content).toMatch(/^Only translate\./)
  expect(messages[0].content).toContain(
    'diary notes may include demonstrations'
  )
  expect(messages[0].content).toMatch(/Prior fact"$/)
  expect(messages[0].content).not.toContain('You are Sophia')
  expect(metadata.sophia_voice).toBeUndefined()
  expect(metadata.persona_context_used).toBe(true)
  expect(metadata.persona_context_block).toBeUndefined()
  expect(metadata.persona_entry_ids).toEqual(['entry-1'])
  expect(metadata.persona_context_count).toBe(1)
})

it('delivers a durable afterthought during streaming, deduplicates and replays the conversation', async () => {
  const requests: {
    messages: { role: string; content: string }[]
    metadata: Record<string, string>
  }[] = []
  const foreground = 'foreground answer'
  const followup = 'retained afterthought'
  let conversationId = ''
  let rows: Record<string, unknown>[] = []
  let pageSize = 50
  let unavailable = false
  let writer: ReadableStreamDefaultController<Uint8Array> | undefined
  const cursors: number[] = []
  const write = (event: Record<string, unknown>) =>
    writer!.enqueue(
      new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`)
    )
  const row = (
    sequence: number,
    role: 'user' | 'assistant',
    text: string,
    requestId: string
  ) => ({
    sequence,
    role,
    text,
    conversation_id: conversationId,
    life_id: 'life',
    event_id: `event-${sequence}`,
    request_id: requestId,
    kind: 'foreground',
    occurred_at: '2026-12-23T10:00:00Z',
  })
  vi.mocked(fetch).mockImplementation(async (url, init) => {
    const path = new URL(String(url))
    if (path.pathname.endsWith('/api/chat/stream')) {
      const request = JSON.parse(String(init?.body))
      requests.push(request)
      const requestId = `request-${requests.length}`
      if (requests.length === 1) {
        return new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              writer = controller
            },
          }),
          {
            headers: {
              'X-Conversation-ID': conversationId,
              'X-Request-ID': requestId,
            },
          }
        )
      }
      return streamReply('another answer', conversationId, requestId)
    }
    const requested = path.searchParams.get('conversation_id')!
    conversationId ||= requested
    const after = Number(path.searchParams.get('after_sequence'))
    cursors.push(after)
    if (unavailable) return new Response(null, { status: 503 })
    const all = requested === conversationId ? rows : []
    const pending = all.filter(message => Number(message.sequence) > after)
    const messages = pending.slice(0, pageSize)
    const through = all.length ? Number(all[all.length - 1].sequence) : 0
    const hasMore = pending.length > messages.length
    return Response.json({
      version: 1,
      conversation_id: requested,
      life_id: 'life',
      through_sequence: through,
      next_sequence: hasMore
        ? Number(messages[messages.length - 1].sequence)
        : through,
      has_more: hasMore,
      messages,
    })
  })

  const panel = render(<ChatPanel />)
  await waitFor(() => expect(conversationId).not.toBe(''))
  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: 'first question' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(writer).toBeDefined())
  write({ type: 'chunk', content: 'foreground' })
  await screen.findByText('foreground')
  rows = [
    row(1, 'user', 'first question', 'request-1'),
    row(2, 'assistant', foreground, 'request-1'),
    {
      ...row(3, 'assistant', followup, 'request-1'),
      kind: 'followup',
      event_id: 'followup-output:action',
      action_id: 'action',
      decision_id: 'decision',
      decision_digest: 'a'.repeat(64),
    },
  ]
  await screen.findByText(followup, undefined, { timeout: 4000 })
  expect(screen.getByText('foreground')).toBeInTheDocument()
  expect(screen.queryByText(foreground)).not.toBeInTheDocument()
  expect(screen.getAllByText('first question')).toHaveLength(1)
  expect(cursors[cursors.length - 1]).toBe(0)
  write({ type: 'end', content: foreground })
  writer!.close()
  await screen.findByText(foreground)
  await waitFor(() => expect(screen.getByRole('textbox')).toBeEnabled())
  await waitFor(() => expect(cursors).toContain(3), { timeout: 4000 })
  expect(screen.getAllByText(foreground)).toHaveLength(1)
  expect(screen.getAllByText(followup)).toHaveLength(1)

  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: 'second question' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await screen.findByText('another answer')
  expect(requests[1].messages[requests[1].messages.length - 1]).toEqual({
    role: 'user',
    content: 'second question',
  })
  expect(requests[1].messages).toContainEqual({
    role: 'assistant',
    content: followup,
  })
  rows.push(
    row(4, 'user', 'second question', 'request-2'),
    row(5, 'assistant', 'another answer', 'request-2')
  )
  await waitFor(() => expect(screen.getByRole('textbox')).toBeEnabled())
  unavailable = true
  await screen.findByText('Conversation history unavailable', undefined, {
    timeout: 4000,
  })
  expect(screen.getByText(followup)).toBeInTheDocument()
  panel.unmount()

  pageSize = 1
  unavailable = false
  render(<ChatPanel />)
  await screen.findByText(followup, undefined, { timeout: 4000 })
  await screen.findByText('another answer', undefined, { timeout: 4000 })
  expect(screen.getAllByText(foreground)).toHaveLength(1)
  expect(screen.getAllByText(followup)).toHaveLength(1)
  expect(
    screen
      .getByRole('link', { name: /Investigate conversation/ })
      .getAttribute('href')
  ).toContain(conversationId)
  expect(cursors).toContain(1)
  expect(cursors).toContain(2)
})

it('ignores an old conversation poll that finishes after starting a new conversation', async () => {
  let firstConversation = ''
  let resolveOld: ((response: Response) => void) | undefined
  const seenConversations: string[] = []
  vi.mocked(fetch).mockImplementation(async url => {
    const conversationId = new URL(String(url)).searchParams.get(
      'conversation_id'
    )!
    seenConversations.push(conversationId)
    if (!firstConversation) firstConversation = conversationId
    if (conversationId === firstConversation) {
      return new Promise<Response>(resolve => {
        resolveOld = resolve
      })
    }
    return Response.json({
      version: 1,
      life_id: 'life',
      conversation_id: conversationId,
      through_sequence: 3,
      next_sequence: 3,
      has_more: false,
      messages: [],
    })
  })
  render(<ChatPanel />)
  await waitFor(() => expect(resolveOld).toBeDefined())
  fireEvent.click(screen.getByRole('button', { name: 'New conversation' }))
  await waitFor(() =>
    expect(seenConversations.length).toBeGreaterThanOrEqual(2)
  )
  resolveOld!(
    Response.json(
      {
        version: 1,
        life_id: 'life',
        conversation_id: firstConversation,
        through_sequence: 1,
        next_sequence: 1,
        has_more: false,
        messages: [
          {
            event_id: 'old-event',
            life_id: 'life',
            conversation_id: firstConversation,
            request_id: 'old-request',
            sequence: 1,
            role: 'assistant',
            text: 'stale earlier conversation',
            occurred_at: '2026-12-23T10:00:00Z',
            kind: 'foreground',
          },
        ],
      },
      { headers: { 'X-Sophia-Graph-Startup': 'unavailable' } }
    )
  )
  await waitFor(
    () => expect(seenConversations.length).toBeGreaterThanOrEqual(3),
    { timeout: 4000 }
  )
  expect(screen.queryByText(/Graph enrichment is delayed/)).toBeNull()
  expect(
    screen.queryByText('stale earlier conversation')
  ).not.toBeInTheDocument()
  expect(seenConversations[1]).not.toBe(firstConversation)
  expect(
    screen
      .getByRole('link', { name: /Investigate conversation/ })
      .getAttribute('href')
  ).toContain(seenConversations[1])
})

const replayRow = (
  sequence: number,
  role: 'user' | 'assistant',
  requestId: string,
  text: string
) => ({
  event_id: `replay-${sequence}`,
  life_id: 'resumed-life',
  conversation_id: 'resumed-conversation',
  request_id: requestId,
  sequence,
  role,
  text,
  kind: 'foreground',
  occurred_at: '2026-12-23T10:00:00Z',
})

it('starts fresh after a pinned life conflicts and keeps an unsent draft', async () => {
  const priorConversation = 'resumed-conversation'
  const priorLife = 'resumed-life'
  rememberConversation({ conversationId: priorConversation, lifeId: priorLife })
  let priorPolls = 0
  let rotated = false
  const requests: {
    messages: { role: string; content: string }[]
    metadata: Record<string, string | number>
  }[] = []
  vi.mocked(fetch).mockImplementation(async (url, init) => {
    const path = new URL(String(url))
    if (path.pathname.endsWith('/api/chat/stream')) {
      const request = JSON.parse(String(init?.body))
      requests.push(request)
      return streamReply(
        'reply in the new life',
        request.metadata.conversation_id,
        'new-request'
      )
    }
    const conversationId = path.searchParams.get('conversation_id')
    if (conversationId === priorConversation) {
      expect(path.searchParams.get('life_id')).toBe(priorLife)
      priorPolls += 1
      if (rotated) return new Response(null, { status: 409 })
      if (priorPolls === 2) return new Response(null, { status: 503 })
      const after = Number(path.searchParams.get('after_sequence'))
      const rows = [
        replayRow(1, 'assistant', 'old-1', 'prior-life answer'),
        ...(priorPolls > 2
          ? [replayRow(2, 'assistant', 'old-2', 'same-life recovery')]
          : []),
      ]
      return Response.json({
        version: 1,
        life_id: priorLife,
        conversation_id: conversationId,
        through_sequence: rows.length,
        next_sequence: rows.length,
        has_more: false,
        messages: rows.filter(row => row.sequence > after),
      })
    }
    expect(rotated).toBe(true)
    expect(path.searchParams.get('after_sequence')).toBe('0')
    return Response.json({
      version: 1,
      life_id: 'new-life',
      conversation_id: conversationId,
      through_sequence: 0,
      next_sequence: 0,
      has_more: false,
      messages: [],
    })
  })

  render(<ChatPanel />)
  await screen.findByText('prior-life answer')
  await screen.findByText('Conversation history unavailable', undefined, {
    timeout: 3000,
  })
  expect(restoreConversation().conversationId).toBe(priorConversation)
  await screen.findByText('same-life recovery', undefined, { timeout: 3000 })
  expect(screen.getByText('prior-life answer')).toBeInTheDocument()
  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: 'keep this draft' },
  })
  rotated = true

  await waitFor(() => expect(restoreConversation().lifeId).toBe('new-life'), {
    timeout: 3000,
  })
  const { conversationId } = restoreConversation()
  expect(conversationId).not.toBe(priorConversation)
  expect(screen.queryByText('prior-life answer')).not.toBeInTheDocument()
  expect(screen.queryByText('same-life recovery')).not.toBeInTheDocument()
  expect(screen.getByRole('textbox')).toHaveValue('keep this draft')
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await screen.findByText('reply in the new life')
  expect(requests).toHaveLength(1)
  expect(requests[0].metadata.conversation_id).toBe(conversationId)
  expect(requests[0].metadata.message_count).toBe(1)
  expect(requests[0].messages.slice(-1)).toEqual([
    { role: 'user', content: 'keep this draft' },
  ])
})

it('reconciles older replayed utterances ahead of foreground messages that acquire sequenced identities', () => {
  const provisional: ChatMessage[] = [
    {
      id: 'local-user',
      role: 'user',
      content: 'new user',
      timestamp: new Date(),
      conversationId: 'resumed-conversation',
      requestId: 'new',
      kind: 'foreground',
    },
    {
      id: 'local-answer',
      role: 'assistant',
      content: 'new answer',
      timestamp: new Date(),
      conversationId: 'resumed-conversation',
      requestId: 'new',
      kind: 'foreground',
    },
  ]
  const page = parseConversationPage(
    {
      version: 1,
      life_id: 'resumed-life',
      conversation_id: 'resumed-conversation',
      through_sequence: 4,
      next_sequence: 4,
      has_more: false,
      messages: [
        replayRow(1, 'user', 'old', 'old user'),
        replayRow(2, 'assistant', 'old', 'old answer'),
        replayRow(3, 'user', 'new', 'new user'),
        replayRow(4, 'assistant', 'new', 'new answer'),
      ],
    },
    { conversationId: 'resumed-conversation', lifeId: 'resumed-life' },
    0
  )
  const result = mergeConversationPage(provisional, page, null)
  expect(result.messages.map(message => message.content)).toEqual([
    'old user',
    'old answer',
    'new user',
    'new answer',
  ])
  expect(result.messages.map(message => message.sequence)).toEqual([1, 2, 3, 4])
  expect(result.messages[2].id).toBe('local-user')
  expect(result.messages[3].id).toBe('local-answer')
})

it('allows resumed healthy pagination to catch up before the next foreground request', async () => {
  rememberConversation({
    conversationId: 'resumed-conversation',
    lifeId: 'resumed-life',
  })
  let resolveNext: ((response: Response) => void) | undefined
  const requests: { messages: { role: string; content: string }[] }[] = []
  const page = (
    messages: Record<string, unknown>[],
    hasMore: boolean,
    next: number
  ) =>
    Response.json({
      version: 1,
      life_id: 'resumed-life',
      conversation_id: 'resumed-conversation',
      through_sequence: 3,
      next_sequence: next,
      has_more: hasMore,
      messages,
    })
  vi.mocked(fetch).mockImplementation(async (url, init) => {
    const path = new URL(String(url))
    if (path.pathname.endsWith('/api/chat/stream')) {
      requests.push(JSON.parse(String(init?.body)))
      return streamReply('new reply', 'resumed-conversation', 'new-request')
    }
    const cursor = Number(path.searchParams.get('after_sequence'))
    if (cursor === 0)
      return page(
        [
          replayRow(1, 'user', 'old', 'old question'),
          replayRow(2, 'assistant', 'old', 'old response'),
        ],
        true,
        2
      )
    if (cursor === 2)
      return new Promise(resolve => {
        resolveNext = resolve
      })
    return page([], false, 3)
  })
  render(<ChatPanel />)
  await screen.findByText('old response')
  await waitFor(() => expect(resolveNext).toBeDefined())
  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: 'new question' },
  })
  expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
  expect(screen.getByText('Loading conversation history…')).toBeInTheDocument()
  resolveNext!(
    page(
      [
        {
          ...replayRow(3, 'assistant', 'old', 'afterthought from history'),
          kind: 'followup',
          event_id: 'followup-output:action',
          action_id: 'action',
          decision_id: 'decision',
          decision_digest: 'a'.repeat(64),
        },
      ],
      false,
      3
    )
  )
  await screen.findByText('afterthought from history')
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled()
  )
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await screen.findByText('new reply')
  expect(requests[0].messages.slice(-4)).toEqual([
    { role: 'user', content: 'old question' },
    { role: 'assistant', content: 'old response' },
    { role: 'assistant', content: 'afterthought from history' },
    { role: 'user', content: 'new question' },
  ])
})

it('retries an aborted page from the last accepted cursor and displays each message once', async () => {
  vi.useFakeTimers()
  onTestFinished(() => {
    vi.useRealTimers()
  })
  rememberConversation({
    conversationId: 'resumed-conversation',
    lifeId: 'resumed-life',
  })
  const cursors: string[] = []
  let aborted = false
  vi.mocked(fetch).mockImplementation(async (url, init) => {
    const params = new URL(String(url)).searchParams
    cursors.push(params.get('after_sequence')!)
    if (cursors.length === 2) {
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => {
          aborted = true
          reject(new DOMException('Aborted', 'AbortError'))
        })
      })
    }
    const first = cursors.length === 1
    return Response.json({
      version: 1,
      life_id: 'resumed-life',
      conversation_id: 'resumed-conversation',
      through_sequence: 2,
      next_sequence: first ? 1 : 2,
      has_more: first,
      messages: first
        ? [replayRow(1, 'user', 'old', 'retained question')]
        : [replayRow(2, 'assistant', 'old', 'recovered answer')],
    })
  })

  const panel = render(<ChatPanel />)
  await act(async () => vi.advanceTimersByTimeAsync(1))
  expect(screen.getByText('retained question')).toBeInTheDocument()
  expect(cursors).toEqual(['0', '1'])
  await act(async () => vi.advanceTimersByTimeAsync(3000))
  expect(aborted).toBe(true)
  expect(
    screen.getByText('Conversation history unavailable')
  ).toBeInTheDocument()
  await act(async () => vi.advanceTimersByTimeAsync(1000))
  expect(cursors).toEqual(['0', '1', '1'])
  expect(screen.getAllByText('retained question')).toHaveLength(1)
  expect(screen.getAllByText('recovered answer')).toHaveLength(1)
  expect(screen.queryByText('Conversation history unavailable')).toBeNull()
  panel.unmount()
})

it('keeps the accepted prefix and draft while one long message finishes', async () => {
  vi.useFakeTimers()
  onTestFinished(() => {
    vi.useRealTimers()
  })
  rememberConversation({
    conversationId: 'resumed-conversation',
    lifeId: 'resumed-life',
  })
  const cursors: string[] = []
  vi.mocked(fetch).mockImplementation(async url => {
    const params = new URL(String(url)).searchParams
    cursors.push(params.get('after_sequence')!)
    if (cursors.length === 2 || cursors.length === 3) {
      return new Response(null, {
        status: 503,
        headers: { 'Retry-After': '1', 'X-Sophia-Graph-Startup': 'ready' },
      })
    }
    const first = cursors.length === 1
    return Response.json({
      version: 1,
      life_id: 'resumed-life',
      conversation_id: 'resumed-conversation',
      through_sequence: 9,
      next_sequence: first ? 3 : 9,
      has_more: first,
      messages: first
        ? [replayRow(3, 'user', 'old', 'earlier question')]
        : [replayRow(9, 'assistant', 'old', 'verified reply')],
    })
  })
  const panel = render(<ChatPanel />)
  await act(async () => vi.advanceTimersByTimeAsync(1))
  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: 'my next thought' },
  })
  await act(async () => vi.advanceTimersByTimeAsync(1550))
  expect(screen.getByText('Loading conversation history…')).toBeInTheDocument()
  expect(screen.queryByText('Conversation history unavailable')).toBeNull()
  expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled()
  await act(async () => vi.advanceTimersByTimeAsync(500))
  expect(cursors).toEqual(['0', '3', '3', '3'])
  expect(screen.getAllByText('earlier question')).toHaveLength(1)
  expect(screen.getAllByText('verified reply')).toHaveLength(1)
  expect(screen.getByRole('textbox')).toHaveValue('my next thought')
  expect(screen.queryByText('Loading conversation history…')).toBeNull()
  panel.unmount()
})

it('permits a new foreground request when a resumed owner stalls', async () => {
  rememberConversation({
    conversationId: 'resumed-conversation',
    lifeId: 'resumed-life',
  })
  vi.mocked(fetch).mockImplementation(async (url, init) => {
    if (String(url).endsWith('/api/chat/stream')) {
      const request = JSON.parse(String(init?.body))
      expect(request.metadata.conversation_id).toBe('resumed-conversation')
      return streamReply(
        'available-state reply',
        'resumed-conversation',
        'new-request'
      )
    }
    return new Promise<Response>((_, reject) => {
      init?.signal?.addEventListener('abort', () =>
        reject(new Error('aborted'))
      )
    })
  })
  render(<ChatPanel />)
  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: 'continue' },
  })
  expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
  expect(screen.getByText('Loading conversation history…')).toBeInTheDocument()
  await waitFor(
    () => expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled(),
    { timeout: 3000 }
  )
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await screen.findByText('available-state reply')
  await screen.findByText('Conversation history unavailable', undefined, {
    timeout: 3400,
  })
  expect(screen.getByText('available-state reply')).toBeInTheDocument()
})

it('shows graph startup independently from replay and clears it on recovery', async () => {
  let phase = 'warming_up'
  let historyOffline = false
  vi.mocked(fetch).mockImplementation(async url => {
    const path = new URL(String(url))
    const headers = { 'X-Sophia-Graph-Startup': phase }
    if (historyOffline) return new Response(null, { status: 503, headers })
    return Response.json(
      {
        version: 1,
        life_id: 'active',
        conversation_id: path.searchParams.get('conversation_id'),
        through_sequence: 0,
        next_sequence: 0,
        has_more: false,
        messages: [],
      },
      { headers }
    )
  })
  render(<ChatPanel />)
  await screen.findByText(/Graph enrichment is warming up/)
  const draft = screen.getByRole('textbox')
  expect(draft).toBeEnabled()
  fireEvent.change(draft, { target: { value: 'draft during warmup' } })
  expect(screen.queryByText('Conversation history unavailable')).toBeNull()
  phase = 'unavailable'
  historyOffline = true
  await screen.findByText(/Graph enrichment is delayed/, undefined, {
    timeout: 3000,
  })
  expect(
    screen.getByText('Conversation history unavailable')
  ).toBeInTheDocument()
  phase = 'ready'
  historyOffline = false
  await waitFor(
    () => expect(screen.queryByText(/Graph enrichment/)).toBeNull(),
    {
      timeout: 3000,
    }
  )
  expect(screen.queryByText('Conversation history unavailable')).toBeNull()
  expect(draft).toHaveValue('draft during warmup')
})
