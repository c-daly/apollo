
# CheckpointDetail


## Properties

Name | Type
------------ | -------------
`kind` | string
`operation` | string
`status` | string
`generation` | string
`sequence` | number
`sizeBytes` | number
`replayedCount` | number
`recovered` | boolean
`durationMs` | number

## Example

```typescript
import type { CheckpointDetail } from '@logos/hermes-sdk'

// TODO: Update the object below with actual values
const example = {
  "kind": null,
  "operation": null,
  "status": null,
  "generation": null,
  "sequence": null,
  "sizeBytes": null,
  "replayedCount": null,
  "recovered": null,
  "durationMs": null,
} satisfies CheckpointDetail

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as CheckpointDetail
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


