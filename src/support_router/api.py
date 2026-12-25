from functools import lru_cache
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

from .core import Router

app = FastAPI(title="Support Router", version="0.1.0")
WEB_APP = Path(__file__).parent / "web" / "app"
app.mount("/assets", StaticFiles(directory=WEB_APP / "assets", check_dir=False), name="assets")


class Ticket(BaseModel):
    text: str = Field(min_length=3, max_length=4000)

    @field_validator("text")
    @classmethod
    def reject_blank(cls, value):
        if not value.strip():
            raise ValueError("Enter a non-empty English support request")
        return value.strip()


@lru_cache
def get_router():
    return Router()


@app.get("/", include_in_schema=False)
def index():
    if not (WEB_APP / "index.html").is_file():
        raise HTTPException(503, "Build the web interface: cd frontend && npm ci && npm run build")
    return FileResponse(WEB_APP / "index.html", headers={"Cache-Control": "no-cache"})


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/predict")
def predict(ticket: Ticket):
    try:
        return get_router().predict(ticket.text)
    except FileNotFoundError as error:
        raise HTTPException(503, "Download artifacts or run training first") from error
