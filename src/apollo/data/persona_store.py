"""Adapt Sophia's persona interface to Apollo's UI presentation model."""

from typing import List, Optional

from apollo.client.persona_client import PersonaClient
from apollo.config.settings import SophiaConfig
from apollo.data.models import PersonaEntry
from apollo.sdk import ServiceResponse


class PersonaApiError(Exception):
    """An entry operation could not be completed through Sophia."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


def _require_response(response: ServiceResponse) -> object:
    if not response.success:
        raise PersonaApiError(
            response.error or "Persona capability unavailable",
            status_code=response.status_code or 503,
        )
    return response.data


def _entry(data: dict) -> PersonaEntry:
    return PersonaEntry.model_validate({**data, "id": data["entry_id"]})


class PersonaDiaryStore:
    """Provide persona presentation data via Sophia's API."""

    def __init__(self, config: SophiaConfig) -> None:
        self.client = PersonaClient(config)

    def create_entry(self, entry: PersonaEntry) -> PersonaEntry:
        response = self.client.create_entry(
            content=entry.content,
            entry_type=entry.entry_type,
            summary=entry.summary,
            sentiment=entry.sentiment,
            confidence=entry.confidence,
            process=entry.related_process_ids,
            goal=entry.related_goal_ids,
            emotion=entry.emotion_tags,
            metadata=entry.metadata,
        )
        result = _require_response(response)
        if not isinstance(result, dict):
            raise PersonaApiError("Unexpected response to persona entry creation")
        return PersonaEntry.model_validate(
            {
                **entry.model_dump(),
                "id": result["entry_id"],
                "timestamp": result["timestamp"],
            }
        )

    def list_entries(
        self,
        *,
        entry_type: Optional[str] = None,
        sentiment: Optional[str] = None,
        related_process_id: Optional[str] = None,
        related_goal_id: Optional[str] = None,
        limit: int = 100,
        offset: int = 0,
    ) -> List[PersonaEntry]:
        entries: List[PersonaEntry] = []
        while len(entries) < limit:
            page_limit = min(limit - len(entries), 150)
            result = _require_response(
                self.client.list_entries(
                    entry_type=entry_type,
                    sentiment=sentiment,
                    related_process_id=related_process_id,
                    related_goal_id=related_goal_id,
                    limit=page_limit,
                    offset=offset + len(entries),
                )
            )
            if not isinstance(result, dict) or not isinstance(
                result.get("entries"), list
            ):
                raise PersonaApiError("Unexpected response to persona entry listing")
            page = result["entries"]
            entries.extend(_entry(item) for item in page)
            if len(page) < page_limit:
                break
        return entries[:limit]

    def get_entry(self, entry_id: str) -> Optional[PersonaEntry]:
        result = _require_response(self.client.get_entry(entry_id))
        if result is None:
            return None
        if not isinstance(result, dict):
            raise PersonaApiError("Unexpected response to persona entry retrieval")
        return _entry(result)
