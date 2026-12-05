const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const sharp = require('sharp');
const { PGlite } = require('@electric-sql/pglite');
process.env.ACCESS_TOKEN_SECRET = 'local-test-only-ad-metadata-signing-key';
const auth = require.resolve('../src/middlewares/verifyToken');
require.cache[auth] = { id: auth, filename: auth, loaded: true, exports(req, res, next) {
  const role = req.headers.authorization?.replace('Bearer ', '');
  if (!role) return res.status(401).json({ success: false });
  req.userMeta = { id: 'test-admin', role }; next();
} };
const logger = require('../src/helpers/utils/logger');
logger.info = logger.warn = logger.error = () => {};
const pg = new PGlite();
const connection = require('../src/helpers/databases/postgresql/connection');
connection.getConnection = async () => pg;
const storage = require('../src/helpers/storage/local');
const objects = new Map();
storage.uploadObject = async ({ key, buffer }) => { objects.set(key, buffer); return `https://assets.example.test/uploads/${key}`; };
const app = express(); app.use(express.json());
require('../src/routes/upload')(app); require('../src/routes/ad')(app);
let listener, base;
const sql = name => fs.readFileSync(path.join(__dirname, '../src/migrations', name), 'utf8');
const migration = sql('034_homepage_ad_slots.sql');
const admin = { Authorization: 'Bearer superadmin' };

