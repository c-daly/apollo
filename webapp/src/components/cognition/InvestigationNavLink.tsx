import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

/** Reopen the investigation that was active before navigating elsewhere. */
export function InvestigationNavLink() {
  const location = useLocation()
  const [lastSearch, setLastSearch] = useState('')
  const active = location.pathname === '/investigate'
  useEffect(() => {
    if (active) setLastSearch(location.search)
  }, [active, location.search])
  return (
    <Link
      to={`/investigate${active ? location.search : lastSearch}`}
      className="nav-link"
    >
      Investigation
    </Link>
  )
}
