"""main.py — builds the app and plugs in the routes. Nothing else lives here."""
from fastapi import FastAPI

from .routes import router

app = FastAPI(title="Notes API")
app.include_router(router)
