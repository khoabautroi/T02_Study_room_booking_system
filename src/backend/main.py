"""StudySpace API entry point."""

from pathlib import Path

import uvicorn
from fastapi import FastAPI
from features.auth.api import router as auth_router
from features.bookings.api import router as booking_router
from features.rooms.catalogue import router as catalogue_router
from features.rooms.api import router as rooms_router
from features.rooms.maintenance import router as maintenance_router


app = FastAPI(title="StudySpace API", version="0.1.0")
app.include_router(auth_router)
app.include_router(booking_router)
app.include_router(rooms_router)
app.include_router(catalogue_router)
app.include_router(maintenance_router)


@app.get("/api/v1/health", tags=["health"])
async def health_check() -> dict[str, str]:
    return {"status": "ok"}


if __name__ == "__main__":
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8000,
        reload=True,
        env_file=Path(__file__).with_name(".env"),
    )
