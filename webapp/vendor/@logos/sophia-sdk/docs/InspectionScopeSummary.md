
# InspectionScopeSummary

Counts of owned journal metadata through a captured admission watermark.

## Properties

Name | Type
------------ | -------------
`throughSequence` | number
`occurrenceCount` | number
`completedCount` | number
`firstSequence` | number
`lastSequence` | number
`firstOccurredAt` | Date
`lastOccurredAt` | Date
`conversationCount` | number
`requestCount` | number
`indexedCount` | number
`roleCounts` | { [key: string]: number; }
`experienceKindCounts` | { [key: string]: number; }
`sourceCounts` | { [key: string]: number; }
`countsTruncated` | boolean
`associationQueryCount` | number
`associationStatusCounts` | { [key: string]: number; }
`graphAnnotationCount` | number
`graphResultCount` | number
`graphStoredNodeCount` | number
`graphStoredEdgeCount` | number

## Example

```typescript
import type { InspectionScopeSummary } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "throughSequence": null,
  "occurrenceCount": null,
  "completedCount": null,
  "firstSequence": null,
  "lastSequence": null,
  "firstOccurredAt": null,
  "lastOccurredAt": null,
  "conversationCount": null,
  "requestCount": null,
  "indexedCount": null,
  "roleCounts": null,
  "experienceKindCounts": null,
  "sourceCounts": null,
  "countsTruncated": null,
  "associationQueryCount": null,
  "associationStatusCounts": null,
  "graphAnnotationCount": null,
  "graphResultCount": null,
  "graphStoredNodeCount": null,
  "graphStoredEdgeCount": null,
} satisfies InspectionScopeSummary

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as InspectionScopeSummary
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


