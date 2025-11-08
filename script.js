// ====== DATASET MAP (variabel global dari file *.js qgis2web) ======
const DS = {
  "Hutan Lahan Tinggi": () => window.json_Hutan_Lahan_Tinggi_7,
  "Perkebunan":         () => window.json_Perkebunan_8,
  "Sawah":              () => window.json_Sawah_11,
  "Semak Belukar":      () => window.json_Semak_Belukar_10,
  "Herba & Rumput":     () => window.json_Herba_dan_Rumput_9,
  "Taman Kota":         () => window.json_Taman_Kota_12,
};

// ====== KONST WARNA (sinkron dengan peta PROJECTAKHIRSIG) ======
const COLOR_MAP = {
  "Hutan Lahan Tinggi": "#e46144",
  "Perkebunan":         "#e5b636",
  "Sawah":              "#85b66f",
  "Semak Belukar":      "#e946ad",
  "Herba & Rumput":     "#bf00ff",
  "Taman Kota":         "#b3001c"
};

// ===== UTIL & NORMALISASI NAMA =====
function normName(s){
  return String(s ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[^\w\s-]/g, "");
}
function getKecName(props){
  return props?.Kecamatan
      ?? props?.KECAMATAN
      ?? props?.Kec
      ?? props?.kecamatan
      ?? props?.NAMOBJ
      ?? null;
}
function setKecName(props, name){
  if (!props) return;
  props.Kecamatan = name; // samakan kunci
}

function filterGeojsonByKec(geojson, kecName){
  if (!geojson?.features || !kecName || kecName === 'all') return geojson;
  const want = normName(kecName);
  const features = geojson.features.filter(f => {
    const k = normName(getKecName(f.properties));
    return k && k === want;
  });
  return { type: 'FeatureCollection', features };
}

function sumAreaM2(geojson){
  if(!geojson || !geojson.features) return 0;
  let total = 0;
  for(const f of geojson.features){
    const ha = Number(f.properties?.Luas_Ha);
    if(!isNaN(ha)) total += ha * 10000;
    else if (window.turf) total += turf.area(f);
  }
  return total;
}
const countFeatures = (gj)=> gj?.features?.length ?? 0;

