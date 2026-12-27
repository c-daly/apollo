
# LanguageRealizationRequest

Carry selected meaning without changing its canonical lexical form.

## Properties

Name | Type
------------ | -------------
`version` | number
`decisionJson` | string

## Example

```typescript
import type { LanguageRealizationRequest } from '@logos/hermes-sdk'

// TODO: Update the object below with actual values
const example = {
  "version": null,
  "decisionJson": null,
} satisfies LanguageRealizationRequest

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as LanguageRealizationRequest
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


