# WorldModelApi

All URIs are relative to *http://localhost:8000*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**getState**](WorldModelApi.md#getstate) | **GET** /state | Read current world state |
| [**listCwmStateHistory**](WorldModelApi.md#listcwmstatehistory) | **GET** /state/cwm | List recent CWM state emissions |
| [**listPersistedCwmStates**](WorldModelApi.md#listpersistedcwmstates) | **GET** /cwm | List persisted CWM states |



## getState

> StateResponse getState()

Read current world state

Read the current HCG state snapshot. The state object is empty before a state is recorded.

### Example

```ts
import {
  Configuration,
  WorldModelApi,
} from '@logos/sophia-sdk';
import type { GetStateRequest } from '@logos/sophia-sdk';

async function example() {
  console.log("🚀 Testing @logos/sophia-sdk SDK...");
  const config = new Configuration({ 
    // Configure HTTP bearer authorization: bearerAuth
    accessToken: "YOUR BEARER TOKEN",
  });
  const api = new WorldModelApi(config);

  try {
    const data = await api.getState();
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters

This endpoint does not need any parameter.

### Return type

[**StateResponse**](StateResponse.md)

### Authorization

[bearerAuth](../README.md#bearerAuth)

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Current state snapshot |  -  |
| **401** | Unauthorized |  -  |
| **500** | Internal server error |  -  |
| **503** | HCG unavailable |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## listCwmStateHistory

> CWMStateListResponse listCwmStateHistory(modelType, limit)

List recent CWM state emissions

Read the process-local history of CWM-A emissions used for diagnostics.

### Example

```ts
import {
  Configuration,
  WorldModelApi,
} from '@logos/sophia-sdk';
import type { ListCwmStateHistoryRequest } from '@logos/sophia-sdk';

async function example() {
  console.log("🚀 Testing @logos/sophia-sdk SDK...");
  const config = new Configuration({ 
    // Configure HTTP bearer authorization: bearerAuth
    accessToken: "YOUR BEARER TOKEN",
  });
  const api = new WorldModelApi(config);

  const body = {
    // string | Filter by model type. CWM_A is the only type currently emitted by this route. (optional)
    modelType: modelType_example,
    // number (optional)
    limit: 56,
  } satisfies ListCwmStateHistoryRequest;

  try {
    const data = await api.listCwmStateHistory(body);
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
| **modelType** | `string` | Filter by model type. CWM_A is the only type currently emitted by this route. | [Optional] [Defaults to `undefined`] |
| **limit** | `number` |  | [Optional] [Defaults to `100`] |

### Return type

[**CWMStateListResponse**](CWMStateListResponse.md)

### Authorization

[bearerAuth](../README.md#bearerAuth)

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Recent CWM state emissions |  -  |
| **401** | Unauthorized |  -  |
| **422** | Invalid filter or limit |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## listPersistedCwmStates

> CWMStateListResponse listPersistedCwmStates(types, afterTimestamp, limit)

List persisted CWM states

Read CWM records persisted in Neo4j.

### Example

```ts
import {
  Configuration,
  WorldModelApi,
} from '@logos/sophia-sdk';
import type { ListPersistedCwmStatesRequest } from '@logos/sophia-sdk';

async function example() {
  console.log("🚀 Testing @logos/sophia-sdk SDK...");
  const config = new Configuration({ 
    // Configure HTTP bearer authorization: bearerAuth
    accessToken: "YOUR BEARER TOKEN",
  });
  const api = new WorldModelApi(config);

  const body = {
    // string | Comma-separated CWM type filters (cwm_a, cwm_g, cwm_e). (optional)
    types: types_example,
    // string | ISO timestamp cutoff. (optional)
    afterTimestamp: afterTimestamp_example,
    // number (optional)
    limit: 56,
  } satisfies ListPersistedCwmStatesRequest;

  try {
    const data = await api.listPersistedCwmStates(body);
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
| **types** | `string` | Comma-separated CWM type filters (cwm_a, cwm_g, cwm_e). | [Optional] [Defaults to `undefined`] |
| **afterTimestamp** | `string` | ISO timestamp cutoff. | [Optional] [Defaults to `undefined`] |
| **limit** | `number` |  | [Optional] [Defaults to `20`] |

### Return type

[**CWMStateListResponse**](CWMStateListResponse.md)

### Authorization

[bearerAuth](../README.md#bearerAuth)

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Persisted CWM state records |  -  |
| **401** | Unauthorized |  -  |
| **422** | Invalid timestamp or limit |  -  |
| **500** | Internal server error |  -  |
| **503** | CWM persistence unavailable |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)