function hexToRGBA(hex, alpha=1){
  if(!hex) return `rgba(0,0,0,${alpha})`;
  const h = hex.replace('#','');
  const bigint = parseInt(h,16);
  const r = (bigint >> 16) & 255;
  const g = (bigint >> 8) & 255;
  const b = bigint & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

// ===== BAR DATA =====
function getBarData(filterJenis="all", kec="all"){
  const keys = filterJenis === "all" ? Object.keys(DS) : [filterJenis];
  const labels = [], data = [], bg = [];
  for(const k of keys){
    const gjRaw = DS[k]?.();
    const gj    = filterGeojsonByKec(gjRaw, kec);
    labels.push(k);
    data.push(sumAreaM2(gj));
    bg.push(hexToRGBA(COLOR_MAP[k] || "#66bb6a", 0.9));
  }
  return { labels, data, bg };
}

// ===== KPI =====
function setKPI(filterJenis="all", kec="all"){
  let totalA = 0, totalC = 0;
  const keys = filterJenis === "all" ? Object.keys(DS) : [filterJenis];
  for(const k of keys){
    const gj = filterGeojsonByKec(DS[k]?.(), kec);
    totalA += sumAreaM2(gj);
    totalC += countFeatures(gj);
  }
  const elA = document.getElementById('statArea');
  const elC = document.getElementById('statCount');
  const elAvg = document.getElementById('statAvg');
  if (elA)  elA.textContent   = totalA.toLocaleString('id-ID');
  if (elC)  elC.textContent   = totalC.toLocaleString('id-ID');
  if (elAvg)elAvg.textContent = totalC ? (totalA/totalC).toLocaleString('id-ID',{maximumFractionDigits:1}) : '0';
}

// ====== HITUNG BOUNDING BOX & GERAKKAN PETA IFRAME ======
// GUNAKAN PETA FIX BARU (format hash: #zoom/lat/lon)
const MAP_BASE_URL = "https://nelyoktaviaredeca.github.io/webgispetafix/"; // tanpa hash

function combineBBox(b1, b2){
  if(!b1) return b2;
  if(!b2) return b1;
  return [
    Math.min(b1[0], b2[0]),
    Math.min(b1[1], b2[1]),
    Math.max(b1[2], b2[2]),
    Math.max(b1[3], b2[3]),
  ];
}

// Perkirakan zoom dari lebar/tinggi bbox (derajat)
function estimateZoomFromBBox(bbox){
  const w = Math.abs(bbox[2]-bbox[0]);
  const h = Math.abs(bbox[3]-bbox[1]);
  const span = Math.max(w,h);
  if (span > 0.4) return 11;
  if (span > 0.2) return 12;
  if (span > 0.1) return 13;
  if (span > 0.05) return 14;
  if (span > 0.02) return 15;
  return 16;
}

function flyIframeToGeojson(geojson){
  const iframe = document.getElementById('mapFrame');
  if(!iframe || !window.turf || !geojson?.features?.length) return;

  let bboxAll = null;
  for(const f of geojson.features){
    try{
      const b = turf.bbox(f);
      bboxAll = combineBBox(bboxAll, b);
    }catch(e){ /* skip bad geom */ }
  }
  if(!bboxAll) return;

  const center = [(bboxAll[1]+bboxAll[3])/2, (bboxAll[0]+bboxAll[2])/2]; // [lat, lon]
  const zoom   = estimateZoomFromBBox(bboxAll);

  const newSrc = `${MAP_BASE_URL}#${zoom}/${center[0].toFixed(6)}/${center[1].toFixed(6)}`;
  if (iframe.src !== newSrc){
    iframe.src = newSrc;
  }else{
    // fallback tanpa cross-origin error
    try { iframe.contentWindow?.location?.replace(newSrc); } catch(e) { iframe.src = newSrc; }
  }
}

// Ambil GeoJSON gabungan sesuai filter (untuk fokus peta)
function getFilteredGeojson(filterJenis="all", kec="all"){
  const keys = filterJenis === "all" ? Object.keys(DS) : [filterJenis];
  const out = { type:'FeatureCollection', features:[] };
  for(const k of keys){
    const gjRaw = DS[k]?.();
    const gj    = filterGeojsonByKec(gjRaw, kec);
    if(gj?.features?.length) out.features.push(...gj.features);
  }
  return out;
}

// ===== BAR CHART =====
let chartJenis = null;
function renderBar(filterJenis="all", kec="all"){
  const canvas = document.getElementById('chartJenis');
  if(!window.Chart || !canvas){ return; }

  const { labels, data, bg } = getBarData(filterJenis, kec);

  if(chartJenis) chartJenis.destroy();

  chartJenis = new Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'Luas (m²)',
        data,
        backgroundColor: bg,
        borderColor: labels.map(l => COLOR_MAP[l] || "#2e7d32"),
        borderWidth: 1
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { bottom: 12, left: 4, right: 4, top: 0 } },
      scales: {
        y: {
          beginAtZero: true,
          title: { display: true, text: 'Luas (m²)' },
          grid: { color: '#e8f1ea' },
          ticks: { color: '#4b5563', font: { size: 11 } }
        },
        x: {
          offset: true,
          ticks: {
            autoSkip: false,        // tampilkan semua label
            maxRotation: 40,        // ► MENYERONG KE ATAS
            minRotation: 40,
            align: 'start',         // rapih di atas sumbu
            crossAlign: 'far',
            font: { size: 11 },
            padding: 6,
            color: '#4b5563'
          },
          grid: { display: false }
        }
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: (items) => items?.[0]?.label ?? '',
            label: (ctx) => {
              const m2 = Number(ctx.parsed.y || 0);
              const ha = m2 / 10000;
              return [
                ` ${m2.toLocaleString('id-ID')} m²`,
                ` ${ha.toLocaleString('id-ID',{maximumFractionDigits:2})} ha`
              ];
            }
          },
          backgroundColor: 'rgba(20,20,20,.92)',
          titleColor: '#fff',
          bodyColor: '#fff',
          padding: 10
        }
      },
      // Klik bar -> set Filter Jenis + fokuskan peta
      onClick: (evt, els) => {
        if(!els?.length) return;
        const idx = els[0].index;
        const label = chartJenis.data.labels[idx];
        const jenisSel = document.getElementById('filterJenis');
        if(jenisSel){
          jenisSel.value = label;
          const kecSel = document.getElementById('filterKec');
          const kecVal = kecSel ? kecSel.value : 'all';
          setKPI(label, kecVal);
          renderBar(label, kecVal);

          const gjFiltered = getFilteredGeojson(label, kecVal);
          if (gjFiltered.features.length){
            flyIframeToGeojson(gjFiltered);
          }
        }
      }
    }
  });
}

// ====== SPATIAL JOIN: isi nama kecamatan jika kosong ======
function ensureKecamatanOnDS(){
  const admin = window.json_ADMINISTRASI_AR_KECAMATAN_1;
  if(!admin?.features?.length || !window.turf) return;

  const adminPolys = admin.features.map(f => ({
    geom: f,
    name: getKecName(f.properties)
  })).filter(a => !!a.name);

  const keys = Object.keys(DS);
  for(const k of keys){
    const gj = DS[k]?.();
    if(!gj?.features?.length) continue;

    for(const f of gj.features){
      const already = getKecName(f.properties);
      if (already && String(already).trim() !== '') continue;

      try{
        const cen = turf.centroid(f);
        let found = null;
        for(const ap of adminPolys){
          if (turf.booleanPointInPolygon(cen, ap.geom)) { found = ap.name; break; }
        }
        if(found){ setKecName(f.properties, found); }
      }catch(e){ /* skip invalid geom */ }
    }
  }
}

