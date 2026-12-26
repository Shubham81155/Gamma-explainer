// Downloads the public NASA / USGS maps behind the Solar System into space-original/ (about 60 MB, not in git). Files already there are kept.
// Run: npm run space:fetch, then npm run space (Blender). See CREDITS.md for what each one is.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

const OUT = 'space-original';
const GIBS = 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&CRS=EPSG:4326&BBOX=-90,-180,90,180&WIDTH=2048&HEIGHT=1024&STYLES=&FORMAT=image/jpeg';
const FILES = {
  'earth-day-2024-09-22.jpg': `${GIBS}&LAYERS=VIIRS_NOAA20_CorrectedReflectance_TrueColor&TIME=2024-09-22`,   // the clouds of one real day
  'earth-night.jpg': `${GIBS}&LAYERS=VIIRS_Black_Marble&TIME=2016-01-01`,
  'moon-height.jpg': 'https://svs.gsfc.nasa.gov/vis/a000000/a004700/a004720/ldem_4_uint.tif',                  // the server answers with a JPEG
  'mars-height.img': 'https://pds-geosciences.wustl.edu/mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg004/megt90n000cb.img',
  'milky-way.exr': 'https://svs.gsfc.nasa.gov/vis/a000000/a004800/a004851/milkyway_2020_4k.exr',
  'stars.tdat.gz': 'https://heasarc.gsfc.nasa.gov/FTP/heasarc/dbase/tdat_files/heasarc_bsc5p.tdat.gz',
};
const MERCURY = 'https://asc-pds-services.s3.us-west-2.amazonaws.com/mosaic/Mercury_Messenger_USGS_DEM_Global_665m_v2.tif';

async function get(url, headers) {
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return Buffer.from(await r.arrayBuffer());
}
// The Mercury file is 530 MB; its rows are stored one after another, so 512 of its 11,520 rows are enough for a small map.
async function mercury() {
  const WIDTH = 23040, HEIGHT = 11520, ROWS = 512, TABLE = 46310;
  const table = await get(MERCURY, { Range: `bytes=${TABLE}-${TABLE + HEIGHT * 4 - 1}` });
  const rows = Array(ROWS);
  let next = 0;
  await Promise.all(Array.from({ length: 12 }, async () => {
    while (next < ROWS) {
      const i = next++, at = table.readUInt32LE(4 * Math.floor(((i + 0.5) * HEIGHT) / ROWS));
      rows[i] = await get(MERCURY, { Range: `bytes=${at}-${at + WIDTH * 2 - 1}` });
    }
  }));
  return Buffer.concat(rows);     // 23040 x 512 little-endian int16, metres
}

mkdirSync(OUT, { recursive: true });
for (const [name, load] of [...Object.entries(FILES).map(([n, u]) => [n, () => get(u)]), ['mercury-height.raw', mercury]]) {
  if (existsSync(`${OUT}/${name}`)) { console.log(`${name}: already there`); continue; }
  const data = await load();
  writeFileSync(`${OUT}/${name}`, data);
  console.log(`${name}: ${(data.length / 1024).toFixed(0)} KB`);
}
