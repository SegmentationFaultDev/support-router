from functools import lru_cache

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field, field_validator

from .core import Router

app = FastAPI(title="Support Router", version="0.1.0")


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


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/predict")
def predict(ticket: Ticket):
    try:
        return get_router().predict(ticket.text)
    except FileNotFoundError as error:
        raise HTTPException(503, "Download artifacts or run training first") from error
