
# Detail


## Properties

Name | Type
------------ | -------------
`kind` | string
`experienceKind` | string
`source` | string
`role` | string
`codecVersion` | string
`wholeDigest` | string
`materialDigest` | string
`materialMembersDigest` | string
`cueMembersDigest` | string
`timeDigest` | string
`status` | string
`operation` | string
`nodeIds` | Array&lt;string&gt;
`edgeIds` | Array&lt;string&gt;
`resolvedMentions` | [Array&lt;GraphMention&gt;](GraphMention.md)
`candidateCount` | number
`selected` | [EvidenceReference](EvidenceReference.md)
`distance` | number
`distanceMeasure` | string
`cutoff` | number
`binding` | [BindingReference](BindingReference.md)
`bindings` | [Array&lt;BindingReference&gt;](BindingReference.md)
`bindingsComplete` | boolean
`cues` | [Array&lt;BindingReference&gt;](BindingReference.md)
`associated` | [BindingReference](BindingReference.md)
`evidence` | [Array&lt;AssociationSupport&gt;](AssociationSupport.md)
`matchedCount` | number
`supportingCount` | number
`earlierCount` | number
`sameConversationCount` | number
`distinctRequestCount` | number
`eligibleCount` | number
`distinctExtraCount` | number
`contribution` | [AssociationContribution](AssociationContribution.md)
`reason` | string
`beforeSequence` | number
`qualificationRule` | string
`evidenceTruncated` | boolean
`durationMs` | number
`candidates` | [Array&lt;EvidenceReference&gt;](EvidenceReference.md)
`candidatesTruncated` | boolean
`candidatesOmittedCount` | number
`recallMinimum` | number
`scoreAvailability` | string
`disposition` | string
`generation` | string
`hcgReferences` | [Array&lt;EvidenceReference&gt;](EvidenceReference.md)
`associationReferences` | [Array&lt;EvidenceReference&gt;](EvidenceReference.md)
`providerRequestId` | string
`responseId` | string
`preparedInput` | any
`queueEventId` | string
`payloadKind` | string
`contextGeneration` | string
`jobType` | string
`jobId` | string
`sequence` | number
`sizeBytes` | number
`replayedCount` | number
`recovered` | boolean
`goal` | [EvidenceReference](EvidenceReference.md)
`intent` | [EvidenceReference](EvidenceReference.md)
`observation` | [EvidenceReference](EvidenceReference.md)
`measuredEffect` | number
`effectUnit` | string

## Example

```typescript
import type { Detail } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "kind": null,
  "experienceKind": null,
  "source": null,
  "role": null,
  "codecVersion": null,
  "wholeDigest": null,
  "materialDigest": null,
  "materialMembersDigest": null,
  "cueMembersDigest": null,
  "timeDigest": null,
  "status": null,
  "operation": null,
  "nodeIds": null,
  "edgeIds": null,
  "resolvedMentions": null,
  "candidateCount": null,
  "selected": null,
  "distance": null,
  "distanceMeasure": null,
  "cutoff": null,
  "binding": null,
  "bindings": null,
  "bindingsComplete": null,
  "cues": null,
  "associated": null,
  "evidence": null,
  "matchedCount": null,
  "supportingCount": null,
  "earlierCount": null,
  "sameConversationCount": null,
  "distinctRequestCount": null,
  "eligibleCount": null,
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
  "disposition": null,
  "generation": null,
  "hcgReferences": null,
  "associationReferences": null,
  "providerRequestId": null,
  "responseId": null,
  "preparedInput": null,
  "queueEventId": null,
  "payloadKind": null,
  "contextGeneration": null,
  "jobType": null,
  "jobId": null,
  "sequence": null,
  "sizeBytes": null,
  "replayedCount": null,
  "recovered": null,
  "goal": null,
  "intent": null,
  "observation": null,
  "measuredEffect": null,
  "effectUnit": null,
} satisfies Detail

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as Detail
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


