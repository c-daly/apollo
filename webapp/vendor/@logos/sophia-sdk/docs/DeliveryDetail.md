
# DeliveryDetail


## Properties

Name | Type
------------ | -------------
`kind` | string
`status` | string
`queueEventId` | string
`providerRequestId` | string
`source` | string
`role` | string
`payloadKind` | string
`contextGeneration` | string

## Example

```typescript
import type { DeliveryDetail } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "kind": null,
  "status": null,
  "queueEventId": null,
  "providerRequestId": null,
  "source": null,
  "role": null,
  "payloadKind": null,
  "contextGeneration": null,
} satisfies DeliveryDetail

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as DeliveryDetail
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


