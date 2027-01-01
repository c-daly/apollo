
# ForecastReview


## Properties

Name | Type
------------ | -------------
`sequence` | number
`occurredAt` | Date
`kind` | string
`source` | string
`status` | string
`criticPositive` | boolean
`prediction` | boolean
`probability` | number
`support` | number
`actual` | boolean
`actorPositive` | boolean
`sameSignalPositive` | boolean
`contextPositive` | boolean

## Example

```typescript
import type { ForecastReview } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "sequence": null,
  "occurredAt": null,
  "kind": null,
  "source": null,
  "status": null,
  "criticPositive": null,
  "prediction": null,
  "probability": null,
  "support": null,
  "actual": null,
  "actorPositive": null,
  "sameSignalPositive": null,
  "contextPositive": null,
} satisfies ForecastReview

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ForecastReview
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


