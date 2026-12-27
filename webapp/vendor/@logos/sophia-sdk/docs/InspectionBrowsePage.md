
# InspectionBrowsePage


## Properties

Name | Type
------------ | -------------
`schemaVersion` | number
`items` | [Array&lt;InspectionBrowseScope&gt;](InspectionBrowseScope.md)
`nextCursor` | string
`highWatermark` | number
`availability` | string
`reason` | string

## Example

```typescript
import type { InspectionBrowsePage } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "schemaVersion": null,
  "items": null,
  "nextCursor": null,
  "highWatermark": null,
  "availability": null,
  "reason": null,
} satisfies InspectionBrowsePage

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as InspectionBrowsePage
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


