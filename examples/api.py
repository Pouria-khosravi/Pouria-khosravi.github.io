"""Local companion to the static portfolio. Run python examples/api.py."""
from collections import deque
from functools import lru_cache
import gzip
from pathlib import Path

from fastapi import FastAPI, Query, Response
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
import numpy as np
from pydantic import BaseModel, Field
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[1]
app = FastAPI(title="Survey viewer examples")
views = deque(maxlen=3)
revision = 0


class View(BaseModel):
    station: int = Field(ge=1, le=4)
    yaw: float = Field(ge=0, lt=360)
    pitch: float = Field(ge=-70, le=70)


def snapshot():
    return {"revision": revision, "views": list(views)}


def record(view):
    global revision
    views.appendleft(view)
    revision += 1
    return snapshot()


@app.post("/api/views")
async def save(view: View):
    return record(view)


@app.get("/api/views")
async def changes(after: int = -1):
    if after == revision:
        return Response(status_code=204)
    return snapshot()


@app.delete("/api/views")
async def reset():
    global revision
    views.clear()
    revision += 1
    return snapshot()


@lru_cache(maxsize=1)
def surface():
    """Unpack the same local survey sample used by the browser."""
    packed = (ROOT / "assets/labs/terrain.pack").read_bytes()
    b = np.frombuffer(gzip.decompress(packed), dtype=np.uint8).reshape(4, 2, -1)
    deltas = b[:, 0].astype(np.uint16) + b[:, 1].astype(np.uint16) * 256
    points = np.cumsum(deltas, axis=1, dtype=np.uint16).view(np.int16).T
    # Asphalt, curb and planting bed. Coordinates are expressed here in metres.
    ground = points[points[:, 3] < 3, :3].astype(float) / 1000
    return ground, cKDTree(ground)


@app.get("/api/ground")
def ground_at(x: float = Query(ge=-20, le=20),
              y: float = Query(ge=-20, le=20),
              z: float = Query(ge=-2, le=20)):
    ground, tree = surface()
    probe = np.array([x, y, z])
    distance, index = tree.query(probe, k=16)
    near = ground[index]
    return {
        "count": len(near),
        "height_m": float(np.median(near[:, 2])),
        "radius_m": round(float(distance[-1]), 6),
    }


@app.get("/", include_in_schema=False)
async def page():
    return FileResponse(ROOT / "index.html")


@app.get("/Pouria-Khosravi-CV.pdf", include_in_schema=False)
async def public_resume():
    return FileResponse(ROOT / "Pouria-Khosravi-CV.pdf")


app.mount("/assets", StaticFiles(directory=ROOT / "assets"), name="assets")

if __name__ == "__main__":
    import uvicorn
    print("Open http://127.0.0.1:8137/?api=local#viewer")
    uvicorn.run(app, host="127.0.0.1", port=8137, access_log=False)
