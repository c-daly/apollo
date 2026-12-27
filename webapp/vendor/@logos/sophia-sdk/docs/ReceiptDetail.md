
# ReceiptDetail

Admission receipt and metadata. Material is requested separately.

## Properties

Name | Type
------------ | -------------
`kind` | string
`experienceKind` | string
`source` | string
`role` | string
`codecVersion` | string
`wholeDigest` | string
`materialDigest` | string
`materialMembersDigest` | string
`cueMembersDigest` | string
`timeDigest` | string
`status` | string

## Example

```typescript
import type { ReceiptDetail } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "kind": null,
  "experienceKind": null,
  "source": null,
  "role": null,
  "codecVersion": null,
  "wholeDigest": null,
  "materialDigest": null,
  "materialMembersDigest": null,
  "cueMembersDigest": null,
  "timeDigest": null,
  "status": null,
} satisfies ReceiptDetail

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ReceiptDetail
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


