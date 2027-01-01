import {
  BrowserRouter as Router,
  Routes,
  Route,
  Link,
  NavLink,
} from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import Dashboard from './pages/Dashboard'
import Explorer from './pages/Explorer'
import CognitiveInvestigation from './pages/CognitiveInvestigation'
import BaselineComparison from './pages/BaselineComparison'
import Forecasts from './pages/Forecasts'
import { BaselineComparisonProvider } from './lib/baseline-comparison-store'
import { InvestigationNavLink } from './components/cognition/InvestigationNavLink'
import './App.css'

const queryClient = new QueryClient()

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Router>
        <BaselineComparisonProvider>
          <div className="app">
            <nav className="app-nav">
              <div className="nav-brand">
                <h1>Apollo</h1>
                <span className="nav-subtitle">LOGOS Command Interface</span>
              </div>
              <div className="nav-links">
                <Link to="/" className="nav-link">
                  Dashboard
                </Link>
                <InvestigationNavLink />
                <NavLink to="/forecasts" className="nav-link">
                  Forecasts
                </NavLink>
                <Link to="/baselines" className="nav-link">
                  Baselines
                </Link>
                <Link to="/explorer" className="nav-link">
                  Explorer
                </Link>
              </div>
            </nav>
            <main className="app-main">
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route
                  path="/investigate"
                  element={<CognitiveInvestigation />}
                />
                <Route path="/forecasts" element={<Forecasts />} />
                <Route path="/baselines" element={<BaselineComparison />} />
                <Route path="/explorer" element={<Explorer />} />
              </Routes>
            </main>
          </div>
        </BaselineComparisonProvider>
      </Router>
    </QueryClientProvider>
  )
}

export default App
