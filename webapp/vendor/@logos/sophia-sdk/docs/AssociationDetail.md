
# AssociationDetail


## Properties

Name | Type
------------ | -------------
`kind` | string
`status` | string
`cues` | [Array&lt;BindingReference&gt;](BindingReference.md)
`associated` | [BindingReference](BindingReference.md)
`evidence` | [Array&lt;AssociationSupport&gt;](AssociationSupport.md)
`matchedCount` | number
`supportingCount` | number
`earlierCount` | number
`sameConversationCount` | number
`distinctRequestCount` | number
`eligibleCount` | number
`candidateCount` | number
`distinctExtraCount` | number
`contribution` | [AssociationContribution](AssociationContribution.md)
`reason` | string
`beforeSequence` | number
`qualificationRule` | string
`evidenceTruncated` | boolean
`durationMs` | number
`candidates` | [Array&lt;AssociationCandidate&gt;](AssociationCandidate.md)
`candidatesTruncated` | boolean
`candidatesOmittedCount` | number
`recallMinimum` | number
`scoreAvailability` | string

## Example

```typescript
import type { AssociationDetail } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "kind": null,
  "status": null,
  "cues": null,
  "associated": null,
  "evidence": null,
  "matchedCount": null,
  "supportingCount": null,
  "earlierCount": null,
  "sameConversationCount": null,
  "distinctRequestCount": null,
  "eligibleCount": null,
  "candidateCount": null,
  "distinctExtraCount": null,
  "contribution": null,
  "reason": null,
  "beforeSequence": null,
  "qualificationRule": null,
  "evidenceTruncated": null,
  "durationMs": null,
  "candidates": null,
  "candidatesTruncated": null,
  "candidatesOmittedCount": null,
  "recallMinimum": null,
  "scoreAvailability": null,
} satisfies AssociationDetail

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as AssociationDetail
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


