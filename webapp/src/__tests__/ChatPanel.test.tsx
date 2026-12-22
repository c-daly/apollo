import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, onTestFinished, vi } from 'vitest'
import ChatPanel from '../components/ChatPanel'

vi.mock('../lib/sophia-client', () => ({
  sophiaClient: {
    getPersonaEntries: async () => ({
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
    }),
  },
}))

it('uses one Hermes conversation per mounted chat, across streamed requests', async () => {
  // jsdom has no layout or scrolling.
  if (typeof HTMLElement.prototype.scrollIntoView !== 'function') {
    HTMLElement.prototype.scrollIntoView = vi.fn()
    onTestFinished(() => {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
    })
  }
  vi.stubEnv('VITE_HERMES_LLM_PROVIDER', 'echo')
  vi.stubEnv('VITE_HERMES_LLM_MODEL', 'test-model')
  vi.stubEnv('VITE_HERMES_LLM_TEMPERATURE', '0.4')
  vi.stubEnv('VITE_HERMES_LLM_MAX_TOKENS', '200')
  onTestFinished(() => {
    vi.unstubAllEnvs()
  })
  vi.mocked(fetch).mockReset()
  const requests: {
    messages: { role: string; content: string }[]
    metadata: Record<string, unknown>
  }[] = []
  const reply = (text: string) => ` \treply ${text}\nCafé  🐦 `
  const send = async (text: string) => {
    const content = reply(text)
    const events = [
      { type: 'chunk', content: content.slice(0, 5) },
      { type: 'chunk', content: content.slice(5) },
      { type: 'end', content },
    ]
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(
        events.map(event => `data: ${JSON.stringify(event)}\n\n`).join('')
      )
    )
    fireEvent.change(screen.getByRole('textbox'), { target: { value: text } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    const renderedReply = await screen.findByText(`reply ${text} Café 🐦`)
    expect(renderedReply.textContent).toBe(content)
    await waitFor(() => expect(screen.getByRole('textbox')).toBeEnabled())
    const [url, init] = vi.mocked(fetch).mock.calls[requests.length]
    expect(url).toMatch(/\/api\/chat\/stream$/)
    const request = JSON.parse(String(init?.body))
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
    expect(metadata.persona_context_used).toBe(true)
    expect(metadata.persona_entry_ids).toEqual(['entry-1'])
    expect(metadata.persona_context_count).toBe(1)
    expect(request.messages[0].content).toContain('Prior fact')
    expect(request.messages.at(-1)).toEqual({ role: 'user', content: text })
    requests.push(request)
  }

  const chat = render(<ChatPanel />)
  await send('first')
  await send('follow-up')
  chat.unmount()
  render(<ChatPanel />)
  await send('another')
  expect(requests[1].metadata.conversation_id).toBe(
    requests[0].metadata.conversation_id
  )
  expect(requests[2].metadata.conversation_id).not.toBe(
    requests[0].metadata.conversation_id
  )
  expect(requests.map(request => request.metadata.message_count)).toEqual([
    2, 4, 2,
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
