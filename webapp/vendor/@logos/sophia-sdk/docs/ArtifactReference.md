
# ArtifactReference


## Properties

Name | Type
------------ | -------------
`id` | string
`path` | string
`sha256` | string
`mediaType` | string

## Example

```typescript
import type { ArtifactReference } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "path": null,
  "sha256": null,
  "mediaType": null,
} satisfies ArtifactReference

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ArtifactReference
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


