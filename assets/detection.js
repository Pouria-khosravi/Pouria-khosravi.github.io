// Scores and mask contours are precomputed from the public ONNX demo, at 0.30.
const plot = document.querySelector('#detections');
const cutoff = plot.querySelector('#cutoff');
const value = plot.querySelector('#cutoff-value');
const count = plot.querySelector('#results');
const masks = [...plot.querySelectorAll('[data-score]')];

function filterDetections() {
  let matches = 0;
  for (const mask of masks) {
    mask.hidden = Number(mask.dataset.score) < cutoff.valueAsNumber;
    if (!mask.hidden) matches++;
  }
  value.value = cutoff.valueAsNumber.toFixed(2);
  count.textContent = matches + (matches === 1 ? ' detection' : ' detections');
}

cutoff.addEventListener('input', filterDetections);
filterDetections();
plot.querySelector('.threshold').hidden = false;
