
# BaselineRun

Run identity and case outcomes, kept alongside immutable artifacts.

## Properties

Name | Type
------------ | -------------
`schemaVersion` | number
`manifest` | [RunManifest](RunManifest.md)
`cases` | [Array&lt;CaseResult&gt;](CaseResult.md)

## Example

```typescript
import type { BaselineRun } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "schemaVersion": null,
  "manifest": null,
  "cases": null,
} satisfies BaselineRun

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as BaselineRun
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


