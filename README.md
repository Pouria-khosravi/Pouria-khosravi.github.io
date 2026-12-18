# Pouria Khosravi

[Personal website](https://pouria-khosravi.github.io/) · [Public CV](https://pouria-khosravi.github.io/Pouria-Khosravi-CV.pdf)

A static GitHub Pages site about my work in civil engineering, geomatics and computer vision. The page uses locally hosted fonts and plain HTML, CSS and JavaScript. No build step is required.

## Local preview

Run `python -m http.server 8000 --bind 127.0.0.1` from the repository root and open [the local page](http://127.0.0.1:8000/). Use HTTP so that the browser can load the JavaScript module and scan.

## Bridge visualization

The data and reference annotations come from [Real 3D point clouds of bridges](https://zenodo.org/records/18738225) (SemanticBridge) by Maximilian Kellner, Mariana Ferrandon Cervantes, Yuandong Pan, Ruodan Lu, Ioannis Brilakis and Alexander Reiterer, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The example is an independent visualization of their annotated dataset.

The source is `train/bridge_8_cb_faro.ply` in the terrestrial laser scanning archive `tls_dataset.zip`. I aligned the long axis of the bridge, omitted unlabelled returns, sampled each class on a voxel grid and kept 269,158 of 7,664,066 surveyed points. The packed file stores centimeter coordinates, luminance calculated from the scan colors and the original class IDs. The two still views and link preview use the same scan.

The [WebGL renderer](assets/cloud.js) reveals the labels along the bridge axis. The legend groups the superstructure and road surface as the deck, and the abutments and piers as supports. The other classes are railings, vegetation and ground. The visualization uses the [dataset labels](https://github.com/mvg-inatech/3d_bridge_segmentation#real-data). No inference runs on the bridge.

Drag the bridge or use the arrow keys to rotate it. Pause the animation or move the slider to compare the two states. Reduced motion starts on the fully segmented view. Without WebGL, the comparison uses two fixed projections. With JavaScript disabled, the segmented view and all CV and project text remain available.

To rebuild the packed asset from the original PLY with Python and NumPy, run

```sh
python tools/prepare_bridge.py /path/to/bridge_8_cb_faro.ply
```

## Point cloud processing and Scan-to-BIM

The two office views and the [IFC4 model](assets/data/simulated-office.ifc) come from my public [Scan-to-BIM example](https://github.com/Pouria-khosravi/scan-to-bim). Both views use the same camera. The scan is a sample of the simulated points with the ceiling removed for visibility. The wall model shows the positions of the reconstructed doors and windows.

The example uses a simulated office with 9,704,295 points from ten stations. The reconstruction found 9 of 9 walls, 5 doors and 13 windows. Two windows were obscured by cabinets. These results apply to the simulation. The downloadable IFC uses a relative filename and omits the optional change action in the owner history.

## Survey imagery and computer vision

- The orthophoto tiles are the public `manholes-cluster.png` and `manholes-pair.png` examples from [Geo Object Detection](https://huggingface.co/spaces/P-khosravi/geo-object-detection). The site displays simplified contours of the masks predicted by the ONNX demo at a minimum confidence of 0.30. The threshold control filters these saved predictions. The [model card](https://huggingface.co/P-khosravi/manhole-detection-yolo26) describes the training run and the comparison of object scales.
- The window photograph and the two highest-ranked renderings are the public transom and shutter query and front views of types 3106 and 3061 from [Revit Family Manager](https://huggingface.co/spaces/P-khosravi/revit-family-manager) with its default weights.

## Typography

[Newsreader](https://github.com/productiontype/Newsreader) and [Source Sans 3](https://github.com/adobe-fonts/source-sans) are served locally as Latin variable WOFF2 files from Fontsource. The [Newsreader license](assets/fonts/newsreader-OFL.txt) and [Source Sans license](assets/fonts/source-sans-3-OFL.txt) are included.
