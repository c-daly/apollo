
# CWMStateListResponse


## Properties

Name | Type
------------ | -------------
`states` | [Array&lt;CWMStateResponse&gt;](CWMStateResponse.md)
`modelType` | string
`total` | number

## Example

```typescript
import type { CWMStateListResponse } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "states": null,
  "modelType": null,
  "total": null,
} satisfies CWMStateListResponse

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as CWMStateListResponse
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


