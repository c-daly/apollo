
# AssociationContribution

Actual contribution from one decoded supporting occurrence.

## Properties

Name | Type
------------ | -------------
`eventId` | string
`annotationEventId` | string
`sequence` | number
`wholeDigest` | string
`occurredAt` | Date
`source` | string
`role` | string
`text` | string
`mentions` | [Array&lt;AssociationMention&gt;](AssociationMention.md)

## Example

```typescript
import type { AssociationContribution } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "eventId": null,
  "annotationEventId": null,
  "sequence": null,
  "wholeDigest": null,
  "occurredAt": null,
  "source": null,
  "role": null,
  "text": null,
  "mentions": null,
} satisfies AssociationContribution

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as AssociationContribution
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


