
# CaseResult

Observed outcome for one case and intervention in an independent family.

## Properties

Name | Type
------------ | -------------
`caseId` | string
`familyId` | string
`capabilityId` | string
`intervention` | string
`outcome` | string
`expected` | any
`observed` | any
`reason` | string
`measurements` | [Array&lt;Measurement&gt;](Measurement.md)
`evidence` | [Array&lt;EvidenceReference&gt;](EvidenceReference.md)

## Example

```typescript
import type { CaseResult } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "caseId": null,
  "familyId": null,
  "capabilityId": null,
  "intervention": null,
  "outcome": null,
  "expected": null,
  "observed": null,
  "reason": null,
  "measurements": null,
  "evidence": null,
} satisfies CaseResult

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as CaseResult
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


