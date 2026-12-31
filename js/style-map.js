// Site paletinde sade çizgili harita ve uydu altlığı.
import { lang } from './i18n.js';
import { FACE, mapFaces } from './stil.js';
export const OSM = 'openmaptiles';
const INK = '#1A1A1A', name = ['coalesce', ['get', 'name:' + lang], ['get', 'name:latin'], ['get', 'name']];
const cls = (...c) => ['match', ['get', 'class'], c, true, false];
const w = (a, b, c) => ['interpolate', ['exponential', 1.5], ['zoom'], 8, a, 13, b, 18, c];
export const OSM_ATTR = '<a href="https://openfreemap.org">OpenFreeMap</a> <a href="https://www.openmaptiles.org/">© OpenMapTiles</a> <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>';
export const mapStyle = {
  version: 8, 'font-faces': mapFaces(), glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    [OSM]: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: OSM_ATTR },
    sat: { type: 'raster', tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg'], tileSize: 256, maxzoom: 14, attribution: '<a href="https://cloudless.eox.at">EOxCloudless https://cloudless.eox.at</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 &amp; 2017)' }
  },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': '#F7F5F0' } },
    { id: 'line-wood', type: 'fill', source: OSM, 'source-layer': 'landcover', filter: cls('wood', 'grass'), paint: { 'fill-color': '#ECE9E0', 'fill-opacity': .8 } },
    { id: 'line-water', type: 'fill', source: OSM, 'source-layer': 'water', paint: { 'fill-color': '#D9D6CD' } },
    { id: 'line-shore', type: 'line', source: OSM, 'source-layer': 'water', paint: { 'line-color': INK, 'line-opacity': .35, 'line-width': .7 } },
    { id: 'line-stream', type: 'line', source: OSM, 'source-layer': 'waterway', paint: { 'line-color': '#BDB9AE', 'line-width': w(.4, 1, 3) } },
    { id: 'line-build', type: 'fill', source: OSM, 'source-layer': 'building', minzoom: 13, paint: { 'fill-color': '#CFCBC1', 'fill-outline-color': '#8A867D' } },
    { id: 'line-minor', type: 'line', source: OSM, 'source-layer': 'transportation', minzoom: 12, filter: cls('minor', 'service', 'track', 'path', 'busway'), paint: { 'line-color': '#A8A49A', 'line-width': w(.2, .6, 5) } },
    { id: 'line-rail', type: 'line', source: OSM, 'source-layer': 'transportation', filter: cls('rail', 'transit'), paint: { 'line-color': '#8A867D', 'line-width': 1, 'line-dasharray': [4, 3] } },
    { id: 'line-major', type: 'line', source: OSM, 'source-layer': 'transportation', filter: cls('motorway', 'trunk', 'primary', 'secondary', 'tertiary'), paint: { 'line-color': '#7A766D', 'line-width': w(.5, 1.6, 9) } },
    { id: 'line-border', type: 'line', source: OSM, 'source-layer': 'boundary', filter: ['<=', ['get', 'admin_level'], 4], paint: { 'line-color': INK, 'line-opacity': .4, 'line-width': .8, 'line-dasharray': [5, 3] } },
    { id: 'sat', type: 'raster', source: 'sat', layout: { visibility: 'none' } },
    { id: 'perde', type: 'background', paint: { 'background-color': '#F7F5F0', 'background-opacity': 0 } }, // altlığın opaklığı: üstündeki krem perdeyle ayarlanır
    { id: 'label-road', type: 'symbol', source: OSM, 'source-layer': 'transportation_name', minzoom: 14, layout: { 'symbol-placement': 'line', 'text-field': name, 'text-font': [FACE('instrument')], 'text-size': 11 }, paint: { 'text-color': '#55524B', 'text-halo-color': '#F7F5F0', 'text-halo-width': 1.4 } },
    { id: 'label-peak', type: 'symbol', source: OSM, 'source-layer': 'mountain_peak', minzoom: 10, filter: ['has', 'name'], layout: { 'text-field': ['concat', '▲ ', name], 'text-font': [FACE('instrument')], 'text-size': 11.5 }, paint: { 'text-color': INK, 'text-halo-color': '#F7F5F0', 'text-halo-width': 1.4 } },
    { id: 'label-place', type: 'symbol', source: OSM, 'source-layer': 'place', filter: cls('city', 'town', 'village', 'suburb', 'quarter', 'neighbourhood', 'hamlet', 'country', 'state'), layout: { 'text-field': name, 'text-font': [FACE('instrument')], 'text-size': ['match', ['get', 'class'], 'country', 15, 'city', 16, 'town', 14, 12], 'text-max-width': 8, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] }, paint: { 'text-color': INK, 'text-halo-color': '#F7F5F0', 'text-halo-width': 1.6 } }
  ]
};
