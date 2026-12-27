"""Async Elasticsearch client with strict owner-scoped full-text search."""

from __future__ import annotations

import logging
from typing import Any
from uuid import UUID

from elasticsearch import AsyncElasticsearch

from app.core.config import get_settings

logger = logging.getLogger(__name__)

_es_client: AsyncElasticsearch | None = None


def init_elasticsearch() -> AsyncElasticsearch:
    """Initialize global async Elasticsearch client (with optional mTLS certificates)."""
    global _es_client
    if _es_client is None:
        settings = get_settings()
        tls_kwargs: dict[str, Any] = {}
        if settings.MTLS_ENABLED:
            if settings.MTLS_CA_CERT_PATH:
                tls_kwargs["ca_certs"] = settings.MTLS_CA_CERT_PATH
            if settings.MTLS_CLIENT_CERT_PATH and settings.MTLS_CLIENT_KEY_PATH:
                tls_kwargs["client_cert"] = settings.MTLS_CLIENT_CERT_PATH
                tls_kwargs["client_key"] = settings.MTLS_CLIENT_KEY_PATH
        _es_client = AsyncElasticsearch(
            hosts=[settings.ELASTICSEARCH_URL],
            basic_auth=(
                settings.ELASTICSEARCH_USERNAME,
                settings.ELASTICSEARCH_PASSWORD.get_secret_value(),
            ),
            verify_certs=settings.ELASTICSEARCH_VERIFY_CERTS,
            request_timeout=5,
            **tls_kwargs,
        )
    return _es_client


async def close_elasticsearch() -> None:
    """Close Elasticsearch client connection."""
    global _es_client
    if _es_client is not None:
        await _es_client.close()
        _es_client = None


def get_es_client() -> AsyncElasticsearch:
    """Return active Elasticsearch client."""
    return init_elasticsearch()


def _index_name(entity: str) -> str:
    prefix = get_settings().ELASTICSEARCH_INDEX_PREFIX
    return f"{prefix}_{entity}"


async def ping_elasticsearch() -> bool:
    """Check Elasticsearch cluster connectivity safely."""
    try:
        return bool(await get_es_client().ping())
    except Exception:
        return False


async def ensure_es_indexes() -> None:
    """Create Elasticsearch indexes with explicit mappings if absent."""
    client = get_es_client()
    mappings: dict[str, dict[str, Any]] = {
        _index_name("properties"): {
            "mappings": {
                "properties": {
                    "property_id": {"type": "keyword"},
                    "owner_id": {"type": "keyword"},
                    "name": {"type": "text"},
                    "area": {"type": "text", "fields": {"raw": {"type": "keyword"}}},
                    "city": {"type": "text", "fields": {"raw": {"type": "keyword"}}},
                    "state": {"type": "text"},
                    "pincode": {"type": "keyword"},
                    "address_line": {"type": "text"},
                    "gender_type": {"type": "keyword"},
                    "amenities": {"type": "keyword"},
                    "is_active": {"type": "boolean"},
                }
            }
        },
        _index_name("complaints"): {
            "mappings": {
                "properties": {
                    "complaint_id": {"type": "keyword"},
                    "owner_id": {"type": "keyword"},
                    "property_id": {"type": "keyword"},
                    "room_id": {"type": "keyword"},
                    "room_number": {"type": "keyword"},
                    "category": {"type": "keyword"},
                    "priority": {"type": "keyword"},
                    "status": {"type": "keyword"},
                    "title": {"type": "text"},
                    "description": {"type": "text"},
                }
            }
        },
    }
    for index, body in mappings.items():
        try:
            exists = await client.indices.exists(index=index)
            if not exists:
                await client.indices.create(index=index, body=body)
        except Exception:
            logger.warning("Elasticsearch index check/create skipped for index=%s", index)


async def index_property_doc(doc: dict[str, Any]) -> None:
    """Upsert a property document in Elasticsearch."""
    try:
        await get_es_client().index(
            index=_index_name("properties"),
            id=str(doc["property_id"]),
            document=doc,
        )
    except Exception:
        logger.debug("Elasticsearch property indexing skipped for id=%s", doc.get("property_id"))


