
# InspectionReadback

Separate decoded retained evidence from recorded journal material.

## Properties

Name | Type
------------ | -------------
`schemaVersion` | number
`recordId` | string
`correlation` | [CognitiveCorrelation](CognitiveCorrelation.md)
`availability` | string
`reason` | string
`source` | string
`receipt` | [ReceiptDetail](ReceiptDetail.md)
`content` | any

## Example

```typescript
import type { InspectionReadback } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "schemaVersion": null,
  "recordId": null,
  "correlation": null,
  "availability": null,
  "reason": null,
  "source": null,
  "receipt": null,
  "content": null,
} satisfies InspectionReadback

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as InspectionReadback
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


