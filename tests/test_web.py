import re

import pytest
from fastapi.testclient import TestClient

import support_router.api as api


def test_missing_web_build_does_not_break_api(monkeypatch, tmp_path):
    monkeypatch.setattr(api, "WEB_APP", tmp_path)
    with TestClient(api.app) as client:
        response = client.get("/")
        assert response.status_code == 503
        assert "npm run build" in response.json()["detail"]
        assert client.get("/health").json() == {"status": "ok"}
        assert client.get("/docs").status_code == 200


@pytest.mark.skipif(not (api.WEB_APP / "index.html").is_file(), reason="Web interface not built")
def test_built_interface_and_assets_are_served_without_loading_model(monkeypatch):
    def unexpected_model_load():
        pytest.fail("Serving the interface must not initialize the classifier")

    monkeypatch.setattr(api, "get_router", unexpected_model_load)
    with TestClient(api.app) as client:
        response = client.get("/")
        assert response.status_code == 200
        assert 'id="root"' in response.text
        script = re.search(r'<script[^>]+src="([^"]+)"', response.text)
        assert script is not None
        asset = client.get(script.group(1))
        assert asset.status_code == 200
        assert "javascript" in asset.headers["content-type"]
        assert client.get("/assets/missing.js").status_code == 404