async def index_complaint_doc(doc: dict[str, Any]) -> None:
    """Upsert a complaint document in Elasticsearch."""
    try:
        await get_es_client().index(
            index=_index_name("complaints"),
            id=str(doc["complaint_id"]),
            document=doc,
        )
    except Exception:
        logger.debug("Elasticsearch complaint indexing skipped for id=%s", doc.get("complaint_id"))


def _build_property_search_should(query: str) -> list[dict[str, Any]]:
    clean = query.strip()[:200]
    if not clean:
        return []
    return [
        {
            "multi_match": {
                "query": clean,
                "fields": ["name^3", "area^2", "city^2", "state", "pincode^2", "address_line", "amenities"],
                "fuzziness": "2",
                "prefix_length": 1,
            }
        },
        {
            "multi_match": {
                "query": clean,
                "fields": ["name^3", "area^2", "city^2", "address_line"],
                "type": "phrase_prefix",
            }
        },
    ]


async def search_owner_properties(
    *,
    owner_id: UUID,
    query: str,
    area: str | None = None,
    city: str | None = None,
    limit: int = 20,
) -> list[str]:
    """Search property IDs scoped strictly to owner_id."""
    filters: list[dict[str, Any]] = [{"term": {"owner_id": str(owner_id)}}]
    if area:
        filters.append({"term": {"area.raw": area}})
    if city:
        filters.append({"term": {"city.raw": city}})

    should = _build_property_search_should(query)
    bool_query: dict[str, Any] = {"filter": filters}
    if should:
        bool_query["should"] = should
        bool_query["minimum_should_match"] = 1

    try:
        resp = await get_es_client().search(
            index=_index_name("properties"),
            body={
                "size": min(limit, 100),
                "_source": ["property_id"],
                "query": {"bool": bool_query},
            },
        )
        return [hit["_source"]["property_id"] for hit in resp["hits"]["hits"]]
    except Exception:
        logger.debug("Elasticsearch property search unavailable; falling back to SQL")
        return []


async def search_public_properties(
    *,
    query: str,
    gender_type: str | None = None,
    limit: int = 50,
) -> list[str]:
    """Fuzzy full-text discovery search across active PG properties."""
    filters: list[dict[str, Any]] = [{"term": {"is_active": True}}]
    if gender_type:
        filters.append({"term": {"gender_type": gender_type}})

    should = _build_property_search_should(query)
    bool_query: dict[str, Any] = {"filter": filters}
    if should:
        bool_query["should"] = should
        bool_query["minimum_should_match"] = 1

    try:
        resp = await get_es_client().search(
            index=_index_name("properties"),
            body={
                "size": min(limit, 100),
                "_source": ["property_id"],
                "query": {"bool": bool_query},
            },
        )
        return [hit["_source"]["property_id"] for hit in resp["hits"]["hits"]]
    except Exception:
        logger.debug("Elasticsearch public discovery unavailable; falling back to fuzzy SQL")
        return []


async def search_owner_complaints(
    *,
    owner_id: UUID,
    query: str,
    property_id: UUID | None = None,
    status: str | None = None,
    limit: int = 20,
) -> list[str]:
    """Search complaint IDs scoped strictly to owner_id."""
    filters: list[dict[str, Any]] = [{"term": {"owner_id": str(owner_id)}}]
    if property_id:
        filters.append({"term": {"property_id": str(property_id)}})
    if status:
        filters.append({"term": {"status": status}})

    must: list[dict[str, Any]] = []
    if query.strip():
        must.append(
            {
                "multi_match": {
                    "query": query.strip()[:200],
                    "fields": ["title^3", "description", "category", "room_number"],
                    "fuzziness": "AUTO",
                }
            }
        )

    try:
        resp = await get_es_client().search(
            index=_index_name("complaints"),
            body={
                "size": min(limit, 100),
                "_source": ["complaint_id"],
                "query": {"bool": {"must": must, "filter": filters}},
            },
        )
        return [hit["_source"]["complaint_id"] for hit in resp["hits"]["hits"]]
    except Exception:
        logger.debug("Elasticsearch complaint search unavailable; falling back to SQL")
        return []
