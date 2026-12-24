# LanguageRealizationApi

All URIs are relative to *http://localhost:8080*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**realizeLanguageDecision**](LanguageRealizationApi.md#realizelanguagedecision) | **POST** /language/realize | Realize a selected language decision |



## realizeLanguageDecision

> LanguageRealization realizeLanguageDecision(languageRealizationRequest)

Realize a selected language decision

Express already selected meaning as deterministic text. The caller owns the decision, conversation and use of the returned text. Supply the exact canonical LanguageDecision JSON as a string to preserve its digest and the lexical precision of its selected meaning.

### Example

```ts
import {
  Configuration,
  LanguageRealizationApi,
} from '@logos/hermes-sdk';
import type { RealizeLanguageDecisionRequest } from '@logos/hermes-sdk';

async function example() {
  console.log("🚀 Testing @logos/hermes-sdk SDK...");
  const config = new Configuration({ 
    // Configure HTTP bearer authorization: bearerAuth
    accessToken: "YOUR BEARER TOKEN",
  });
  const api = new LanguageRealizationApi(config);

  const body = {
    // LanguageRealizationRequest
    languageRealizationRequest: ...,
  } satisfies RealizeLanguageDecisionRequest;

  try {
    const data = await api.realizeLanguageDecision(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **languageRealizationRequest** | [LanguageRealizationRequest](LanguageRealizationRequest.md) |  | |

### Return type

[**LanguageRealization**](LanguageRealization.md)

### Authorization

[bearerAuth](../README.md#bearerAuth)

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Realized text, exact decision identity and renderer version. |  -  |
| **401** | Unauthorized |  -  |
| **403** | Invalid authentication token |  -  |
| **422** | Invalid language decision |  -  |
| **503** | Authorization unavailable |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)