function png(width, height) {
  return sharp({create:{width,height,channels:3,background:'#26568c'}}).png().toBuffer();
}
async function upload(placement, width, height, role = 'superadmin') {
  const body = new FormData(); body.append('file', new Blob([await png(width, height)], { type: 'image/png' }), 'ad.png');
  const response = await fetch(`${base}/api/v1/uploads?purpose=ad&placement=${placement}`, { method: 'POST', headers: { Authorization: `Bearer ${role}` }, body });
  return { status: response.status, body: await response.json() };
}
async function write(id, body) {
  const response = await fetch(`${base}/api/v1/ads/${id}`, { method: 'PUT', headers: { ...admin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json() };
}
before(async () => {
  await pg.exec(sql('024_create_ads.sql')); await pg.exec(sql('027_streamline_ads_placements.sql'));
  await pg.exec("CREATE UNIQUE INDEX idx_ads_placement_unique ON ads(placement)");
  await pg.query("INSERT INTO ads(id,title,image_url,target_url,placement,is_active,clicks,impressions) VALUES ($1,'Legacy partner','/old.png','https://example.test','IN_FEED',true,7,11),($2,'Sidebar legacy','/sidebar.png','https://example.test','SIDEBAR_RECTANGLE',false,3,5)", ['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222']);
  await pg.exec(migration);
  await pg.exec("ALTER TABLE ads ADD COLUMN scope varchar(20) NOT NULL DEFAULT 'homepage'; ALTER TABLE ads ADD COLUMN category_id uuid;");
  listener = app.listen(0, '127.0.0.1'); await new Promise(resolve => listener.once('listening', resolve));
  base = `http://127.0.0.1:${listener.address().port}`;
});
after(async () => { await new Promise(resolve => listener.close(resolve)); await pg.close(); });

test('migration 034 preserves legacy IDs, images and counters while introducing its original three CMS slots', async () => {
  await pg.exec(migration); // A rerun neither duplicates slots nor changes existing assets.
  const rows = (await pg.query('SELECT * FROM ads ORDER BY placement')).rows;
  assert.equal(rows.length, 4);
  const legacy = rows.find(row => row.placement === 'IN_FEED');
  assert.equal(legacy.id, '11111111-1111-4111-8111-111111111111'); assert.equal(legacy.clicks, 7); assert.equal(legacy.impressions, 11); assert.equal(legacy.image_url, '/old.png');
  const res = await fetch(`${base}/api/v1/ads`, { headers: admin }); const result = await res.json();
  assert.equal(result.data.length, 3); assert.equal(result.meta.total, 3);
  assert.ok(!result.data.some(row => row.placement === 'SIDEBAR_RECTANGLE'));
  assert.equal(rows.find(row => row.placement === 'LATEST_VIDEOS').is_active, false);
});
test('upload validates actual binary dimensions, ratio, role and preserves bytes', async () => {
  assert.equal((await upload('LEADERBOARD', 1800, 240)).status, 201);
  const valid = await upload('IN_FEED', 1080, 1440); assert.equal(valid.status, 201);
  assert.equal(valid.body.data.width, 1080); assert.equal(valid.body.data.height, 1440);
  assert.deepEqual([...objects.values()].find(value => value.readUInt32BE(16) === 1080), await png(1080, 1440));
  assert.equal((await upload('LEADERBOARD', 1280, 720)).status, 400);
  assert.equal((await upload('IN_FEED', 970, 250)).status, 400);
  assert.equal((await upload('IN_FEED', 1280, 720)).status, 400);
  assert.equal((await upload('LATEST_VIDEOS', 1280, 720)).status, 400);
  assert.equal((await upload('LATEST_VIDEOS', 1080, 1080, 'author')).status, 403);
  assert.equal((await upload('UNKNOWN', 1280, 720)).status, 400);
});
test('placements validate distinct creatives and retain independent counters; receipts reject forgery', async () => {
  const { body } = await upload('IN_FEED', 1080, 1440);
  const payload = { title: 'Shared local creative', image_url: body.data.url, image_receipt: body.data.image_receipt, target_url: 'https://example.test', is_active: true };
  const newsId = '11111111-1111-4111-8111-111111111111', videoId = '00000000-0000-4000-8000-000000004005';
  assert.equal((await write(newsId, payload)).status, 200);
  assert.equal((await write(videoId, payload)).status, 400);
  const videoUpload = await upload('LATEST_VIDEOS', 1080, 1620);
  assert.equal(videoUpload.status, 201);
  const videoPayload = { ...payload, image_url: videoUpload.body.data.url, image_receipt: videoUpload.body.data.image_receipt };
  assert.equal((await write(videoId, videoPayload)).status, 200);
  assert.equal((await write(videoId, { ...payload, image_url: 'https://example.test/forged.png' })).status, 400);
  assert.equal((await write(videoId, { ...payload, image_receipt: 'tampered.invalid' })).status, 400);
  assert.equal((await write(videoId, { ...payload, placement: 'IN_FEED' })).status, 400);
  const click = await (await fetch(`${base}/api/v1/ads/${videoId}/click`, { method: 'POST' })).json();
  assert.equal(click.data.image_receipt, undefined);
  const rows = (await pg.query('SELECT id,clicks FROM ads WHERE id=ANY($1::uuid[])', [[newsId, videoId]])).rows;
  assert.equal(rows.find(row => row.id === newsId).clicks, 7); assert.equal(rows.find(row => row.id === videoId).clicks, 1);
  const publicAds = await (await fetch(`${base}/api/v1/ads/active?placement=LATEST_VIDEOS`)).json();
  assert.equal(publicAds.data[0].image_width, 1080); assert.equal(publicAds.data[0].image_receipt, undefined);
});
test('empty inactive slot saves; activation without creative fails; legacy unchanged asset remains compatible', async () => {
  const id = '00000000-0000-4000-8000-000000004001';
  const blank = { title: 'Empty slot', image_url: '', target_url: '', is_active: false };
  assert.equal((await write(id, blank)).status, 200);
  assert.equal((await write(id, { ...blank, is_active: true })).status, 400);
  const sidebar = { title: 'Preserved legacy', image_url: '/sidebar.png', target_url: 'https://example.test', is_active: false };
  assert.equal((await write('22222222-2222-4222-8222-222222222222', sidebar)).status, 200);
});

test('existing banner receipt survives the ratio change; replacement must follow the new ratio', async () => {
  const { signImage } = require('../src/helpers/storage/ad-image');
  const id = '00000000-0000-4000-8000-000000004001';
  const url = '/legacy-banner.png';
  const receipt = signImage(url, { width: 1920, height: 367 });
  await pg.query('UPDATE ads SET image_url=$1,image_width=1920,image_height=367,image_receipt=$2 WHERE id=$3', [url, receipt, id]);
  const payload = { title: 'Edited legacy campaign', image_url: url, image_receipt: receipt, target_url: 'https://example.test', is_active: true };
  assert.equal((await write(id, payload)).status, 200);
  assert.equal((await write(id, { ...payload, image_receipt: 'tampered.invalid' })).status, 400);
  assert.equal((await upload('LEADERBOARD', 1920, 367)).status, 400);
  const replacement = await upload('LEADERBOARD', 1800, 240);
  assert.equal((await write(id, { ...payload, image_url: replacement.body.data.url, image_receipt: replacement.body.data.image_receipt })).status, 200);
});

test('truncated advertisement pixels are rejected before storage or signed receipt creation',async()=>{
 const complete=await png(1983,264),before=objects.size;
 for(const buffer of [complete.subarray(0,33),complete.subarray(0,50)]){
  const body=new FormData();body.append('file',new Blob([buffer],{type:'image/png'}),'truncated.png');
  const response=await fetch(`${base}/api/v1/uploads?purpose=ad&placement=LEADERBOARD`,{method:'POST',headers:admin,body});const result=await response.json();assert.equal(response.status,400);assert.equal(result.data?.image_receipt,undefined);assert.match(result.message,/cannot be decoded/);assert.equal(objects.size,before);
 }
});
test('complete PNG JPEG WebP and AVIF ad images still validate without rewriting source bytes',async()=>{
 const {inspectAdImage}=require('../src/helpers/storage/ad-image');
 for(const [format,mimetype]of [['png','image/png'],['jpeg','image/jpeg'],['webp','image/webp'],['avif','image/avif']]){
  const buffer=await sharp({create:{width:160,height:90,channels:3,background:'#214f83'}})[format]().toBuffer(),original=Buffer.from(buffer);
  assert.deepEqual(await inspectAdImage({buffer,mimetype},'HERO_BELOW'),{width:160,height:90});assert.deepEqual(buffer,original);
 }
});
test('media advertisement update returns its real scope and category identity',async()=>{
 const id='00000000-0000-4000-8000-000000004001',category='11110000-0000-4000-8000-000000001001';
 await pg.query("UPDATE ads SET scope='category',category_id=$2 WHERE id=$1",[id,category]);
 const image=await upload('LEADERBOARD',1983,264);assert.equal(image.status,201);const result=await write(id,{title:'Media campaign',image_url:image.body.data.url,image_receipt:image.body.data.image_receipt,target_url:'https://example.test',is_active:true});assert.equal(result.status,200);assert.equal(result.body.data.scope,'category');assert.equal(result.body.data.category_id,category);
 const detail=await(await fetch(`${base}/api/v1/ads/${id}`,{headers:admin})).json();assert.equal(detail.data.scope,result.body.data.scope);assert.equal(detail.data.category_id,result.body.data.category_id);
});
