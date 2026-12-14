import shutil

import pytest
from fastapi.testclient import TestClient

from app.forms.store import DEFAULT_DIR, OverlayStore
from app.main import create_app


@pytest.fixture
def overlays_dir(tmp_path):
    d = tmp_path / "overlays"
    shutil.copytree(DEFAULT_DIR, d)
    return d


@pytest.fixture
def store(overlays_dir):
    return OverlayStore(overlays_dir)


@pytest.fixture
def client(overlays_dir):
    return TestClient(create_app(overlays_dir))
