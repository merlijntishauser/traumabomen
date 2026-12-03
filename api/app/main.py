import logging
import re
from collections.abc import Awaitable, Callable, Iterable
from urllib.parse import urlsplit

import sentry_sdk
from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse

from app.config import Settings, get_settings
from app.rate_limiter import PROXY_SECRET_HEADER
from app.routers.admin_feedback import router as admin_feedback_router
from app.routers.admin_stats import router as admin_stats_router
from app.routers.admin_users import router as admin_users_router
from app.routers.auth import router as auth_router
from app.routers.classifications import router as classifications_router
from app.routers.events import router as events_router
from app.routers.faq import admin_router as admin_faq_router
from app.routers.faq import router as faq_router
from app.routers.features import admin_router as admin_features_router
from app.routers.features import router as features_router
from app.routers.feedback import router as feedback_router
from app.routers.guest import router as guest_router
from app.routers.guest_links import router as guest_links_router
from app.routers.journal import router as journal_router
from app.routers.key_ring import router as key_ring_router
from app.routers.life_events import router as life_events_router
from app.routers.patterns import router as patterns_router
from app.routers.persons import router as persons_router
from app.routers.relationships import router as relationships_router
from app.routers.shares import auth_router as shares_auth_router
from app.routers.shares import router as shares_router
from app.routers.sharing_keys import router as sharing_keys_router
from app.routers.sibling_groups import router as sibling_groups_router
from app.routers.sync import router as sync_router
from app.routers.trees import router as trees_router
from app.routers.turning_points import router as turning_points_router
from app.routers.waitlist import router as waitlist_router


def _filter_encrypted_keys(d: dict) -> None:
    """Replace values of any key containing 'encrypted' with '[filtered]'."""
    for key in list(d.keys()):
        if "encrypted" in key.lower():
            d[key] = "[filtered]"


def _scrub_encrypted_fields(obj) -> None:
    """Recursively strip any key containing 'encrypted' from dicts/lists."""
    if isinstance(obj, dict):
        _filter_encrypted_keys(obj)
        children: Iterable = obj.values()
    elif isinstance(obj, list):
        children = obj
    else:
        return
    for child in children:
        _scrub_encrypted_fields(child)


def _strip_proxy_secret(event):
    """Drop the proxy shared secret header from an event's request headers."""
    headers = event.get("request", {}).get("headers")
    if isinstance(headers, dict):
        for name in [k for k in headers if str(k).lower() == PROXY_SECRET_HEADER]:
            del headers[name]


_GUEST_PREFIX = "/guest/"


def _is_guest_event(event) -> bool:
    """True when the event belongs to a request for a /guest/ path."""
    request = event.get("request")
    url = request.get("url") if isinstance(request, dict) else None
    path = urlsplit(url).path if isinstance(url, str) else ""
    transaction = event.get("transaction")
    if not path and isinstance(transaction, str):
        path = transaction
    return path.startswith(_GUEST_PREFIX)


def _scrub_guest_event(event) -> None:
    """Remove everything that could identify a guest: headers, env, user, client IP."""
    request = event.get("request")
    if isinstance(request, dict):
        request.pop("headers", None)
        request.pop("env", None)
        request.pop("cookies", None)
    event.pop("user", None)
    event.pop("client_ip", None)
    contexts = event.get("contexts")
    if isinstance(contexts, dict):
        contexts.pop("client", None)


def _strip_encrypted_data(event, hint):
    """Remove encrypted_data, the proxy secret and any guest trace from a Sentry event."""
    request_data = event.get("request", {}).get("data")
    _scrub_encrypted_fields(request_data)
    _strip_proxy_secret(event)
    if _is_guest_event(event):
        _scrub_guest_event(event)
    return event


def _strip_transaction(event, hint):
    """before_send_transaction: transactions carry request headers too."""
    return _strip_encrypted_data(event, hint)


_settings = get_settings()


