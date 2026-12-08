let spatialStops;
const stopResultCache = new Map();
let stopPresetCity, stopPresetRequest;
const stopHistories = new Map();
let stopHistoryWorker, stopHistoryKey, stopHistoryError;

function overviewStopSelected() {
  return currentPage==='overview' && $('map-view').value==='stop' && state.stop!==null;
}
function syncStopHistory() {
  const key = overviewStopSelected() ? JSON.stringify([currentCity,state.stop]) : null;
  if (key===stopHistoryKey) return;
  stopHistoryWorker?.terminate();
  stopHistoryWorker=null;
  stopHistoryKey=key;
  stopHistoryError=false;
  if (!key || stopHistories.has(key)) return;
  const files={};
  for (const route of index.stopRoutes[state.stop] || []) {
    const name='routes/'+route+'.json.gz';
    files[name]=manifest.files[name];
  }
  const worker=stopHistoryWorker=new Worker('stop-map-worker.js?v=stop-history');
  function finish(data) {
    if (worker!==stopHistoryWorker) return;
    worker.terminate();stopHistoryWorker=null;
    if (data.error) stopHistoryError=true;
    else {
      stopHistories.set(key,data);
      if (stopHistories.size>8) stopHistories.delete(stopHistories.keys().next().value);
    }
    if (overviewStopSelected() && key===JSON.stringify([currentCity,state.stop])) render();
  }
  worker.onmessage=({data})=>finish(data);
  worker.onerror=()=>finish({error:true});
  worker.postMessage({city:currentCity, stop:state.stop, start:manifest.start, files});
}

function clearSpatialStops() {
  if (!spatialStops) return;
  const {owner, layer, renderer, paint, worker} = spatialStops;
  worker?.terminate();
  owner.off('moveend', paint);
  layer.remove();
  renderer.remove();
  spatialStops = null;
}

function stopMapMessage(message, retry) {
  $('legend-title').textContent = message;
  $('legend-values').classList.remove('class-key');
  $('legend-values').replaceChildren();
  if (retry) {
    const button = document.createElement('button');
    button.textContent = 'Retry';
    button.onclick = retry;
    $('legend-values').append(button);
  }
}

function markSelection(marker) {
  const selected=marker.stopId===state.stop;
  marker.setRadius(selected?7:4);
  marker.setStyle({weight:selected?3:.7,color:selected?'#15382e':'#40564f'});
  if (selected && marker._map) marker.bringToFront();
}
function showSpatialStops(palette) {
  const start = $('start').value, end = $('end').value;
  const dayType = $('day-type').value, time = $('period').value;
  const key = JSON.stringify([currentCity,start,end,dayType,time]);
  if (spatialStops?.key === key) {
    if (spatialStops.values && spatialStops.metric !== state.metric) spatialStops.style(palette);
    if (spatialStops.selected!==state.stop) {
      const previous=spatialStops.selected;
      spatialStops.selected=state.stop;
      spatialStops.layer.eachLayer(marker=>{
        if (marker.stopId===previous || marker.stopId===state.stop) markSelection(marker);
      });
    }
    return;
  }
  clearSpatialStops();
  stopMapMessage('Loading stops…');
  if (!Object.keys(locations).length) return;
  const owner = map, layer = L.layerGroup().addTo(owner), renderer = L.canvas({padding:.3});
  const days = selectedDays(), points = Object.entries(locations);
  const ctx = spatialStops = {key,owner,layer,renderer,paint,style};
  function paint() {
    if (!ctx.values) return;
    const bounds = owner.getBounds().pad(.15);
    layer.clearLayers();
    for (const [id,coordinates] of points) {
      if (!coordinates || !bounds.contains(coordinates)) continue;
      const value = ctx.values.get(id);
      const color = ctx.scale.color(value?.[ctx.metric]);
      const marker = L.circleMarker(coordinates,{renderer,radius:4,weight:.7,color:'#40564f',fillColor:color,fillOpacity:.9,bubblingMouseEvents:false});
      const name = esc(stops[id]?.name || id);
      marker.bindTooltip(()=>name);
      marker.stopId=id;
      markSelection(marker);
      marker.on('click',()=>{
        if (state.stop===id) {clearSpatialSelection();return;}
        state.stop=id;render();
      }).addTo(layer);
    }
  }
  function style(colors) {
    ctx.metric = state.metric;
    ctx.scale = createMapScale(Array.from(ctx.values.values(),v=>v[ctx.metric]),colors);
    drawSpatialLegend(ctx.scale);
    paint();
  }
  owner.on('moveend',paint);
  function ready(rows) {
    if (spatialStops !== ctx) return;
    ctx.worker?.terminate();
    stopResultCache.set(key,rows);
    if (stopResultCache.size>4) stopResultCache.delete(stopResultCache.keys().next().value);
    ctx.values = new Map(rows.map(([id,[valid,on,delay,observed]])=>[id,{valid,...rates({valid,on,delay,observed,days:days.length})}]));
    renderMap();
  }
  function failed() {
    if (spatialStops !== ctx) return;
    ctx.worker?.terminate();
    stopMapMessage('Stop data unavailable',()=>{clearSpatialStops();renderMap();});
  }
  async function load() {
    if (stopResultCache.has(key)) return ready(stopResultCache.get(key));
    if (end===manifest.end && dayType==='all' && time==='all' && manifest.files['stop-map-presets.json.gz']) {
      if (stopPresetCity!==currentCity || !stopPresetRequest) {
        stopPresetCity=currentCity;
        stopPresetRequest=summaryFile(currentCity,'stop-map-presets.json.gz',manifest,cityController.signal);
      }
      let presets;
      const request=stopPresetRequest;
      try {presets=await request;} catch(e){if(stopPresetRequest===request)stopPresetRequest=null;throw e;}
      if (spatialStops!==ctx) return;
      const i=presets.starts.indexOf(start);
      if (i>=0) return ready(presets.rows.filter(row=>row[i+1][0]).map(row=>[row[0],row[i+1]]));
    }
    ctx.worker=new Worker('stop-map-worker.js');
    ctx.worker.onerror=failed;
    ctx.worker.onmessage=({data})=>data.error ? failed() : ready(data.rows);
    ctx.worker.postMessage({city:currentCity,days,period:time==='all'?'all':{am:0,mid:1,pm:2,eve:3}[time],files:manifest.files});
  }
  load().catch(failed);
}
