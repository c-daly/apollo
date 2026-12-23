
# GraphMention

A mention resolved to a specific graph object.

## Properties

Name | Type
------------ | -------------
`index` | number
`name` | string
`nodeUuid` | string

## Example

```typescript
import type { GraphMention } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "index": null,
  "name": null,
  "nodeUuid": null,
} satisfies GraphMention

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as GraphMention
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


