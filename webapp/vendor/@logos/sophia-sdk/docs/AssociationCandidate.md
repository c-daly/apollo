
# AssociationCandidate

One actual decoded occurrence returned by the associative recall pass.

## Properties

Name | Type
------------ | -------------
`eventId` | string
`proposalEventId` | string
`sequence` | number
`wholeDigest` | string
`materialMembersDigest` | string
`cueMembersDigest` | string
`conversationId` | string
`requestId` | string
`source` | string
`role` | string
`disposition` | string
`reason` | string
`extras` | [Array&lt;BindingReference&gt;](BindingReference.md)
`extrasTruncated` | boolean
`score` | number

## Example

```typescript
import type { AssociationCandidate } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "eventId": null,
  "proposalEventId": null,
  "sequence": null,
  "wholeDigest": null,
  "materialMembersDigest": null,
  "cueMembersDigest": null,
  "conversationId": null,
  "requestId": null,
  "source": null,
  "role": null,
  "disposition": null,
  "reason": null,
  "extras": null,
  "extrasTruncated": null,
  "score": null,
} satisfies AssociationCandidate

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as AssociationCandidate
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


