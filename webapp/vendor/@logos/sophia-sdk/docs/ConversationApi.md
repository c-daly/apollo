# ConversationApi

All URIs are relative to *http://localhost:8000*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**listConversationMessages**](ConversationApi.md#listconversationmessages) | **GET** /conversations/messages | Replay completed conversation utterances |



## listConversationMessages

> ConversationMessagePage listConversationMessages(conversationId, lifeId, afterSequence, limit)

Replay completed conversation utterances

Read a bounded page of actual retained utterances for the active continuing life, including realized follow-up communications. Advance using next_sequence, even when messages is empty. When has_more is false, the cursor has reached the completed journal snapshot.

### Example

```ts
import {
  Configuration,
  ConversationApi,
} from '@logos/sophia-sdk';
import type { ListConversationMessagesRequest } from '@logos/sophia-sdk';

async function example() {
  console.log("🚀 Testing @logos/sophia-sdk SDK...");
  const config = new Configuration({ 
    // Configure HTTP bearer authorization: bearerAuth
    accessToken: "YOUR BEARER TOKEN",
  });
  const api = new ConversationApi(config);

  const body = {
    // string
    conversationId: conversationId_example,
    // string | Previously returned life identity, to prevent crossing lives during replay. (optional)
    lifeId: lifeId_example,
    // number (optional)
    afterSequence: 56,
    // number (optional)
    limit: 56,
  } satisfies ListConversationMessagesRequest;

  try {
    const data = await api.listConversationMessages(body);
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
| **conversationId** | `string` |  | [Defaults to `undefined`] |
| **lifeId** | `string` | Previously returned life identity, to prevent crossing lives during replay. | [Optional] [Defaults to `undefined`] |
| **afterSequence** | `number` |  | [Optional] [Defaults to `0`] |
| **limit** | `number` |  | [Optional] [Defaults to `50`] |

### Return type

[**ConversationMessagePage**](ConversationMessagePage.md)

### Authorization

[bearerAuth](../README.md#bearerAuth)

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Completed conversation page with the next journal cursor. |  -  |
| **401** | Unauthorized |  -  |
| **403** | Invalid authentication token |  -  |
| **404** | Requested life is not retained or available |  -  |
| **409** | Life or journal cursor disagrees with the active scope |  -  |
| **422** | Invalid scope or cursor |  -  |
| **503** | Conversation owner unavailable |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)

