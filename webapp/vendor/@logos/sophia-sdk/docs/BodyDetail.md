
# BodyDetail


## Properties

Name | Type
------------ | -------------
`kind` | string
`operation` | string
`status` | string
`goal` | [EvidenceReference](EvidenceReference.md)
`candidates` | [Array&lt;EvidenceReference&gt;](EvidenceReference.md)
`selected` | [EvidenceReference](EvidenceReference.md)
`intent` | [EvidenceReference](EvidenceReference.md)
`observation` | [EvidenceReference](EvidenceReference.md)
`measuredEffect` | number
`effectUnit` | string

## Example

```typescript
import type { BodyDetail } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "kind": null,
  "operation": null,
  "status": null,
  "goal": null,
  "candidates": null,
  "selected": null,
  "intent": null,
  "observation": null,
  "measuredEffect": null,
  "effectUnit": null,
} satisfies BodyDetail

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as BodyDetail
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


