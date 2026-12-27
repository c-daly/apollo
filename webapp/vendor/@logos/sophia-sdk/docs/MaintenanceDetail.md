
# MaintenanceDetail


## Properties

Name | Type
------------ | -------------
`kind` | string
`jobType` | string
`status` | string
`jobId` | string
`nodeIds` | Array&lt;string&gt;
`edgeIds` | Array&lt;string&gt;
`durationMs` | number

## Example

```typescript
import type { MaintenanceDetail } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "kind": null,
  "jobType": null,
  "status": null,
  "jobId": null,
  "nodeIds": null,
  "edgeIds": null,
  "durationMs": null,
} satisfies MaintenanceDetail

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as MaintenanceDetail
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


