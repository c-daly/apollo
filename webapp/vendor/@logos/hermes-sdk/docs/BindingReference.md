
# BindingReference

A version-identifying represented graph binding, without raw vectors.

## Properties

Name | Type
------------ | -------------
`bindingId` | string
`nodeUuid` | string
`name` | string
`nodeType` | string
`meaningDigest` | string
`representation` | string
`vectorDigest` | string
`establishedEventId` | string

## Example

```typescript
import type { BindingReference } from '@logos/hermes-sdk'

// TODO: Update the object below with actual values
const example = {
  "bindingId": null,
  "nodeUuid": null,
  "name": null,
  "nodeType": null,
  "meaningDigest": null,
  "representation": null,
  "vectorDigest": null,
  "establishedEventId": null,
} satisfies BindingReference

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as BindingReference
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


