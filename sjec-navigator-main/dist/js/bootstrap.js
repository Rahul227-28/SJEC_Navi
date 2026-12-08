const base = import.meta.env.BASE_URL;
const classicScripts = [
  'vendor/three.min.js',
  'vendor/OrbitControls.js',
  'vendor/qrcode.min.js',
<<<<<<< Updated upstream
  'data/sjec_outdoor.js?v=67',
  'data/sjec_voice.js?v=35',
  'data/sjec_campus.js?v=61',
  'js/graph.js?v=37',
  'js/outdoor.js?v=53',
  'js/app.js?v=65',
  'js/tracking.js?v=35',
=======
  'data/sjec_outdoor.js?v=36',
  'data/sjec_voice.js?v=34',
  'data/sjec_campus.js?v=41',
  'js/graph.js?v=41',
  'js/outdoor.js?v=38',
  'js/app.js?v=57',
  'js/tracking.js?v=36',
>>>>>>> Stashed changes
  'js/ar.js?v=33',
  'js/voice.js?v=35',
];

function loadClassicScript(path) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `${base}${path}`;
    script.async = false;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Unable to load ${path}`));
    document.head.appendChild(script);
  });
}

async function loadApplication() {
  for (const path of classicScripts) await loadClassicScript(path);
}

loadApplication().catch((error) => {
  console.error(error);
  const mapError = document.getElementById('maperr');
  if (mapError) {
    mapError.hidden = false;
    mapError.textContent = `Application startup failed: ${error.message}`;
  }
});
