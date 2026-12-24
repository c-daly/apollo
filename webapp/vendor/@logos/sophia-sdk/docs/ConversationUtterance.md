
# ConversationUtterance

An admitted conversation utterance, identified by its journal occurrence.

## Properties

Name | Type
------------ | -------------
`eventId` | string
`lifeId` | string
`conversationId` | string
`requestId` | string
`sequence` | number
`role` | string
`text` | string
`occurredAt` | Date
`kind` | string
`actionId` | string
`decisionId` | string
`decisionDigest` | string

## Example

```typescript
import type { ConversationUtterance } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "eventId": null,
  "lifeId": null,
  "conversationId": null,
  "requestId": null,
  "sequence": null,
  "role": null,
  "text": null,
  "occurredAt": null,
  "kind": null,
  "actionId": null,
  "decisionId": null,
  "decisionDigest": null,
} satisfies ConversationUtterance

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ConversationUtterance
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


