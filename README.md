# Pouria Khosravi

[Website](https://pouria-khosravi.github.io/) · [Public CV](https://pouria-khosravi.github.io/Pouria-Khosravi-CV.pdf) · [Runnable examples](examples/)

My civil engineering portfolio. The figures let readers inspect the measurements behind a Revit surface, follow an observation around a tunnel lining and compare a laser scan with an IFC model.

## Local preview

Run `python -m http.server 8000 --bind 127.0.0.1` from this directory and open [the page](http://127.0.0.1:8000/). The site includes its fonts, models and compiled JavaScript. GitHub Pages serves static files. No API key, account or inference server is needed.

- [index.html](index.html) contains the CV text, figures, captions and code excerpts.
- [portfolio.js](assets/portfolio.js) loads the interactive figures as they approach the viewport. [scans.js](assets/scans.js) draws the point clouds and Revit geometry on demand. The figures include still views for browsers without WebGL.
- [field.jsx](src/field.jsx) shares one camera pose between two React views. [panorama.js](src/panorama.js) projects rays into a spherical image using WebGL or Canvas. Two tabs on the same origin exchange saved views through BroadcastChannel.
- [The Python examples](examples/) include a local FastAPI server for independent clients, the survey queries and an OpenCV matching experiment. The public page runs in the browser.

Run `npm test` to check the [browser k-d tree](tools/section.test.mjs) against an exhaustive search at all 34 curb probes. The tests also cover empty samples, coincident points and out-of-bounds queries.

After changing a file under `src/`, run `npm ci` and `npm run build` with a current Node.js LTS release. [The build script](tools/build.mjs) regenerates the two bundles and the [React](assets/field-license.txt) and [Three.js](assets/three-license.txt) license notices. HTML, CSS and other JavaScript modules need no build.

## Survey and model examples

### Ground profiles

[Inspect the curb](https://pouria-khosravi.github.io/#terrain) in a small field sample with asphalt, a planting bed and two trees. The excerpt uses a rotated local frame, millimetre precision and display colours assigned by surface. It contains no geographic coordinates or original scan imagery. The colours describe the geometry in this example. The indoor point classification work described alongside it is a separate project.

The two upper surfaces come from Revit Toposolids with 319 control points in total. Holding back a fifth of the spatial tiles from the height fit left 53,451 asphalt points and 31,358 planting-bed points to check against the exported triangles. The table reports absolute vertical differences on those filtered returns. The lower faces illustrate thickness. The numbers describe this crop only.

At each section the [browser k-d tree](assets/section.js) looks up 16 neighbours on each side of the break in grade. The section intersects both model surfaces with a vertical plane. Orange dots mark the queried points.

### Registration, tunnels and survey viewers

- The [feature matching example](https://pouria-khosravi.github.io/#opencv) uses two views with a shared optical centre from the simulated workshop. OpenCV finds ORB pairs, then estimates a homography at 16 RANSAC tolerances. The slider selects a saved fit. The shared centre makes a single rotation between views a suitable teaching case.
- The [tunnel figure](https://pouria-khosravi.github.io/#tunnel) uses the simulated 120 m lining and 29 observations from my [tunnel digital twin](https://github.com/Pouria-khosravi/tunnel-lining-twin). The unrolled map and the section refer to the same chainage and angle.
- The [360° walkthrough](https://pouria-khosravi.github.io/#viewer) uses four rendered panoramas and the floor plan of the same simulated workshop.

### Object detection and family search

The [building services examples](https://pouria-khosravi.github.io/#detection) use tight crops and saved instance masks. Each enclosing box comes from the extent of its mask. Select a fixture to see which pixels fall inside its box and outside its mask. The percentage in the overview is the fraction of box pixels inside the mask. It measures coverage, independent of detection confidence. The [orthophoto model](https://huggingface.co/spaces/P-khosravi/geo-object-detection) is a separate trained model.

The [family search figure](https://pouria-khosravi.github.io/#family-search) uses three query images and front views of 36 window types from my [Revit family search](https://huggingface.co/spaces/P-khosravi/revit-family-manager). The browser changes the relative weight of two precomputed image similarities from OpenCLIP and DINOv2. The full search also uses catalogue text and other viewing directions.

### Scan-to-BIM

The [workshop comparison](https://pouria-khosravi.github.io/#segmentation) aligns simulated returns from 19 scanner positions with the [original IFC4 reference](assets/data/workshop.ifczip). Unzip the file to open `Workshop.ifc` in an IFC viewer. Both illustrations use the same orthographic camera.

The second view isolates one opening. Measurements from horizontal and vertical slices supported a 1.80 m square fixed window in a 300 mm wall. I placed the family in Revit 2026 and exported the window and cut wall for comparison with the simulated returns. The [reconstruction repository](https://github.com/Pouria-khosravi/scan-to-bim) contains a separate example of recovering walls and openings from a scan.

## Education maps

I drew the Lecco and Kish maps from the [Mapzen Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/). I cropped, smoothed and contoured Skadi elevation tiles N45E009, N26E053 and N26E054, accessed 18 December 2026. They illustrate the areas around the two campuses.

[Terrain source credits](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) include the EU-DEM layers produced using Copernicus data and information funded by the European Union, global GMTED2010 and SRTM from the U.S. Geological Survey, and ETOPO1 from the U.S. National Oceanic and Atmospheric Administration.

## Bridge visualization

The data and reference annotations come from [Real 3D point clouds of bridges](https://zenodo.org/records/18738225) (SemanticBridge) by Maximilian Kellner, Mariana Ferrandon Cervantes, Yuandong Pan, Ruodan Lu, Ioannis Brilakis and Alexander Reiterer, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The example is an independent visualization of their annotated dataset.

The source is `train/bridge_8_cb_faro.ply` in the terrestrial laser scanning archive `tls_dataset.zip`. I aligned the long axis of the bridge, omitted unlabelled returns, sampled each class on a voxel grid and kept 269,158 of 7,664,066 surveyed points. The packed file stores centimeter coordinates, luminance calculated from the scan colors and the original class IDs. The two still views and link preview use the same scan.

The [WebGL renderer](assets/cloud.js) reveals the labels along the bridge axis. The legend groups the superstructure and road surface as the deck, and the abutments and piers as supports. The other classes are railings, vegetation and ground. The visualization uses the [dataset labels](https://github.com/mvg-inatech/3d_bridge_segmentation#real-data). No inference runs on the bridge.

Drag the bridge or use the arrow keys to rotate it. Pause the animation or move the slider to compare the two states. Reduced motion starts on the fully segmented view. Without WebGL, the comparison uses two fixed projections. With JavaScript disabled, the segmented view and all CV and project text remain available.

To rebuild the packed asset from the original PLY with Python and NumPy, run

```sh
python tools/prepare_bridge.py /path/to/bridge_8_cb_faro.ply
```

## Typography

[Newsreader](https://github.com/productiontype/Newsreader) and [Source Sans 3](https://github.com/adobe-fonts/source-sans) are served locally as Latin variable WOFF2 files from Fontsource. The [Newsreader license](assets/fonts/newsreader-OFL.txt) and [Source Sans license](assets/fonts/source-sans-3-OFL.txt) are included.
