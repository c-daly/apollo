
# RunManifest


## Properties

Name | Type
------------ | -------------
`schemaVersion` | number
`runId` | string
`corpusVersion` | string
`protocolVersion` | string
`profile` | string
`startedAt` | Date
`completedAt` | Date
`revisions` | { [key: string]: string; }
`artifacts` | [Array&lt;ArtifactReference&gt;](ArtifactReference.md)
`settings` | { [key: string]: any; }

## Example

```typescript
import type { RunManifest } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "schemaVersion": null,
  "runId": null,
  "corpusVersion": null,
  "protocolVersion": null,
  "profile": null,
  "startedAt": null,
  "completedAt": null,
  "revisions": null,
  "artifacts": null,
  "settings": null,
} satisfies RunManifest

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as RunManifest
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


