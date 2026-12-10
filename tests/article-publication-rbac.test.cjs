const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { randomUUID } = require('node:crypto');
const wrapper = require('../src/helpers/utils/wrapper');

function load(file, overrides) {
  const absolute = path.resolve(__dirname, '..', file);
  const localRequire = createRequire(absolute), module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(absolute, 'utf8'), {
    module, exports: module.exports, Date, Set, Map,
    require: name => name in overrides ? overrides[name] : localRequire(name),
  }, { filename: absolute });
  return module.exports;
}
const { localesComplete } = load('src/helpers/utils/articleTranslationEnqueue.js', {
  '../queues/article-translation.queue': { addTranslationJob: () => { throw Error('No live queue in domain tests'); } },
});
function fixture(overrides = {}) {
  const queued = [], notices = [], writes = [];
  const existing = {
    id: randomUUID(), author_id: randomUUID(), category_id: randomUUID(), status: 'published',
    title: 'Judul sumber', content: '<p>Isi sumber.</p>', summary: '', published_at: new Date(),
    title_en: 'English', content_en: '<p>English body.</p>', summary_en: null,
    title_uz: 'Uzbek', content_uz: '<p>Uzbek body.</p>', summary_uz: null,
    translation_status: 'ready', ...overrides,
  };
  const Domain = load('src/modules/article/repositories/commands/domain.js', {
    './command': class {
      async insertArticle(value) { writes.push(value); return wrapper.data(value); }
      async updateArticle(value) { writes.push(value); return wrapper.data({ ...existing, ...value }); }
    },
    '../queries/query': class { async findArticleExistsById() { return wrapper.data(existing); } },
    '../../../../helpers/utils/logger': { info() {}, warn() {}, error() {} },
    '../../../../helpers/utils/audit_log': { insertAuditLog: async () => wrapper.data(true) },
    '../../../../helpers/utils/topicPublishNotifier': { notifyTopicSubscribersOnPublish: value => notices.push(value) },
    '../../../../helpers/utils/reviewNotifier': { notifyEditorsOfSubmission() {} },
    '../../../../services/aiTranslation': { translateArticle: () => { throw Error('Translation must run asynchronously'); } },
    '../../../../helpers/utils/articleTranslationEnqueue': { localesComplete, enqueueArticleTranslation: value => queued.push(value) },
    '../../../../helpers/utils/media-placement': { validateMediaPlacement: async () => {} },
  });
  return { domain: new Domain({}), existing, queued, notices, writes };
}

for(const role of ['editor_in_chief','superadmin']){
 for(const from of ['draft','review','approved'])test(role+' can publish an existing '+from+' article through the editor update path',async()=>{
  const f=fixture({status:from,published_at:null,translation_status:'none'});
  const result=await f.domain.updateArticle({id:f.existing.id,actor_id:randomUUID(),actor_role:role,status:'published'});
  assert.equal(result.err,null);assert.equal(f.writes.length,1);assert.equal(f.writes[0].status,'published');assert.equal(f.writes[0].translation_status,'ready');assert.ok(f.writes[0].published_at);assert.equal(f.notices.length,1);
 });
 for(const from of ['draft','approved'])test(role+' can schedule an existing '+from+' article without publishing early',async()=>{
  const f=fixture({status:from,published_at:null,translation_status:'none'}),when=new Date('2099-01-01T00:00:00Z');
  const result=await f.domain.updateArticle({id:f.existing.id,actor_id:randomUUID(),actor_role:role,status:'scheduled',published_at:when});
  assert.equal(result.err,null);assert.equal(f.writes[0].status,'scheduled');assert.equal(f.writes[0].published_at.toISOString(),when.toISOString());assert.equal(f.notices.length,0);
 });
}
test('chief publication with missing translations still queues the normal asynchronous translation job',async()=>{
 const f=fixture({status:'review',published_at:null,translation_status:'none',title_en:null,content_en:null});
 const result=await f.domain.updateArticle({id:f.existing.id,actor_id:randomUUID(),actor_role:'editor_in_chief',status:'published'});
 assert.equal(result.err,null);assert.equal(f.writes[0].translation_status,'pending');assert.equal(f.queued.length,1);assert.equal(f.notices.length,0);
});
test('writer cannot publish, schedule or self-approve even an approved owned article',async()=>{
 for(const status of ['published','scheduled','approved']){
  const f=fixture({status:'approved'});const result=await f.domain.updateArticle({id:f.existing.id,actor_id:f.existing.author_id,actor_role:'author',status,published_at:new Date()});
  assert.ok(result.err);assert.equal(f.writes.length,0);assert.equal(f.queued.length,0);
 }
});
test('writer cannot update another writer article or bypass publication with an omitted status',async()=>{
 const f=fixture({status:'review'});const result=await f.domain.updateArticle({id:f.existing.id,actor_id:randomUUID(),actor_role:'author',title:'Attempt'});
 assert.ok(result.err);assert.equal(f.writes.length,0);
 const own=fixture({status:'approved'});const updated=await own.domain.updateArticle({id:own.existing.id,actor_id:own.existing.author_id,actor_role:'author',title:'Revision'});
 assert.equal(updated.err,null);assert.equal(own.writes[0].status,'draft');
});
test('chief still respects status transitions and requires a schedule time',async()=>{
 for(const [from,status]of [['review','scheduled'],['published','review']]){
  const f=fixture({status:from});assert.ok((await f.domain.updateArticle({id:f.existing.id,actor_id:randomUUID(),actor_role:'editor_in_chief',status})).err);assert.equal(f.writes.length,0);
 }
 const f=fixture({status:'draft',published_at:null});assert.ok((await f.domain.updateArticle({id:f.existing.id,actor_id:randomUUID(),actor_role:'editor_in_chief',status:'scheduled'})).err);assert.equal(f.writes.length,0);
});
