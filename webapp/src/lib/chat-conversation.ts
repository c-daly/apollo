export interface ConversationIdentity {
  conversationId: string
  lifeId?: string
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: Date
  requestId?: string
  conversationId?: string
  lifeId?: string
  eventId?: string
  sequence?: number
  kind?: 'foreground' | 'followup' | 'notice'
}

interface ConversationUtterance {
  event_id: string
  life_id: string
  conversation_id: string
  request_id: string
  sequence: number
  role: 'user' | 'assistant'
  text: string
  occurred_at: string
  kind: 'foreground' | 'followup'
  action_id?: string | null
  decision_id?: string | null
  decision_digest?: string | null
}

interface ConversationMessagePage {
  version: 1
  life_id: string
  conversation_id: string
  through_sequence: number
  next_sequence: number
  has_more: boolean
  messages: ConversationUtterance[]
}

export interface ForegroundTurn {
  conversationId: string
  requestId?: string
}

const STORAGE_KEY = 'apollo.chat.active-conversation'

export function newChatId(): string {
  return typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `chat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function isIdentifier(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 512
}

export function rememberConversation(identity: ConversationIdentity): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(identity))
  } catch {
    // Chat still works in browsers where session storage is unavailable.
  }
}

export function restoreConversation(): ConversationIdentity {
  try {
    const stored = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null')
    if (stored && isIdentifier(stored.conversationId)) {
      return {
        conversationId: stored.conversationId,
        lifeId: isIdentifier(stored.lifeId) ? stored.lifeId : undefined,
      }
    }
  } catch {
    // A missing, corrupt or inaccessible session only needs a new identifier.
  }
  const identity = { conversationId: newChatId() }
  rememberConversation(identity)
  return identity
}

export function parseConversationPage(
  value: unknown,
  identity: ConversationIdentity,
  after: number
): ConversationMessagePage {
  const page = value as ConversationMessagePage | null
  if (
    !page ||
    page.version !== 1 ||
    !isIdentifier(page.life_id) ||
    page.conversation_id !== identity.conversationId ||
    (identity.lifeId !== undefined && page.life_id !== identity.lifeId) ||
    typeof page.has_more !== 'boolean' ||
    !Number.isSafeInteger(page.through_sequence) ||
    !Number.isSafeInteger(page.next_sequence) ||
    page.next_sequence < after ||
    page.next_sequence > page.through_sequence ||
    (page.has_more
      ? page.next_sequence <= after ||
        page.next_sequence === page.through_sequence
      : page.next_sequence !== page.through_sequence) ||
    !Array.isArray(page.messages) ||
    page.messages.length > 100
  ) {
    throw new Error(
      'Conversation history page does not match the requested scope'
    )
  }

  let sequence = after
  const ids = new Set<string>()
  for (const message of page.messages) {
    if (
      !message ||
      !isIdentifier(message.event_id) ||
      ids.has(message.event_id) ||
      !isIdentifier(message.request_id) ||
      message.life_id !== page.life_id ||
      message.conversation_id !== page.conversation_id ||
      !Number.isSafeInteger(message.sequence) ||
      message.sequence <= sequence ||
      message.sequence > page.next_sequence ||
      (message.role !== 'user' && message.role !== 'assistant') ||
      typeof message.text !== 'string' ||
      typeof message.occurred_at !== 'string' ||
      !Number.isFinite(Date.parse(message.occurred_at)) ||
      (message.kind !== 'foreground' && message.kind !== 'followup') ||
      (message.kind === 'followup' &&
        (message.role !== 'assistant' ||
          !isIdentifier(message.action_id) ||
          message.event_id !== `followup-output:${message.action_id}` ||
          !isIdentifier(message.decision_id) ||
          typeof message.decision_digest !== 'string' ||
          !/^[0-9a-f]{64}$/.test(message.decision_digest)))
    ) {
      throw new Error('Invalid retained conversation utterance')
    }
    ids.add(message.event_id)
    sequence = message.sequence
  }
  return page
}

export function mergeConversationPage(
  current: ChatMessage[],
  page: ConversationMessagePage,
  active: ForegroundTurn | null
): { messages: ChatMessage[]; complete: boolean } {
  if (
    active?.conversationId === page.conversation_id &&
    !active.requestId &&
    page.messages.some(event => event.kind === 'foreground')
  ) {
    // Before the HTTP response identifies the local request, foreground events
    // cannot safely be distinguished from its provisional user/assistant pair.
    return { messages: current, complete: false }
  }
  let complete = true
  let changed = false
  const messages = [...current]
  for (const event of page.messages) {
    if (
      messages.some(
        message =>
          message.lifeId === event.life_id && message.eventId === event.event_id
      )
    ) {
      continue
    }
    // While the foreground stream is still rendering, other durable messages
    // can arrive. Defer its own foreground output until the stream has ended.
    // If correlation is not established yet, keep the cursor at the old page.
    if (
      event.kind === 'foreground' &&
      active?.conversationId === event.conversation_id &&
      active.requestId === event.request_id &&
      event.role === 'assistant'
    ) {
      complete = false
      continue
    }

    const match = messages.findIndex(
      message =>
        event.kind === 'foreground' &&
        message.kind === 'foreground' &&
        !message.eventId &&
        (!message.lifeId || message.lifeId === event.life_id) &&
        message.conversationId === event.conversation_id &&
        message.requestId === event.request_id &&
        message.role === event.role
    )
    const message: ChatMessage = {
      id:
        match >= 0 ? messages[match].id : `${event.life_id}:${event.event_id}`,
      eventId: event.event_id,
      lifeId: event.life_id,
      sequence: event.sequence,
      conversationId: event.conversation_id,
      requestId: event.request_id,
      role: event.role,
      content: event.text,
      timestamp: new Date(event.occurred_at),
      kind: event.kind,
    }
    if (match >= 0) {
      messages[match] = message
    } else {
      const later = messages.findIndex(
        candidate =>
          candidate.lifeId === event.life_id &&
          candidate.sequence !== undefined &&
          candidate.sequence > event.sequence
      )
      if (later < 0) {
        messages.push(message)
      } else {
        messages.splice(later, 0, message)
      }
    }
    changed = true
  }
  if (!changed) return { messages: current, complete }
  return {
    messages: active ? messages : orderRetainedMessages(messages, page.life_id),
    complete,
  }
}

export function orderRetainedMessages(
  messages: ChatMessage[],
  lifeId: string
): ChatMessage[] {
  // A resumed conversation can replay earlier events while a new foreground
  // turn already occupies local slots. Once those slots gain durable
  // identities, put retained messages in their authoritative admission order.
  const isSequenced = (
    message: ChatMessage
  ): message is ChatMessage & { sequence: number } =>
    message.lifeId === lifeId && message.sequence !== undefined
  const retained = messages
    .filter(isSequenced)
    .sort((left, right) => left.sequence - right.sequence)
  let index = 0
  const ordered = messages.map(message =>
    isSequenced(message) ? retained[index++] : message
  )
  // A foreground response may finish before its durable record is visible.
  // Keep any still-provisional half next to its retained partner.
  for (const provisional of ordered.filter(
    message =>
      message.kind === 'foreground' && !message.eventId && message.requestId
  )) {
    const partner = ordered.find(
      message =>
        isSequenced(message) &&
        message.kind === 'foreground' &&
        message.conversationId === provisional.conversationId &&
        message.requestId === provisional.requestId &&
        message.role !== provisional.role
    )
    if (!partner) continue
    ordered.splice(ordered.indexOf(provisional), 1)
    ordered.splice(
      ordered.indexOf(partner) + (provisional.role === 'assistant' ? 1 : 0),
      0,
      provisional
    )
  }
  return ordered.every((message, index) => message === messages[index])
    ? messages
    : ordered
}
