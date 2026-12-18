# Survey viewer examples

Run these commands from the repository root with Python 3.12. Create and activate a virtual environment first.

```sh
python -m pip install -r examples/requirements.txt
python examples/checks.py
python examples/api.py
```

Open [the viewer](http://127.0.0.1:8137/?api=local#viewer) in two browser profiles. Pick a station on the plan, drag the panorama and press **Save view**. Within four seconds the second visible client should show the same camera and thumbnail. The [React component](../src/field.jsx) keeps the desktop and phone panels in sync as you drag.

The server listens on the loopback interface. One process holds the last three saved views in memory. Each save or reset increments the revision. Restarting clears the history. This example is for local use. The [public site](https://pouria-khosravi.github.io/#viewer) uses browser state and BroadcastChannel between tabs.

## API

The [interactive API docs](http://127.0.0.1:8137/docs) show the request and response types.

| Route | What it does |
| --- | --- |
| `POST /api/views` | Accepts a camera such as `{"station":2,"yaw":29,"pitch":10}`. Stations A through D use numbers 1 through 4. Angles are in degrees. |
| `GET /api/views?after=0` | Returns the revision and the latest views. An unchanged revision returns HTTP 204. |
| `DELETE /api/views` | Clears all saved views in this local session. |
| [`GET /api/ground?x=0&y=0&z=0`](http://127.0.0.1:8137/api/ground?x=0&y=0&z=0) | Looks up 16 nearby ground points. Inputs, median elevation and the farthest neighbour distance use local metres. |

Open [the field survey](http://127.0.0.1:8137/?api=local#terrain) and move the section along the curb. [The browser](../assets/section.js) queries both sides of the break in grade. In local API mode it also sends the asphalt probe to [SciPy](api.py). Select the FastAPI example under Technical skills to see the returned elevation.

The survey file packs four signed 16-bit integers per point in a local frame. The first three are millimetres and the fourth is a class ID. Each column uses delta encoding, with the low bytes followed by the high bytes. The browser and Python both decompress the file, undo the deltas and exclude tree points from the ground index.

## Feature matching and checks

[The OpenCV script](matches.py) projects two views from one synthetic panorama, finds ORB descriptors, filters candidate matches using the two nearest distances and estimates a homography using RANSAC. The checked-in results use OpenCV 5.1.0. Other builds can produce different matches.

To regenerate the two WebP views and `assets/labs/matches.json`, run `python examples/matches.py`. This replaces those three files.

[The checks](checks.py) verify the shipped sample. They compare 34 k-d tree queries with an exhaustive search, measure the four saved masks, test reprojection errors for all 16 fits and check that invalid camera poses are rejected.
