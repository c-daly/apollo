# CognitiveInspectionApi

All URIs are relative to *http://localhost:8000*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**browseCognitiveScopes**](CognitiveInspectionApi.md#browsecognitivescopes) | **GET** /diagnostics/cognition/browse | Browse retained lives, conversations and requests |
| [**getCognitiveEvent**](CognitiveInspectionApi.md#getcognitiveevent) | **GET** /diagnostics/cognition/events/{record_id} | Read an observed cognitive stage |
| [**getCognitiveForecasts**](CognitiveInspectionApi.md#getcognitiveforecasts) | **GET** /diagnostics/cognition/forecasts | Run a read-only forecast report for one Sophia memory life |
| [**listCognitiveInteractions**](CognitiveInspectionApi.md#listcognitiveinteractions) | **GET** /diagnostics/cognition/interactions | Browse recorded HCG and associative interactions |
| [**listCognitiveScopes**](CognitiveInspectionApi.md#listcognitivescopes) | **GET** /diagnostics/cognition/scopes | List observed inspection scopes |
| [**listCognitiveTimeline**](CognitiveInspectionApi.md#listcognitivetimeline) | **GET** /diagnostics/cognition/timeline | Read the cognitive investigation timeline |
| [**readCognitiveEventMaterial**](CognitiveInspectionApi.md#readcognitiveeventmaterial) | **GET** /diagnostics/cognition/events/{record_id}/readback | Read back identified retained material |
| [**readCognitiveEventVector**](CognitiveInspectionApi.md#readcognitiveeventvector) | **GET** /diagnostics/cognition/events/{record_id}/vectors | Read one actual retained vector |



## browseCognitiveScopes

> InspectionBrowsePage browseCognitiveScopes(kind, lifeId, conversationId, requestId, cursor, limit)

Browse retained lives, conversations and requests

Bounded chronological scope summaries from actual owned journal metadata.

### Example

```ts
import {
  Configuration,
  CognitiveInspectionApi,
} from '@logos/sophia-sdk';
import type { BrowseCognitiveScopesRequest } from '@logos/sophia-sdk';

async function example() {
  console.log("🚀 Testing @logos/sophia-sdk SDK...");
  const config = new Configuration({ 
    // Configure HTTP bearer authorization: bearerAuth
    accessToken: "YOUR BEARER TOKEN",
  });
  const api = new CognitiveInspectionApi(config);

  const body = {
    // 'life' | 'conversation' | 'request' (optional)
    kind: kind_example,
    // string (optional)
    lifeId: lifeId_example,
    // string (optional)
    conversationId: conversationId_example,
    // string (optional)
    requestId: requestId_example,
    // string (optional)
    cursor: cursor_example,
    // number (optional)
    limit: 56,
  } satisfies BrowseCognitiveScopesRequest;

  try {
    const data = await api.browseCognitiveScopes(body);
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
| **kind** | `life`, `conversation`, `request` |  | [Optional] [Defaults to `&#39;life&#39;`] [Enum: life, conversation, request] |
| **lifeId** | `string` |  | [Optional] [Defaults to `undefined`] |
| **conversationId** | `string` |  | [Optional] [Defaults to `undefined`] |
| **requestId** | `string` |  | [Optional] [Defaults to `undefined`] |
| **cursor** | `string` |  | [Optional] [Defaults to `undefined`] |
| **limit** | `number` |  | [Optional] [Defaults to `50`] |

### Return type

[**InspectionBrowsePage**](InspectionBrowsePage.md)

### Authorization

[bearerAuth](../README.md#bearerAuth)

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Bounded scope summaries and explicit coverage. |  -  |
| **401** | Unauthorized |  -  |
| **403** | Invalid authentication token |  -  |
| **422** | Invalid filter or cursor |  -  |
| **503** | Inspection state unavailable |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## getCognitiveEvent

> InspectionRecord getCognitiveEvent(recordId, lifeId)

Read an observed cognitive stage

Resolve an identified producer-owned record and its source references.

### Example

```ts
import {
  Configuration,
  CognitiveInspectionApi,
} from '@logos/sophia-sdk';
import type { GetCognitiveEventRequest } from '@logos/sophia-sdk';

async function example() {
  console.log("🚀 Testing @logos/sophia-sdk SDK...");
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
| **503** | Inspection state or record validation unavailable |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## getCognitiveForecasts

> ForecastReport getCognitiveForecasts(lifeId, startSequence, endSequence)

Run a read-only forecast report for one Sophia memory life

Return at most 5000 reviewed choices, ordered by journal sequence. The inclusive interval selects reviews to display. Earlier observations still inform each estimate through the original judgment cutoff. No raw facts, execution identifiers or journal payloads are returned. 

### Example

```ts
import {
  Configuration,
  CognitiveInspectionApi,
} from '@logos/sophia-sdk';
import type { GetCognitiveForecastsRequest } from '@logos/sophia-sdk';

async function example() {
  console.log("🚀 Testing @logos/sophia-sdk SDK...");
  const config = new Configuration({ 
    // Configure HTTP bearer authorization: bearerAuth
    accessToken: "YOUR BEARER TOKEN",
  });
  const api = new CognitiveInspectionApi(config);

  const body = {
    // string | Defaults to Sophia\'s configured life. (optional)
    lifeId: lifeId_example,
    // number (optional)
    startSequence: 56,
    // number | Defaults to the fixed journal high watermark. (optional)
    endSequence: 56,
  } satisfies GetCognitiveForecastsRequest;

  try {
    const data = await api.getCognitiveForecasts(body);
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
| **lifeId** | `string` | Defaults to Sophia\&#39;s configured life. | [Optional] [Defaults to `undefined`] |
| **startSequence** | `number` |  | [Optional] [Defaults to `1`] |
| **endSequence** | `number` | Defaults to the fixed journal high watermark. | [Optional] [Defaults to `undefined`] |

### Return type

[**ForecastReport**](ForecastReport.md)

### Authorization

[bearerAuth](../README.md#bearerAuth)

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Decision-time estimates and comparison directions for reviewed choices. |  -  |
| **401** | Unauthorized |  -  |
| **403** | Invalid authentication token |  -  |
| **404** | Unknown memory life |  -  |
| **422** | Invalid bounds or more than 5000 matching reviews |  -  |
| **503** | Inspection state unavailable |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## listCognitiveInteractions

> InspectionPage listCognitiveInteractions(lifeId, conversationId, requestId, cursor, limit)

Browse recorded HCG and associative interactions

Read actual graph annotations, bindings and association outcomes from the retained journal.

### Example

```ts
import {
  Configuration,
  CognitiveInspectionApi,
} from '@logos/sophia-sdk';
import type { ListCognitiveInteractionsRequest } from '@logos/sophia-sdk';

async function example() {
  console.log("🚀 Testing @logos/sophia-sdk SDK...");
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
    // string (optional)
    cursor: cursor_example,
    // number (optional)
    limit: 56,
  } satisfies ListCognitiveInteractionsRequest;

  try {
    const data = await api.listCognitiveInteractions(body);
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
| **cursor** | `string` |  | [Optional] [Defaults to `undefined`] |
| **limit** | `number` |  | [Optional] [Defaults to `20`] |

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
| **200** | Actual retained interaction records. |  -  |
| **401** | Unauthorized |  -  |
| **403** | Invalid authentication token |  -  |
| **422** | Invalid filter or cursor |  -  |
| **503** | Inspection state unavailable |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## listCognitiveScopes

> InspectionScopePage listCognitiveScopes(kind, lifeId, conversationId, cursor, limit)

List observed inspection scopes

List available life, conversation, or request identities without modifying cognition.

### Example

```ts
import {
  Configuration,
  CognitiveInspectionApi,
} from '@logos/sophia-sdk';
import type { ListCognitiveScopesRequest } from '@logos/sophia-sdk';

async function example() {
  console.log("🚀 Testing @logos/sophia-sdk SDK...");
  const config = new Configuration({ 
    // Configure HTTP bearer authorization: bearerAuth
    accessToken: "YOUR BEARER TOKEN",
  });
  const api = new CognitiveInspectionApi(config);

  const body = {
    // 'life' | 'conversation' | 'request' (optional)
    kind: kind_example,
    // string (optional)
    lifeId: lifeId_example,
    // string (optional)
    conversationId: conversationId_example,
    // string | Opaque continuation cursor for these same filters. (optional)
    cursor: cursor_example,
    // number (optional)
    limit: 56,
  } satisfies ListCognitiveScopesRequest;

  try {
    const data = await api.listCognitiveScopes(body);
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
| **kind** | `life`, `conversation`, `request` |  | [Optional] [Defaults to `&#39;life&#39;`] [Enum: life, conversation, request] |
| **lifeId** | `string` |  | [Optional] [Defaults to `undefined`] |
| **conversationId** | `string` |  | [Optional] [Defaults to `undefined`] |
| **cursor** | `string` | Opaque continuation cursor for these same filters. | [Optional] [Defaults to `undefined`] |
| **limit** | `number` |  | [Optional] [Defaults to `50`] |

### Return type

[**InspectionScopePage**](InspectionScopePage.md)

### Authorization

[bearerAuth](../README.md#bearerAuth)

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Bounded scope page with explicit evidence availability. |  -  |
| **401** | Unauthorized |  -  |
| **403** | Invalid authentication token |  -  |
| **422** | Invalid filter or cursor |  -  |
| **503** | Inspection state unavailable |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## listCognitiveTimeline

> InspectionPage listCognitiveTimeline(lifeId, conversationId, requestId, afterSequence, cursor, limit)

Read the cognitive investigation timeline

Return actual observed records from existing owner evidence. The opaque cursor retains the previous snapshot bound and query filters. A fresh query can start after a previously completed high-watermark.

### Example

```ts
import {
  Configuration,
  CognitiveInspectionApi,
} from '@logos/sophia-sdk';
import type { ListCognitiveTimelineRequest } from '@logos/sophia-sdk';

async function example() {
  console.log("🚀 Testing @logos/sophia-sdk SDK...");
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
    // number | Start a fresh snapshot after this life ordinal. Mutually exclusive with cursor. (optional)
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
| **afterSequence** | `number` | Start a fresh snapshot after this life ordinal. Mutually exclusive with cursor. | [Optional] [Defaults to `undefined`] |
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
| **200** | Bounded record page, including availability and the captured high-watermark where known. |  -  |
| **401** | Unauthorized |  -  |
| **403** | Invalid authentication token |  -  |
| **422** | Invalid filter or cursor |  -  |
| **503** | Inspection state unavailable |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## readCognitiveEventMaterial

> InspectionReadback readCognitiveEventMaterial(recordId, lifeId)

Read back identified retained material

Resolve retained material for the selected record through the owning memory interface. Identify actual verified vector readback, journal material, or unavailable content explicitly. This operation is read-only.

### Example

```ts
import {
  Configuration,
  CognitiveInspectionApi,
} from '@logos/sophia-sdk';
import type { ReadCognitiveEventMaterialRequest } from '@logos/sophia-sdk';

async function example() {
  console.log("🚀 Testing @logos/sophia-sdk SDK...");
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
  } satisfies ReadCognitiveEventMaterialRequest;

  try {
    const data = await api.readCognitiveEventMaterial(body);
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

[**InspectionReadback**](InspectionReadback.md)

### Authorization

[bearerAuth](../README.md#bearerAuth)

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Selected occurrence readback with explicit source and availability. |  -  |
| **401** | Unauthorized |  -  |
| **403** | Invalid authentication token |  -  |
| **404** | Record not found in the selected scope |  -  |
| **422** | Invalid record identity or scope |  -  |
| **503** | Inspection state or readback validation unavailable |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## readCognitiveEventVector

> InspectionVectorReadback readCognitiveEventVector(recordId, lifeId, kind, index)

Read one actual retained vector

Verify the occurrence receipt and return a selected vector with its retained composition identities.

### Example

```ts
import {
  Configuration,
  CognitiveInspectionApi,
} from '@logos/sophia-sdk';
import type { ReadCognitiveEventVectorRequest } from '@logos/sophia-sdk';

async function example() {
  console.log("🚀 Testing @logos/sophia-sdk SDK...");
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
    // 'outer_whole' | 'material_whole' | 'material_member' | 'cue_member' | 'time' (optional)
    kind: kind_example,
    // number (optional)
    index: 56,
  } satisfies ReadCognitiveEventVectorRequest;

  try {
    const data = await api.readCognitiveEventVector(body);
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
| **kind** | `outer_whole`, `material_whole`, `material_member`, `cue_member`, `time` |  | [Optional] [Defaults to `&#39;outer_whole&#39;`] [Enum: outer_whole, material_whole, material_member, cue_member, time] |
| **index** | `number` |  | [Optional] [Defaults to `0`] |

### Return type

[**InspectionVectorReadback**](InspectionVectorReadback.md)

### Authorization

[bearerAuth](../README.md#bearerAuth)

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Verified vector or explicit unavailability. |  -  |
| **401** | Unauthorized |  -  |
| **403** | Invalid authentication token |  -  |
| **404** | Unknown observation |  -  |
| **422** | Invalid vector selection |  -  |
| **503** | Inspection state unavailable |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)

