from functools import lru_cache
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

from .core import Router

ClassifierModel = Literal["bert", "tfidf"]
DEFAULT_MODEL: ClassifierModel = "bert"
MIN_TEXT_LENGTH = 3
MAX_TEXT_LENGTH = 4000
TEXT_PATTERN = r"^[\x20-\x7e\t\r\n\p{P}]*$"

BASE_PATH = "/support-router"
app = FastAPI(
    title="Support Router",
    version="0.1.0",
    docs_url=f"{BASE_PATH}/docs",
    redoc_url=f"{BASE_PATH}/redoc",
    openapi_url=f"{BASE_PATH}/openapi.json",
    swagger_ui_oauth2_redirect_url=f"{BASE_PATH}/docs/oauth2-redirect",
)
WEB_APP = Path(__file__).parent / "web" / "app"
app.mount(
    f"{BASE_PATH}/assets", StaticFiles(directory=WEB_APP / "assets", check_dir=False), name="assets"
)


class Ticket(BaseModel):
    text: str = Field(
        min_length=MIN_TEXT_LENGTH,
        max_length=MAX_TEXT_LENGTH,
        pattern=TEXT_PATTERN,
        description="English letters, ASCII digits, spaces, line breaks and punctuation",
    )
    model: ClassifierModel = Field(
        default=DEFAULT_MODEL,
        description="bert: MiniLM embeddings + logistic regression; tfidf: TF-IDF + logistic regression",
    )

    @field_validator("text")
    @classmethod
    def validate_text(cls, value):
        value = value.strip()
        if len(value) < MIN_TEXT_LENGTH:
            raise ValueError(
                f"Enter at least {MIN_TEXT_LENGTH} characters after trimming whitespace"
            )
        return value


@lru_cache
def get_router(model: ClassifierModel = DEFAULT_MODEL):
    return Router(model=model)


@app.get("/", include_in_schema=False)
def redirect_to_app():
    return RedirectResponse(f"{BASE_PATH}/")


@app.get(f"{BASE_PATH}/", include_in_schema=False)
def index():
    if not (WEB_APP / "index.html").is_file():
        raise HTTPException(503, "Build the web interface: cd frontend && npm ci && npm run build")
    return FileResponse(WEB_APP / "index.html", headers={"Cache-Control": "no-cache"})


@app.get(f"{BASE_PATH}/health")
def health():
    return {"status": "ok"}


@app.post(f"{BASE_PATH}/predict")
def predict(ticket: Ticket):
    try:
        return get_router(ticket.model).predict(ticket.text)
    except FileNotFoundError as error:
        raise HTTPException(503, "Download artifacts or run training first") from error
