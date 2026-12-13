import pytest
from fastapi.testclient import TestClient

from app.settings import Settings
from main import create_app

def pytest_collection_modifyitems(config, items):
    """EDITION (default free) selects which edition-specific tests run; the rest are skipped, never faked."""
    import os

    edition = os.environ.get("EDITION", "free") or "free"
    for item in items:
        if edition == "free" and item.get_closest_marker("full_only"):
            item.add_marker(pytest.mark.skip(reason="full edition only (parked in the free edition, see FUTURE.md)"))
        if edition == "full" and item.get_closest_marker("free_only"):
            item.add_marker(pytest.mark.skip(reason="free edition only"))


SA = "sched@p.iam.gserviceaccount.com"


def make_settings(**kw) -> Settings:
    base = dict(
        app_env="prod",
        college_domain="college.edu",
        cors_origins=["https://lib.college.edu"],
        scheduler_sa_email=SA,
        internal_audience="https://api",
    )
    base.update(kw)
    return Settings(**base)


@pytest.fixture
def settings() -> Settings:
    return make_settings()


@pytest.fixture
def client(settings) -> TestClient:
    return TestClient(create_app(settings))


@pytest.fixture
def dev_client() -> TestClient:
    return TestClient(create_app(make_settings(app_env="dev")))
