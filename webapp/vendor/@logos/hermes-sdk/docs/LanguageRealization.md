
# LanguageRealization

Linguistic realization of a selected decision, with source identity.

## Properties

Name | Type
------------ | -------------
`version` | number
`decisionId` | string
`decisionDigest` | string
`rendererVersion` | string
`text` | string

## Example

```typescript
import type { LanguageRealization } from '@logos/hermes-sdk'

// TODO: Update the object below with actual values
const example = {
  "version": null,
  "decisionId": null,
  "decisionDigest": null,
  "rendererVersion": null,
  "text": null,
} satisfies LanguageRealization

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as LanguageRealization
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


