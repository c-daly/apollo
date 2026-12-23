
# BindingDetail


## Properties

Name | Type
------------ | -------------
`kind` | string
`status` | string
`binding` | [BindingReference](BindingReference.md)
`bindings` | [Array&lt;BindingReference&gt;](BindingReference.md)
`bindingsComplete` | boolean

## Example

```typescript
import type { BindingDetail } from '@logos/hermes-sdk'

// TODO: Update the object below with actual values
const example = {
  "kind": null,
  "status": null,
  "binding": null,
  "bindings": null,
  "bindingsComplete": null,
} satisfies BindingDetail

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as BindingDetail
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


