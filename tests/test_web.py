import re

import pytest
from fastapi.testclient import TestClient

import support_router.api as api


def test_missing_web_build_does_not_break_api(monkeypatch, tmp_path):
    monkeypatch.setattr(api, "WEB_APP", tmp_path)
    with TestClient(api.app) as client:
        response = client.get(f"{api.BASE_PATH}/")
        assert response.status_code == 503
        assert "npm run build" in response.json()["detail"]
        assert client.get(f"{api.BASE_PATH}/health").json() == {"status": "ok"}
        assert client.get(f"{api.BASE_PATH}/docs").status_code == 200


@pytest.mark.skipif(not (api.WEB_APP / "index.html").is_file(), reason="Web interface not built")
def test_built_interface_and_assets_are_served_without_loading_model(monkeypatch):
    def unexpected_model_load():
        pytest.fail("Serving the interface must not initialize the classifier")

    monkeypatch.setattr(api, "get_router", unexpected_model_load)
    with TestClient(api.app) as client:
        response = client.get(f"{api.BASE_PATH}/")
        assert response.status_code == 200
        assert 'id="root"' in response.text
        script = re.search(r'<script[^>]+src="([^"]+)"', response.text)
        assert script is not None
        assert script.group(1).startswith(f"{api.BASE_PATH}/assets/")
        asset = client.get(script.group(1))
        assert asset.status_code == 200
        assert "javascript" in asset.headers["content-type"]
        assert client.get(f"{api.BASE_PATH}/assets/missing.js").status_code == 404


def test_api_prefix_redirects_and_documentation():
    assert api.BASE_PATH == "/support-router"
    with TestClient(api.app) as client:
        redirect = client.get("/", follow_redirects=False)
        assert redirect.status_code == 307
        assert redirect.headers["location"] == f"{api.BASE_PATH}/"
        short_path = client.get(api.BASE_PATH, follow_redirects=False)
        assert short_path.status_code == 307
        assert short_path.headers["location"].endswith(f"{api.BASE_PATH}/")
        docs = client.get(f"{api.BASE_PATH}/docs")
        assert docs.status_code == 200
        assert f"{api.BASE_PATH}/openapi.json" in docs.text
        assert client.get(f"{api.BASE_PATH}/redoc").status_code == 200
        assert client.get(f"{api.BASE_PATH}/docs/oauth2-redirect").status_code == 200
        schema = client.get(f"{api.BASE_PATH}/openapi.json").json()
        assert set(schema["paths"]) == {"/support-router/health", "/support-router/predict"}
        for old_path in ("/health", "/docs", "/redoc", "/openapi.json", "/docs/oauth2-redirect"):
            assert client.get(old_path).status_code == 404
        assert client.post("/predict", json={"text": "My card was stolen"}).status_code == 404
