# @logos/sophia-sdk@0.1.0

A TypeScript SDK client for the localhost API.

## Usage

First, install the SDK from npm.

```bash
npm install @logos/sophia-sdk --save
```

Next, try it out.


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


## Documentation

### API Endpoints

All URIs are relative to *http://localhost:8000*

| Class | Method | HTTP request | Description
| ----- | ------ | ------------ | -------------
*CognitiveInspectionApi* | [**browseCognitiveScopes**](docs/CognitiveInspectionApi.md#browsecognitivescopes) | **GET** /diagnostics/cognition/browse | Browse retained lives, conversations and requests
*CognitiveInspectionApi* | [**getCognitiveEvent**](docs/CognitiveInspectionApi.md#getcognitiveevent) | **GET** /diagnostics/cognition/events/{record_id} | Read an observed cognitive stage
*CognitiveInspectionApi* | [**getCognitiveForecasts**](docs/CognitiveInspectionApi.md#getcognitiveforecasts) | **GET** /diagnostics/cognition/forecasts | Run a read-only forecast report for one Sophia memory life
*CognitiveInspectionApi* | [**listCognitiveInteractions**](docs/CognitiveInspectionApi.md#listcognitiveinteractions) | **GET** /diagnostics/cognition/interactions | Browse recorded HCG and associative interactions
*CognitiveInspectionApi* | [**listCognitiveScopes**](docs/CognitiveInspectionApi.md#listcognitivescopes) | **GET** /diagnostics/cognition/scopes | List observed inspection scopes
*CognitiveInspectionApi* | [**listCognitiveTimeline**](docs/CognitiveInspectionApi.md#listcognitivetimeline) | **GET** /diagnostics/cognition/timeline | Read the cognitive investigation timeline
*CognitiveInspectionApi* | [**readCognitiveEventMaterial**](docs/CognitiveInspectionApi.md#readcognitiveeventmaterial) | **GET** /diagnostics/cognition/events/{record_id}/readback | Read back identified retained material
*CognitiveInspectionApi* | [**readCognitiveEventVector**](docs/CognitiveInspectionApi.md#readcognitiveeventvector) | **GET** /diagnostics/cognition/events/{record_id}/vectors | Read one actual retained vector
*ConversationApi* | [**listConversationMessages**](docs/ConversationApi.md#listconversationmessages) | **GET** /conversations/messages | Replay completed conversation utterances
*PlanningApi* | [**createPlan**](docs/PlanningApi.md#createplan) | **POST** /plan | Create plan
*PlanningApi* | [**runSimulation**](docs/PlanningApi.md#runsimulation) | **POST** /simulate | Run capability simulation
*SystemApi* | [**healthCheck**](docs/SystemApi.md#healthcheck) | **GET** /health | Health check
*WorldModelApi* | [**getState**](docs/WorldModelApi.md#getstate) | **GET** /state | Read current world state
*WorldModelApi* | [**listCwmStateHistory**](docs/WorldModelApi.md#listcwmstatehistory) | **GET** /state/cwm | List recent CWM state emissions
*WorldModelApi* | [**listPersistedCwmStates**](docs/WorldModelApi.md#listpersistedcwmstates) | **GET** /cwm | List persisted CWM states


### Models

- [ArtifactReference](docs/ArtifactReference.md)
- [AssociationCandidate](docs/AssociationCandidate.md)
- [AssociationContribution](docs/AssociationContribution.md)
- [AssociationDetail](docs/AssociationDetail.md)
- [AssociationMention](docs/AssociationMention.md)
- [AssociationSupport](docs/AssociationSupport.md)
- [BaselineRun](docs/BaselineRun.md)
- [BindingDetail](docs/BindingDetail.md)
- [BindingReference](docs/BindingReference.md)
- [BodyDetail](docs/BodyDetail.md)
- [CWMAGraphData](docs/CWMAGraphData.md)
- [CWMAGraphDataValidation](docs/CWMAGraphDataValidation.md)
- [CWMESentimentData](docs/CWMESentimentData.md)
- [CWMGImaginedData](docs/CWMGImaginedData.md)
- [CWMState](docs/CWMState.md)
- [CWMStateListResponse](docs/CWMStateListResponse.md)
- [CWMStateResponse](docs/CWMStateResponse.md)
- [CaseResult](docs/CaseResult.md)
- [CheckpointDetail](docs/CheckpointDetail.md)
- [CognitiveCorrelation](docs/CognitiveCorrelation.md)
- [ContextDetail](docs/ContextDetail.md)
- [ConversationMessagePage](docs/ConversationMessagePage.md)
- [ConversationUtterance](docs/ConversationUtterance.md)
- [DeliveryDetail](docs/DeliveryDetail.md)
- [Detail](docs/Detail.md)
- [EvidenceReference](docs/EvidenceReference.md)
- [ForecastReport](docs/ForecastReport.md)
- [ForecastReview](docs/ForecastReview.md)
- [GraphDetail](docs/GraphDetail.md)
- [GraphMention](docs/GraphMention.md)
- [HealthResponse](docs/HealthResponse.md)
- [InspectionBrowsePage](docs/InspectionBrowsePage.md)
- [InspectionBrowseScope](docs/InspectionBrowseScope.md)
- [InspectionPage](docs/InspectionPage.md)
- [InspectionReadback](docs/InspectionReadback.md)
- [InspectionRecord](docs/InspectionRecord.md)
- [InspectionScope](docs/InspectionScope.md)
- [InspectionScopePage](docs/InspectionScopePage.md)
- [InspectionScopeSummary](docs/InspectionScopeSummary.md)
- [InspectionVector](docs/InspectionVector.md)
- [InspectionVectorReadback](docs/InspectionVectorReadback.md)
- [MaintenanceDetail](docs/MaintenanceDetail.md)
- [Measurement](docs/Measurement.md)
- [PlanRequest](docs/PlanRequest.md)
- [PlanRequestGoal](docs/PlanRequestGoal.md)
- [PlanResponse](docs/PlanResponse.md)
- [PlanStep](docs/PlanStep.md)
- [ReceiptDetail](docs/ReceiptDetail.md)
- [RunManifest](docs/RunManifest.md)
- [SimulationRequest](docs/SimulationRequest.md)
- [SimulationResponse](docs/SimulationResponse.md)
- [StateResponse](docs/StateResponse.md)

### Authorization


Authentication schemes defined for the API:
<a id="bearerAuth"></a>
#### bearerAuth


- **Type**: HTTP Bearer Token authentication (JWT)

## About

This TypeScript SDK client supports the [Fetch API](https://fetch.spec.whatwg.org/)
and is automatically generated by the
[OpenAPI Generator](https://openapi-generator.tech) project:

- API version: `0.3.0`
- Package version: `0.1.0`
- Generator version: `7.17.0`
- Build package: `org.openapitools.codegen.languages.TypeScriptFetchClientCodegen`

The generated npm module supports the following:

- Environments
  * Node.js
  * Webpack
  * Browserify
- Language levels
  * ES5 - you must have a Promises/A+ library installed
  * ES6
- Module systems
  * CommonJS
  * ES6 module system


## Development

### Building

To build the TypeScript source code, you need to have Node.js and npm installed.
After cloning the repository, navigate to the project directory and run:

```bash
npm install
npm run build
```

### Publishing

Once you've built the package, you can publish it to npm:

```bash
npm publish
```

## License

[]()
