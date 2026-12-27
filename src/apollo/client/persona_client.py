"""HTTP client for persona diary endpoints."""

from __future__ import annotations

from typing import Any, Dict, List, Optional
from urllib.parse import quote

import requests

from apollo.config.settings import PersonaApiConfig, SophiaConfig
from apollo.sdk import ServiceResponse, trace_headers


class PersonaClient:
    """Use the supplied base URL, with an optional Apollo API path prefix."""

    def __init__(
        self, config: PersonaApiConfig | SophiaConfig, *, apollo_api: bool = False
    ) -> None:
        self.config = config
        self.base_url = _normalize_base_url(config.host, config.port)
        self.timeout = config.timeout
        api_url = self.base_url
        if apollo_api and not api_url.endswith("/api"):
            api_url = f"{api_url}/api"
        self._entries_url = f"{api_url}/persona/entries"
        self._headers = _build_headers(config.api_key)

    def create_entry(
        self,
        content: str,
        entry_type: str,
        summary: Optional[str],
        sentiment: Optional[str],
        confidence: Optional[float],
        process: List[str],
        goal: List[str],
        emotion: List[str],
        metadata: Optional[Dict[str, Any]] = None,
    ) -> ServiceResponse:
        """Create a persona diary entry."""
        payload: Dict[str, Any] = {
            "entry_type": entry_type,
            "content": content,
            "summary": summary,
            "sentiment": sentiment,
            "confidence": confidence,
            "related_process_ids": list(process),
            "related_goal_ids": list(goal),
            "emotion_tags": list(emotion),
            "metadata": metadata or {},
        }
        return self._request(
            "POST", self._entries_url, "creating persona entry", json=payload
        )

    def list_entries(
        self,
        entry_type: Optional[str],
        sentiment: Optional[str],
        related_process_id: Optional[str],
        related_goal_id: Optional[str],
        limit: int,
        offset: int,
    ) -> ServiceResponse:
        """List persona entries with optional filters."""
        params: Dict[str, Any] = {
            "limit": limit,
            "offset": offset,
        }
        if entry_type:
            params["entry_type"] = entry_type
        if sentiment:
            params["sentiment"] = sentiment
        if related_process_id:
            params["related_process_id"] = related_process_id
        if related_goal_id:
            params["related_goal_id"] = related_goal_id

        return self._request(
            "GET", self._entries_url, "listing persona entries", params=params
        )

    def get_entry(self, entry_id: str) -> ServiceResponse:
        """Fetch a specific persona entry by ID."""
        url = f"{self._entries_url}/{quote(entry_id, safe='')}"
        return self._request(
            "GET", url, "retrieving persona entry", missing_is_none=True
        )

    # ------------------------------------------------------------------
    # Internal helpers
    # ------------------------------------------------------------------
    def _request(
        self,
        method: str,
        url: str,
        action: str,
        *,
        missing_is_none: bool = False,
        **kwargs: Any,
    ) -> ServiceResponse:
        try:
            response = requests.request(
                method,
                url,
                timeout=self.timeout,
                headers=trace_headers(self._headers),
                **kwargs,
            )
            response.raise_for_status()
            data = response.json() if response.content else None
            return ServiceResponse(success=True, data=data)
        except requests.exceptions.HTTPError as exc:
            status_code = exc.response.status_code if exc.response is not None else 502
            if missing_is_none and status_code == 404:
                return ServiceResponse(success=True, data=None)
            detail = exc.response.text if exc.response is not None else str(exc)
            return ServiceResponse(
                success=False,
                error=f"Persona API error while {action}: {detail or exc}",
                status_code=status_code,
            )
        except requests.exceptions.RequestException as exc:
            return ServiceResponse(
                success=False,
                error=f"Cannot reach persona API at {self.base_url} while {action}: {exc}",
                status_code=503,
            )


def _normalize_base_url(host: str, port: int) -> str:
    if host.startswith(("http://", "https://")):
        return host.rstrip("/")
    return f"http://{host}:{port}"


def _build_headers(api_key: Optional[str]) -> Dict[str, str]:
    if not api_key:
        return {}
    return {"Authorization": f"Bearer {api_key}"}
