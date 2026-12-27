
# ContextDetail


## Properties

Name | Type
------------ | -------------
`kind` | string
`disposition` | string
`generation` | string
`status` | string
`hcgReferences` | [Array&lt;EvidenceReference&gt;](EvidenceReference.md)
`associationReferences` | [Array&lt;EvidenceReference&gt;](EvidenceReference.md)
`providerRequestId` | string
`responseId` | string
`preparedInput` | any

## Example

```typescript
import type { ContextDetail } from '@logos/hermes-sdk'

// TODO: Update the object below with actual values
const example = {
  "kind": null,
  "disposition": null,
  "generation": null,
  "status": null,
  "hcgReferences": null,
  "associationReferences": null,
  "providerRequestId": null,
  "responseId": null,
  "preparedInput": null,
} satisfies ContextDetail

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ContextDetail
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


