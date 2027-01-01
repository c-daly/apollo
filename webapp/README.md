# Apollo Web Dashboard

React-based web dashboard for Apollo, providing real-time visualization and control of the LOGOS agent.

## Forecasts

Open **Forecasts** (`/forecasts`) and choose **Run report**. Sophia runs
the report only on request. Configure `VITE_SOPHIA_API_URL` and
`VITE_SOPHIA_API_KEY` for an instance providing the authenticated
`GET /diagnostics/cognition/forecasts` inspection operation.

Leave **Memory life** empty for Sophia's configured life, select a suggested
ID or type another ID. Both journal sequence bounds are inclusive. Leave
them blank for the full life. Reports show up to 5,000 reviews per request.
Choose a smaller interval if Sophia returns a range error.

After loading, narrow the range or filter by local calendar dates, choice,
result, estimate source and critic reply. Filtering changes the visible
rows, accuracy and paired comparisons together. Earlier evidence still
informs the original forecast. **Reset selection** restores the loaded
range and clears the filters, even when the entered bounds are invalid.
Run again to request another life, wider bounds or new reviews.

Accuracy uses only correct and wrong estimates. A dash means no value was
available. The comparison table uses cases where both sides predicted
a resolved outcome. The history includes only actions and pursued
prerequisites with execution feedback. Conversations and graph maintenance
alone can leave a life with no reportable decisions.

## Technology Stack

- **React** 18+ with TypeScript
- **Vite** for build tooling and development server
- **React Router** for navigation
- **TanStack Query** for data fetching and state management
- **D3.js** and **Cytoscape.js** for graph visualization
- **Vitest** for testing
- **ESLint** and **Prettier** for code quality

## Prerequisites

- Node.js 18.x or higher
- npm 9.x or higher

You can check your versions with:

```bash
node --version
npm --version
```

## Installation

Install dependencies:

```bash
cd webapp
npm install
```

This will install all required dependencies and devDependencies as defined in `package.json`.

> **Note:** The generated `@logos/sophia-sdk` and `@logos/hermes-sdk` packages are
> vendored under `webapp/vendor/@logos/*` (copied from
> [`c-daly/logos`](https://github.com/c-daly/logos) commit
> `9549b089203ed1d8bb6560ab56ba02e7dbbefb61`). If the OpenAPI contracts change,
> refresh these folders using the instructions in `webapp/vendor/README.md` to keep
> the snapshot in sync.

## Development

Start the development server:

```bash
npm run dev
```

The dashboard will be available at `http://localhost:3000` with hot module replacement enabled.

## Available Scripts

### Development

- `npm run dev` - Start development server with hot reload
- `npm run preview` - Preview production build locally

### Building

- `npm run build` - Build for production (outputs to `dist/`)
- `npm run type-check` - Run TypeScript type checking without emitting files

### Testing

- `npm test` - Run tests in watch mode
- `npm run test:ui` - Run tests with UI interface
- `npm run coverage` - Generate test coverage report

### Code Quality

- `npm run lint` - Check code for linting errors
- `npm run lint:fix` - Fix auto-fixable linting errors
- `npm run format` - Format code with Prettier
- `npm run format:check` - Check code formatting

## Project Structure

```
webapp/
├── src/                # Source code (to be created in Epoch 3)
│   ├── components/     # React components
│   ├── pages/         # Page components
│   ├── hooks/         # Custom React hooks
│   ├── services/      # API services
│   ├── utils/         # Utility functions
│   └── App.tsx        # Main app component
├── public/            # Static assets (to be created)
├── dist/              # Production build output (generated)
├── package.json       # npm configuration and dependencies
├── tsconfig.json      # TypeScript configuration
├── vite.config.ts     # Vite bundler configuration
├── vitest.config.ts   # Vitest test configuration
├── eslint.config.js   # ESLint linting rules
└── .prettierrc        # Prettier formatting rules
```

## Integration Points

The web dashboard will integrate with:

- **Sophia API**: For sending commands and receiving state updates
- **Neo4j**: For querying and visualizing the HCG
- **WebSocket**: For real-time state updates

## Dependency Management

This project uses **npm** for dependency management:

- **Dependencies**: Runtime libraries needed for the application
- **DevDependencies**: Build tools, linters, and testing frameworks
- **Lock File**: `package-lock.json` ensures reproducible builds

To add new dependencies:

```bash
# Runtime dependency
npm install <package-name>

# Development dependency
npm install --save-dev <package-name>
```

## Node.js Version

This project requires Node.js 18 or higher. The version is specified in:

- `package.json` under `engines.node`
- `.nvmrc` file in the project root (for nvm users)

If you use nvm, you can switch to the correct version with:

```bash
nvm use
```
