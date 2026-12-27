
# GraphDetail


## Properties

Name | Type
------------ | -------------
`kind` | string
`operation` | string
`nodeIds` | Array&lt;string&gt;
`edgeIds` | Array&lt;string&gt;
`resolvedMentions` | [Array&lt;GraphMention&gt;](GraphMention.md)
`candidateCount` | number
`selected` | [EvidenceReference](EvidenceReference.md)
`distance` | number
`distanceMeasure` | string
`cutoff` | number

## Example

```typescript
import type { GraphDetail } from '@logos/hermes-sdk'

// TODO: Update the object below with actual values
const example = {
  "kind": null,
  "operation": null,
  "nodeIds": null,
  "edgeIds": null,
  "resolvedMentions": null,
  "candidateCount": null,
  "selected": null,
  "distance": null,
  "distanceMeasure": null,
  "cutoff": null,
} satisfies GraphDetail

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as GraphDetail
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


