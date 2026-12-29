# Persona Diary LLM Integration Guide

## Overview

Apollo's web chat and CLI ask Hermes to speak as Sophia in the first person, preserve uncertainty and take any supplied current state into account. A diary note may come from a demonstration or a manual entry. Its wording alone cannot establish what Sophia experienced or how she feels now. Default chat therefore skips the diary. Diary browsing and manual entry remain available separately.

## API Endpoints

### Get Persona Entries
```
GET /api/persona/entries   (Apollo → PersonaDiaryStore → Sophia)
```

**Query Parameters:**
- `entry_type` - Filter by type: belief, decision, observation, reflection
- `sentiment` - Filter by sentiment: positive, negative, neutral, mixed
- `related_process_id` - Filter by related process
- `related_goal_id` - Filter by related goal
- `limit` - Maximum entries to return (default: 100, max: 500)
- `offset` - Number of entries to skip (for pagination)

**Example Response:**
```json
[
  {
    "id": "entry_1_1700000000",
    "timestamp": "2025-11-20T18:00:00Z",
    "entry_type": "decision",
    "content": "Decided to navigate to the kitchen based on user request",
    "summary": "Navigation decision for kitchen goal",
    "sentiment": "positive",
    "confidence": 0.95,
    "related_process_ids": ["proc_nav_123"],
    "related_goal_ids": ["goal_kitchen_456"],
    "emotion_tags": ["confident", "focused"],
    "metadata": {
      "context": "user_request",
      "priority": "high"
    }
  }
]
```

## Choosing diary context

| Request | Diary behavior |
| --- | --- |
| Default CLI or browser chat | Skips the diary request |
| `apollo-cli chat "What was recorded?" --persona-limit 3` | Quotes up to three recent notes |
| Custom prompt via CLI `--system`, `hermes.system_prompt` or web `VITE_HERMES_SYSTEM_PROMPT` | Keeps the previous limit of five recent notes unless overridden |
| CLI `--no-persona` or `--persona-limit 0` | Skips the diary even with a custom prompt |

Quoted notes appear in the system message with a warning about their origin. The request metadata records `persona_context_used` and, when notes are included, their identifiers, count, entry types and sentiments. Check the contents of the diary before enabling this option with a remote provider.

## Conversation and telemetry

The default prompt sets `sophia_voice: true` in the request metadata. Supplying a custom system prompt omits that marker. Changing the provider, model, temperature or token limit leaves the prompt selection intact.

Web chat sends the current transcript to `POST /api/chat/stream`. Its greeting and connection notices stay in the interface and do not count toward `message_count`. The Apollo API forwards the request to Hermes, records latency and token usage and streams the reply as server-sent events. Concatenating the chunks preserves the text in the final event, including spaces, line breaks and Unicode.

The CLI sends the current prompt directly to Hermes and posts metrics to `/api/diagnostics/llm`. Supply the same `--conversation-id` on successive invocations to reuse a conversation. Without this flag each invocation starts a new conversation. Both clients use matching `session_id` and `conversation_id` values. Neither client automatically writes a diary entry for each response.
