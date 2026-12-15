"""Minimal FastAPI entry point for local development."""

import os

import uvicorn
from fastapi import FastAPI
from features.auth.api import router as auth_router


app = FastAPI(title="StudySpace API", version="0.1.0")
app.include_router(auth_router)


if os.getenv("KHOA_BOOKING_MONGO_URI"):
    from features.bookings.api import router
    app.include_router(router)


@app.get("/api/v1/health", tags=["health"])
async def health_check() -> dict[str, str]:
    return {"status": "ok"}


if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
