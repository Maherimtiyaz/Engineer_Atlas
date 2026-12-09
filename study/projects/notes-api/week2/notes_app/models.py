"""models.py — what a note looks like (the shapes the API accepts)."""
from pydantic import BaseModel, Field


class Note(BaseModel):
    title: str = Field(min_length=1, max_length=100)   # empty or too long -> 422
    body: str = Field(default="", max_length=5000)
