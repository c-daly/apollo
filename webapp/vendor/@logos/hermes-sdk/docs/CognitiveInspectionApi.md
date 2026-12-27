# CognitiveInspectionApi

All URIs are relative to *http://localhost:8080*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**getCognitiveEvent**](CognitiveInspectionApi.md#getcognitiveevent) | **GET** /diagnostics/cognition/events/{record_id} | Read a Hermes cognitive evidence record |
| [**listCognitiveTimeline**](CognitiveInspectionApi.md#listcognitivetimeline) | **GET** /diagnostics/cognition/timeline | Read the Hermes cognitive investigation timeline |



## getCognitiveEvent

> InspectionRecord getCognitiveEvent(recordId, lifeId)

Read a Hermes cognitive evidence record

Resolve an identified producer-owned record and its actual source references.

### Example

```ts
import {
  Configuration,
  CognitiveInspectionApi,
} from '@logos/hermes-sdk';
import type { GetCognitiveEventRequest } from '@logos/hermes-sdk';

async function example() {
  console.log("🚀 Testing @logos/hermes-sdk SDK...");
  const config = new Configuration({ 
    // Configure HTTP bearer authorization: bearerAuth
    accessToken: "YOUR BEARER TOKEN",
  });
  const api = new CognitiveInspectionApi(config);

  const body = {
    // string
    recordId: recordId_example,
    // string (optional)
    lifeId: lifeId_example,
  } satisfies GetCognitiveEventRequest;

  try {
    const data = await api.getCognitiveEvent(body);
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
| **recordId** | `string` |  | [Defaults to `undefined`] |
| **lifeId** | `string` |  | [Optional] [Defaults to `undefined`] |

### Return type

[**InspectionRecord**](InspectionRecord.md)

### Authorization

[bearerAuth](../README.md#bearerAuth)

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Recorded stage, outcome and source references. |  -  |
| **401** | Unauthorized |  -  |
| **403** | Invalid authentication token |  -  |
| **404** | Record not found in the selected scope |  -  |
| **422** | Invalid record identity or scope |  -  |
| **503** | Inspection state unavailable |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## listCognitiveTimeline

> InspectionPage listCognitiveTimeline(lifeId, conversationId, requestId, afterSequence, cursor, limit)

Read the Hermes cognitive investigation timeline

Return actual recorded producer and context-consumption outcomes with bounded continuation.

### Example

```ts
import {
  Configuration,
  CognitiveInspectionApi,
} from '@logos/hermes-sdk';
import type { ListCognitiveTimelineRequest } from '@logos/hermes-sdk';

async function example() {
  console.log("🚀 Testing @logos/hermes-sdk SDK...");
  const config = new Configuration({ 
    // Configure HTTP bearer authorization: bearerAuth
    accessToken: "YOUR BEARER TOKEN",
  });
  const api = new CognitiveInspectionApi(config);

  const body = {
    // string (optional)
    lifeId: lifeId_example,
    // string (optional)
    conversationId: conversationId_example,
    // string (optional)
    requestId: requestId_example,
    // number | Optional continuation by life ordinal when supported by the producer. Mutually exclusive with cursor. (optional)
    afterSequence: 56,
    // string | Opaque continuation cursor for these same filters. Mutually exclusive with after_sequence. (optional)
    cursor: cursor_example,
    // number (optional)
    limit: 56,
  } satisfies ListCognitiveTimelineRequest;

  try {
    const data = await api.listCognitiveTimeline(body);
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
| **lifeId** | `string` |  | [Optional] [Defaults to `undefined`] |
| **conversationId** | `string` |  | [Optional] [Defaults to `undefined`] |
| **requestId** | `string` |  | [Optional] [Defaults to `undefined`] |
| **afterSequence** | `number` | Optional continuation by life ordinal when supported by the producer. Mutually exclusive with cursor. | [Optional] [Defaults to `undefined`] |
| **cursor** | `string` | Opaque continuation cursor for these same filters. Mutually exclusive with after_sequence. | [Optional] [Defaults to `undefined`] |
| **limit** | `number` |  | [Optional] [Defaults to `50`] |

### Return type

[**InspectionPage**](InspectionPage.md)

### Authorization

[bearerAuth](../README.md#bearerAuth)

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Bounded record page with explicit capture availability. |  -  |
| **401** | Unauthorized |  -  |
| **403** | Invalid authentication token |  -  |
| **422** | Invalid or unsupported filter or cursor |  -  |
| **503** | Inspection state unavailable |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)

