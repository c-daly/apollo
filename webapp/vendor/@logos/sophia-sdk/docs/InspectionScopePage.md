
# InspectionScopePage


## Properties

Name | Type
------------ | -------------
`schemaVersion` | number
`scopes` | [Array&lt;InspectionScope&gt;](InspectionScope.md)
`nextCursor` | string
`availability` | string
`reason` | string

## Example

```typescript
import type { InspectionScopePage } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "schemaVersion": null,
  "scopes": null,
  "nextCursor": null,
  "availability": null,
  "reason": null,
} satisfies InspectionScopePage

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as InspectionScopePage
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


