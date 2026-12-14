import pytest

from support_router.core import ARTIFACTS, Router


@pytest.mark.skipif(not (ARTIFACTS / "tfidf.joblib").exists(), reason="Release not downloaded")
def test_release_baseline_can_route_a_real_request():
    result = Router(model="tfidf").predict("My card was stolen. How can I block it?")
    assert result["intent"] == "lost_or_stolen_card"
    assert result["queue"] == "security"
    assert result["confidence"] >= 0.38
