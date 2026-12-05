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
const translations = summary => Object.fromEntries(['en', 'uz'].map(locale => [locale, {
  title: locale + ' title', content: '<p>' + locale + ' body</p>', ...(summary === undefined ? {} : { summary }),
}]));
async function create(f, extra = {}) {
  const result = await f.domain.createArticle({ author_id: f.existing.author_id, actor_role: 'superadmin', category_id: f.existing.category_id,
    title: 'Judul sumber', content: '<p>Isi.</p>', status: 'published', translations: translations(), ...extra });
  assert.equal(result.err, null); return f.writes.at(-1);
}
async function update(f, extra = {}) {
  const result = await f.domain.updateArticle({ id: f.existing.id, actor_id: f.existing.author_id,
    actor_role: 'superadmin', ...extra });
  assert.equal(result.err, null); return f.writes.at(-1);
}
test('creating a final article queues missing translated summaries before public readiness', async () => {
  for (const status of ['published', 'scheduled']) {
    const f = fixture(); const result = await create(f, { status, published_at: new Date(), summary: 'Ringkasan sumber' });
    assert.equal(result.translation_status, 'pending'); assert.equal(f.queued.length, 1); assert.equal(f.notices.length, 0);
  }
});
test('complete manual summaries stay ready while an absent source summary remains optional', async () => {
  for (const summary of ['', '  ', null, undefined, 'Ringkasan sumber']) {
    const f = fixture(); const result = await create(f, { summary, translations: translations(summary?.trim() ? 'Translated summary' : undefined) });
    assert.equal(result.translation_status, 'ready'); assert.equal(f.queued.length, 0);
  }
});
test('draft publication checks stored source summary alongside manual title and body overrides', async () => {
  const f = fixture({ status: 'draft', published_at: null, translation_status: 'none', summary: 'Ringkasan sumber' });
  const result = await update(f, { status: 'published', translations: translations() });
  assert.equal(result.translation_status, 'pending'); assert.equal(f.queued.length, 1);
});
test('adding a source summary to a ready article queues its missing EN and UZ summaries', async () => {
  const f = fixture(); const result = await update(f, { summary: 'Ringkasan baru' });
  assert.equal(result.translation_status, 'pending'); assert.equal(f.queued.length, 1);
});
test('clearing one explicit translated summary cannot reuse the stored summary for readiness', async () => {
  const f = fixture({ summary: 'Ringkasan sumber', summary_en: 'English summary', summary_uz: 'Uzbek summary' });
  const result = await update(f, { translations: { en: { summary: '' } } });
  assert.equal(result.translation_status, 'pending'); assert.equal(f.queued.length, 1);
});
test('supplying the missing manual summaries makes the article ready without an AI job', async () => {
  const f = fixture({ summary: 'Ringkasan sumber', translation_status: 'failed' });
  const result = await update(f, { translations: translations('Manual translated summary') });
  assert.equal(result.translation_status, 'ready'); assert.equal(f.queued.length, 0);
});
test('metadata edits do not duplicate an existing pending or processing translation', async () => {
  for (const translation_status of ['pending', 'processing']) {
    const f = fixture({ summary: 'Ringkasan sumber', translation_status });
    const result = await update(f, { featured_image_alt: 'Metadata only' });
    assert.equal(result.translation_status, undefined); assert.equal(f.queued.length, 0);
  }
});
