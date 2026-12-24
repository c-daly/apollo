
# ConversationMessagePage

Read-only page of completed utterances within one continuing life.

## Properties

Name | Type
------------ | -------------
`version` | number
`lifeId` | string
`conversationId` | string
`throughSequence` | number
`nextSequence` | number
`hasMore` | boolean
`messages` | [Array&lt;ConversationUtterance&gt;](ConversationUtterance.md)

## Example

```typescript
import type { ConversationMessagePage } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "version": null,
  "lifeId": null,
  "conversationId": null,
  "throughSequence": null,
  "nextSequence": null,
  "hasMore": null,
  "messages": null,
} satisfies ConversationMessagePage

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ConversationMessagePage
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