def _init_sentry(settings: Settings) -> None:
    """Initialise Sentry when a DSN is configured (production only)."""
    if not settings.SENTRY_DSN:
        return
    sentry_sdk.init(
        dsn=settings.SENTRY_DSN,
        environment=settings.SENTRY_ENVIRONMENT,
        release=settings.SENTRY_RELEASE,
        traces_sample_rate=0.1,
        # Collect nothing about the user or the request: the SDK still records
        # request bodies and local variables without PII on, and in the auth
        # handlers both hold the password.
        send_default_pii=False,
        max_request_body_size="never",
        include_local_variables=False,
        before_send=_strip_encrypted_data,
        before_send_transaction=_strip_transaction,
    )


_init_sentry(_settings)


class _HealthCheckLogFilter(logging.Filter):
    """Drop uvicorn access-log records the log must not hold.

    The container healthcheck polls /health every few seconds, which would
    otherwise flood the access log; /guest/ requests must leave no trace of the
    guest's address. uvicorn.access records carry the request as
    args = (client_addr, method, path, http_version, status_code).
    """

    def filter(self, record: logging.LogRecord) -> bool:
        args = record.args
        if not (isinstance(args, tuple) and len(args) >= 3):
            return True
        path = str(args[2])
        return not (path == "/health" or path.startswith(_GUEST_PREFIX))


logging.getLogger("uvicorn.access").addFilter(_HealthCheckLogFilter())

app = FastAPI(
    title="Traumabomen API",
    # Interactive docs / schema disabled in production (ENABLE_DOCS=false).
    docs_url="/docs" if _settings.ENABLE_DOCS else None,
    redoc_url="/redoc" if _settings.ENABLE_DOCS else None,
    openapi_url="/openapi.json" if _settings.ENABLE_DOCS else None,
)

_NO_STORE_PATH = re.compile(r"^/guest/|^/trees/[^/]+/guest-links(/|$)")


def _is_no_store_path(path: str) -> bool:
    """Guest and guest-link responses must never be cached, errors included."""
    return _NO_STORE_PATH.match(path) is not None


@app.middleware("http")
async def _no_store_guest_responses(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    # Set here rather than per route: FastAPI drops headers set on an injected
    # Response when the route raises HTTPException.
    response = await call_next(request)
    if _is_no_store_path(request.url.path):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(Exception)
async def _no_store_server_error(request: Request, exc: Exception) -> Response:
    """ServerErrorMiddleware sits outside the http middleware above, so an
    unhandled error on a guest path would miss its no-store header. Starlette
    still re-raises the error after this handler, so logging is unchanged."""
    response = PlainTextResponse("Internal Server Error", status_code=500)
    if _is_no_store_path(request.url.path):
        response.headers["Cache-Control"] = "no-store"
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in _settings.CORS_ORIGINS.split(",") if o.strip()],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(admin_features_router)
app.include_router(admin_feedback_router)
app.include_router(admin_stats_router)
app.include_router(admin_users_router)
app.include_router(auth_router)
app.include_router(key_ring_router)
app.include_router(sharing_keys_router)
app.include_router(shares_auth_router)
app.include_router(shares_router)
app.include_router(trees_router)
app.include_router(persons_router)
app.include_router(relationships_router)
app.include_router(events_router)
app.include_router(faq_router)
app.include_router(admin_faq_router)
app.include_router(features_router)
app.include_router(feedback_router)
app.include_router(guest_router)
app.include_router(guest_links_router)
app.include_router(journal_router)
app.include_router(life_events_router)
app.include_router(classifications_router)
app.include_router(patterns_router)
app.include_router(sync_router)
app.include_router(turning_points_router)
app.include_router(sibling_groups_router)
app.include_router(waitlist_router)

if _settings.ENABLE_TEST_RESET:  # pragma: no branch - tests always run with the test routes
    from app.routers.testing import router as testing_router

    app.include_router(testing_router)


@app.get("/health")
async def health():
    return {"status": "ok"}
