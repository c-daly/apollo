
# PlanResponse


## Properties

Name | Type
------------ | -------------
`plan` | [Array&lt;PlanStep&gt;](PlanStep.md)
`goal` | { [key: string]: any; }
`planId` | string
`createdAt` | Date

## Example

```typescript
import type { PlanResponse } from '@logos/sophia-sdk'

// TODO: Update the object below with actual values
const example = {
  "plan": null,
  "goal": null,
  "planId": null,
  "createdAt": null,
} satisfies PlanResponse

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as PlanResponse
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


