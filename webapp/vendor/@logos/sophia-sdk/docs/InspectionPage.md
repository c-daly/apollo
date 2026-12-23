
# InspectionPage


## Properties

Name | Type
------------ | -------------
`schemaVersion` | number
`records` | [Array&lt;InspectionRecord&gt;](InspectionRecord.md)
`nextCursor` | string
`highWatermark` | number
`availability` | string
`reason` | string

## Example

```typescript
import type { InspectionPage } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "schemaVersion": null,
  "records": null,
  "nextCursor": null,
  "highWatermark": null,
  "availability": null,
  "reason": null,
} satisfies InspectionPage

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as InspectionPage
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