// ===== Dropdown Kecamatan dari ADMIN / DS =====
function fillKecamatan(){
  const sel = document.getElementById('filterKec');
  if(!sel) return;

  ensureKecamatanOnDS();

  while (sel.options.length > 1) sel.remove(1);

  let names = [];

  if (window.json_ADMINISTRASI_AR_KECAMATAN_1?.features?.length){
    const raw = window.json_ADMINISTRASI_AR_KECAMATAN_1.features
      .map(f => getKecName(f.properties))
      .filter(Boolean);
    const uniq = new Map();
    for(const label of raw){
      const key = normName(label);
      if(key && !uniq.has(key)) uniq.set(key, label.toString().trim());
    }
    names = [...uniq.values()];
  }

  if (names.length === 0){
    const set = new Map();
    Object.values(DS).forEach(fn => {
      const gj = fn?.();
      gj?.features?.forEach(f=>{
        const label = getKecName(f.properties);
        const key = normName(label);
        if(key) set.set(key, String(label).trim());
      });
    });
    names = [...set.values()];
  }

  names.sort((a,b)=>a.localeCompare(b,'id'));
  for(const n of names){
    const o = document.createElement('option');
    o.value = n; o.textContent = n;
    sel.appendChild(o);
  }
}

// ====== Fullscreen “Lihat Full Peta” (TIDAK buka tab) ======
(function(){
  const btn    = document.getElementById('btnFullMap');
  const mapBox = document.getElementById('mapBody');
  if(!btn || !mapBox) return;

  // pastikan tidak ada handler lama yang membuka tab
  btn.onclick = null;

  // force type button biar tidak submit form / behavior default
  btn.setAttribute('type','button');

  function enterFS(){
    if (mapBox.requestFullscreen) {
      mapBox.requestFullscreen();
    } else {
      // fallback CSS fullscreen
      mapBox.classList.add('force-fullscreen');
      document.documentElement.style.overflow='hidden';
    }
  }
  function exitFS(){
    if (document.fullscreenElement) {
      document.exitFullscreen();
    }
    mapBox.classList.remove('force-fullscreen');
    document.documentElement.style.overflow='';
  }
  function toggleFS(e){
    if (e) e.preventDefault();
    e?.stopPropagation();
    if (document.fullscreenElement || mapBox.classList.contains('force-fullscreen')) {
      exitFS();
    } else {
      enterFS();
    }
  }

  btn.addEventListener('click', toggleFS, { passive:false });
  btn.addEventListener('auxclick', (e)=>{ e.preventDefault(); e.stopPropagation(); }); // klik tengah jangan buka tab
  btn.addEventListener('contextmenu', (e)=>{ e.preventDefault(); e.stopPropagation(); });

  document.addEventListener('keydown', (e)=>{
    if(e.key.toLowerCase()==='f') toggleFS(e);
    if(e.key==='Escape') exitFS();
  });
  document.addEventListener('fullscreenchange', ()=>{
    if(!document.fullscreenElement){
      mapBox.classList.remove('force-fullscreen');
      document.documentElement.style.overflow='';
    }
  });
})();

// ====== INIT ======
window.addEventListener('load', ()=>{
  window.filterJenis = document.getElementById('filterJenis');
  window.filterKec   = document.getElementById('filterKec');
  window.btnApply    = document.getElementById('btnApply');
  window.btnReset    = document.getElementById('btnReset');

  ensureKecamatanOnDS();
  fillKecamatan();
  setKPI('all', 'all');
  renderBar('all', 'all');

  // APPLY: terapkan filter + fokuskan peta
  if(btnApply) btnApply.addEventListener('click', ()=>{
    const jenisVal = filterJenis?.value || 'all';
    const kecVal   = filterKec?.value || 'all';
    setKPI(jenisVal, kecVal);
    renderBar(jenisVal, kecVal);

    const gjFiltered = getFilteredGeojson(jenisVal, kecVal);
    if (gjFiltered.features.length){
      flyIframeToGeojson(gjFiltered);
    }
  });

  // RESET → kembali ke view default peta fix
  if(btnReset) btnReset.addEventListener('click', ()=>{
    if(filterJenis) filterJenis.value='all';
    if(filterKec)   filterKec.value='all';
    setKPI('all', 'all');
    renderBar('all', 'all');

    const iframe = document.getElementById('mapFrame');
    if (iframe){
      const defaultHash = "#12/-7.999900/112.576600";
      iframe.src = `${MAP_BASE_URL}${defaultHash}`;
    }
  });
});
