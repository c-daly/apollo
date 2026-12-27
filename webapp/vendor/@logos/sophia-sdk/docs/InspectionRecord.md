
# InspectionRecord

One producer-owned observed stage and its actual source references.

## Properties

Name | Type
------------ | -------------
`schemaVersion` | number
`recordId` | string
`producer` | string
`correlation` | [CognitiveCorrelation](CognitiveCorrelation.md)
`availability` | string
`outcome` | string
`reason` | string
`references` | [Array&lt;EvidenceReference&gt;](EvidenceReference.md)
`detail` | [Detail](Detail.md)

## Example

```typescript
import type { InspectionRecord } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "schemaVersion": null,
  "recordId": null,
  "producer": null,
  "correlation": null,
  "availability": null,
  "outcome": null,
  "reason": null,
  "references": null,
  "detail": null,
} satisfies InspectionRecord

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as InspectionRecord
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


