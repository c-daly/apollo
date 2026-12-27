
# AssociationSupport

Retained occurrence cited as eligible association evidence.

## Properties

Name | Type
------------ | -------------
`eventId` | string
`proposalEventId` | string
`sequence` | number
`wholeDigest` | string
`materialMembersDigest` | string
`cueMembersDigest` | string

## Example

```typescript
import type { AssociationSupport } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "eventId": null,
  "proposalEventId": null,
  "sequence": null,
  "wholeDigest": null,
  "materialMembersDigest": null,
  "cueMembersDigest": null,
} satisfies AssociationSupport

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as AssociationSupport
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


