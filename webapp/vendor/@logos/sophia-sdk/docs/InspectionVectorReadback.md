
# InspectionVectorReadback

Verified occurrence composition and one selected vector, with bounded wire output.

## Properties

Name | Type
------------ | -------------
`schemaVersion` | number
`recordId` | string
`correlation` | [CognitiveCorrelation](CognitiveCorrelation.md)
`availability` | string
`reason` | string
`source` | string
`codecVersion` | string
`outerWholeDigest` | string
`materialWholeDigest` | string
`materialMemberCount` | number
`cueMemberCount` | number
`vector` | [InspectionVector](InspectionVector.md)

## Example

```typescript
import type { InspectionVectorReadback } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "schemaVersion": null,
  "recordId": null,
  "correlation": null,
  "availability": null,
  "reason": null,
  "source": null,
  "codecVersion": null,
  "outerWholeDigest": null,
  "materialWholeDigest": null,
  "materialMemberCount": null,
  "cueMemberCount": null,
  "vector": null,
} satisfies InspectionVectorReadback

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as InspectionVectorReadback
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


