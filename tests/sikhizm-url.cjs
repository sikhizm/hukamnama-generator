const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), ts = require('typescript');
require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8').replace(/(["'])@\/([^"']+)\1/g, (_, quote, file) => JSON.stringify(path.join(__dirname, '../src', file)));
  module._compile(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText, filename);
};
const { POST } = require('../src/app/api/hukamnama/sikhizm/route.ts');
const { parseSikhizmArticleContent, parseSikhizmManualArticleContent, parseSikhizmLiveArticle, isCompleteGurbani } = require('../src/lib/hukamnama/liveSource.ts');
const { loadedContent } = require('../src/lib/hukamnama/loadedContent.ts');
const { hukamnamaExcerpt } = require('../src/lib/hukamnama/excerpt.ts');
const { verifyFreshMorningState } = require('../src/lib/morningPlan.ts');
const { defaultState } = require('../src/lib/hukamnama/defaults.ts');
const html = fs.readFileSync('tests/fixtures/sikhizm-2026-10-28.html', 'utf8');
const content = parseSikhizmArticleContent(html);
// Regression: 21 Nov 2026 starts at ਸਲੋਕ, not ੴ, and ends in a single ॥੩॥.
// Reproduces the article's Source | Sri Guru Granth Sahib Page 706 format.
const slok = 'ਸਲੋਕ ॥ ਮਨ ਇਛਾ ਦਾਨ ਕਰਣੰ ਸਰਬਤ੍ਰ ਆਸਾ ਪੂਰਨਹ ॥ ਖੰਡਣੰ ਕਲਿ ਕਲੇਸਹ ਪ੍ਰਭ ਸਿਮਰਿ ਨਾਨਕ ਨਹ ਦੂਰਣਹ ॥੧॥ ਹਭਿ ਰੰਗ ਮਾਣਹਿ ਜਿਸੁ ਸੰਗਿ ਤੈ ਸਿਉ ਲਾਈਐ ਨੇਹੁ ॥ ਸੋ ਸਹੁ ਬਿੰਦ ਨ ਵਿਸਰਉ ਨਾਨਕ ਜਿਨਿ ਸੁੰਦਰੁ ਰਚਿਆ ਦੇਹੁ ॥੨॥ ਪਉੜੀ ॥ ਜੀਉ ਪ੍ਰਾਨ ਤਨੁ ਧਨੁ ਦੀਆ ਦੀਨੇ ਰਸ ਭੋਗ ॥ ਗ੍ਰਿਹ ਮੰਦਰ ਰਥ ਅਸੁ ਦੀਏ ਰਚਿ ਭਲੇ ਸੰਜੋਗ ॥ ਸੁਤ ਬਨਿਤਾ ਸਾਜਨ ਸੇਵਕ ਦੀਏ ਪ੍ਰਭ ਦੇਵਨ ਜੋਗ ॥ ਹਰਿ ਸਿਮਰਤ ਤਨੁ ਮਨੁ ਹਰਿਆ ਲਹਿ ਜਾਹਿ ਵਿਜੋਗ ॥ ਸਾਧਸੰਗਿ ਹਰਿ ਗੁਣ ਰਮਹੁ ਬਿਨਸੇ ਸਭਿ ਰੋਗ ॥੩॥';
const slokHtml = '<meta property="article:published_time" content="2026-11-21T00:05:00+05:30" />'
  + '<table><tr><td>Source</td><td><a href="/guru-granth-sahib/">Sri Guru Granth Sahib Page</a> 706</td></tr>'
  + '<tr><td>Creator</td><td>Guru Arjan Dev Ji</td></tr></table>'
  + '<div class="su-box"><div class="su-box-title">Hukamnama Darbar Sahib, Amritsar</div>'
  + '<div class="su-box-content">' + slok + '</div></div>'
  + '<h3>Translation in Punjabi</h3><p>ਹੇ ਨਾਨਕ ਜੀ! ਪ੍ਰਭੂ ਸਭ ਥਾਂ ਆਸਾਂ ਪੂਰੀਆਂ ਕਰਦਾ ਹੈ ॥੧॥</p>';
const slokContent = parseSikhizmArticleContent(slokHtml);
assert.equal(slokContent.original, slok);

// Manual-import regression: preserve the full 10 Dec 2026 passage even though
// its Salok and Pauri numbering does not satisfy strict automatic-source rules.
const rajKaptang = 'ਸਲੋਕ ॥ ਰਾਜ ਕਪਟੰ ਰੂਪ ਕਪਟੰ ਧਨ ਕਪਟੰ ਕੁਲ ਗਰਬਤਹ ॥ ਸੰਚੰਤਿ ਬਿਖਿਆ ਛਲੰ ਛਿਦ੍ਰੰ ਨਾਨਕ ਬਿਨੁ ਹਰਿ ਸੰਗਿ ਨ ਚਾਲਤੇ ॥੧॥ ਪੇਖੰਦੜੋ ਕੀ ਭੁਲੁ ਤੁੰਮਾ ਦਿਸਮੁ ਸੋਹਣਾ ॥ ਅਢੁ ਨ ਲਹੰਦੜੋ ਮੁਲੁ ਨਾਨਕ ਸਾਥਿ ਨ ਜੁਲਈ ਮਾਇਆ ॥੨॥ ਪਉੜੀ ॥ ਚਲਦਿਆ ਨਾਲਿ ਨ ਚਲੈ ਸੋ ਕਿਉ ਸੰਜੀਐ ॥ ਤਿਸ ਕਾ ਕਹੁ ਕਿਆ ਜਤਨੁ ਜਿਸ ਤੇ ਵੰਜੀਐ ॥ ਹਰਿ ਬਿਸਰਿਐ ਕਿਉ ਤ੍ਰਿਪਤਾਵੈ ਨਾ ਮਨੁ ਰੰਜੀਐ ॥ ਪ੍ਰਭੂ ਛੋਡਿ ਅਨ ਲਾਗੈ ਨਰਕਿ ਸਮੰਜੀਐ ॥ ਹੋਹੁ ਕ੍ਰਿਪਾਲ ਦਇਆਲ ਨਾਨਕ ਭਉ ਭੰਜੀਐ ॥੧੦॥';
const rajKaptangHtml = '<table><tr><td>Source</td><td>Sri Guru Granth Sahib Page 708</td></tr>'
  + '<tr><td>Creator</td><td>Guru Arjan Dev Ji</td></tr></table>'
  + '<div class="su-box-content">' + rajKaptang + '</div>'
  + '<h3>4. Translation in Punjabi</h3>'
  + '<p>ਹੇ ਨਾਨਕ ਜੀ! ਇਹ ਰਾਜ ਰੂਪ ਧਨ ਤੇ (ਉੱਚੀ) ਕੁਲ ਦਾ ਮਾਣ-ਸਭ ਛਲ-ਰੂਪ ਹੈ। ਜੀਵ ਛਲ ਕਰ ਕੇ ਮਾਇਆ ਜੋੜਦੇ ਹਨ ॥੧॥</p>'
  + '<p>ਤੁੰਮਾ ਵੇਖਣ ਨੂੰ ਮੈਨੂੰ ਸੋਹਣਾ ਦਿੱਸਿਆ। ਇਹ ਮਾਇਆ ਜੀਵ ਦੇ ਨਾਲ ਨਹੀਂ ਜਾਂਦੀ ॥੨॥</p>';
assert.throws(() => parseSikhizmArticleContent(rajKaptangHtml), /Could not locate the complete Gurmukhi Hukamnama/,
  'automatic-source validation remains unchanged for this non-sequential passage');
const rajKaptangContent = parseSikhizmManualArticleContent(rajKaptangHtml);
assert.equal(rajKaptangContent.original, rajKaptang);
assert.equal(rajKaptangContent.ang, '708');
assert.equal(rajKaptangContent.matchedAuthor, 'Guru Arjan Dev Ji');
assert.ok(rajKaptangContent.translation.includes('ਹੇ ਨਾਨਕ ਜੀ!'));
assert.ok(rajKaptangContent.translation.includes('ਤੁੰਮਾ ਵੇਖਣ ਨੂੰ'));

 
// 11 Dec 2026 Hum Bhikhak Bhikhari Tere: artwork excerpt must include
// the complete first stanza and the numbered Rahao section, but not stanza 2.
const bhikhakOriginal = 'ਰਾਗੁ ਧਨਾਸਿਰੀ ਮਹਲਾ ੩ ਘਰੁ ੪ ੴ ਸਤਿਗੁਰ ਪ੍ਰਸਾਦਿ ॥ ਹਮ ਭੀਖਕ ਭੇਖਾਰੀ ਤੇਰੇ ਤੂ ਨਿਜ ਪਤਿ ਹੈ ਦਾਤਾ ॥ ਹੋਹੁ ਦੈਆਲ ਨਾਮੁ ਦੇਹੁ ਮੰਗਤ ਜਨ ਕੰਉ ਸਦਾ ਰਹਉ ਰੰਗਿ ਰਾਤਾ ॥੧॥ ਹੰਉ ਬਲਿਹਾਰੈ ਜਾਉ ਸਾਚੇ ਤੇਰੇ ਨਾਮ ਵਿਟਹੁ ॥ ਕਰਣ ਕਾਰਣ ਸਭਨਾ ਕਾ ਏਕੋ ਅਵਰੁ ਨ ਦੂਜਾ ਕੋਈ ॥੧॥ ਰਹਾਉ ॥ ਬਹੁਤੇ ਫੇਰ ਪਏ ਕਿਰਪਨ ਕਉ ਅਬ ਕਿਛੁ ਕਿਰਪਾ ਕੀਜੈ ॥ ਹੋਹੁ ਦਇਆਲ ਦਰਸਨੁ ਦੇਹੁ ਅਪੁਨਾ ਐਸੀ ਬਖਸ ਕਰੀਜੈ ॥੨॥ ਭਨਤਿ ਨਾਨਕ ਭਰਮ ਪਟ ਖੂਲ੍ਹ੍ਹੇ ਗੁਰ ਪਰਸਾਦੀ ਜਾਨਿਆ ॥ ਸਾਚੀ ਲਿਵ ਲਾਗੀ ਹੈ ਭੀਤਰਿ ਸਤਿਗੁਰ ਸਿਉ ਮਨੁ ਮਾਨਿਆ ॥੩॥੧॥੯॥';
const bhikhakTranslation = 'ਰਾਗ ਧਨਾਸਰੀ, ਘਰ ੪ ਵਿੱਚ ਗੁਰੂ ਅਮਰਦਾਸ ਜੀ ਦੀ ਬਾਣੀ ॥ ਅਕਾਲ ਪੁਰਖ ਇੱਕ ਹੈ ਅਤੇ ਸਤਿਗੁਰੂ ਦੀ ਕਿਰਪਾ ਨਾਲ ਮਿਲਦਾ ਹੈ ॥ ਹੇ ਪ੍ਰਭੂ! ਅਸੀਂ ਜੀਵ ਤੇਰੇ (ਦਰ ਦੇ) ਮੰਗਤੇ ਹਾਂ, ਤੂੰ ਸੁਤੰਤਰ ਰਹਿ ਕੇ ਸਭ ਨੂੰ ਦਾਤਾਂ ਦੇਣ ਵਾਲਾ ਹੈਂ ॥ ਹੇ ਪ੍ਰਭੂ! ਮੇਰੇ ਉਤੇ ਦਇਆਵਾਨ ਹੋ ॥ ਮੈਨੂੰ ਮੰਗਤੇ ਨੂੰ ਆਪਣਾ ਨਾਮ ਦੇਹ (ਤਾ ਕਿ) ਮੈਂ ਸਦਾ ਤੇਰੇ ਪ੍ਰੇਮ-ਰੰਗ ਵਿਚ ਰੰਗਿਆ ਰਹਾਂ ॥੧॥ ਹੇ ਪ੍ਰਭੂ! ਮੈਂ ਤੇਰੇ ਸਦਾ ਕਾਇਮ ਰਹਿਣ ਵਾਲੇ ਨਾਮ ਤੋਂ ਸਦਕੇ ਜਾਂਦਾ ਹਾਂ ॥ ਤੂੰ ਸਾਰੇ ਜਗਤ ਦਾ ਮੂਲ ਹੈਂ; ਤੂੰ ਹੀ ਸਭ ਜੀਵਾਂ ਦਾ ਪੈਦਾ ਕਰਨ ਵਾਲਾ ਹੈਂ ਕੋਈ ਹੋਰ (ਤੇਰੇ ਵਰਗਾ) ਨਹੀਂ ਹੈ ॥੧॥ ਰਹਾਉ ॥ ਹੇ ਪ੍ਰਭੂ! ਮੈਨੂੰ ਮਾਇਆ-ਵੇੜ੍ਹੇ ਨੂੰ (ਹੁਣ ਤਕ ਮਰਨ ਦੇ) ਅਨੇਕਾਂ ਗੇੜ ਪੈ ਚੁਕੇ ਹਨ, ਹੁਣ ਤਾਂ ਮੇਰੇ ਉਤੇ ਕੁਝ ਮੇਹਰ ਕਰ ॥੨॥ ਹੇ ਭਾਈ! ਨਾਨਕ ਆਖਦਾ ਹੈ, ਗੁਰੂ ਦੀ ਕਿਰਪਾ ਨਾਲ ਭਰਮ ਦੇ ਪਰਦੇ ਖੁਲ੍ਹ ਜਾਂਦੇ ਹਨ ॥੩॥੧॥੯॥';
const rahaoExcerpt = hukamnamaExcerpt(bhikhakOriginal, bhikhakTranslation);
const gurbaniRahaoEnd = bhikhakOriginal.indexOf('॥੧॥ ਰਹਾਉ ॥') + '॥੧॥ ਰਹਾਉ ॥'.length;
const punjabiRahaoEnd = bhikhakTranslation.indexOf('॥੧॥ ਰਹਾਉ ॥') + '॥੧॥ ਰਹਾਉ ॥'.length;
assert.equal(rahaoExcerpt.original, bhikhakOriginal.slice(0, gurbaniRahaoEnd),
  'artwork Gurbani ends after the complete first Rahao section');
assert.equal(rahaoExcerpt.translation, bhikhakTranslation.slice(0, punjabiRahaoEnd),
  'artwork Punjabi meaning ends after the matching Rahao section');

const bhikhakHtml = '<div class="su-box-content">' + bhikhakOriginal + '</div>'
  + '<h3>5. Hukamnama Meaning in Punjabi</h3><p>' + bhikhakTranslation + '</p>';
const bhikhakManual = parseSikhizmManualArticleContent(bhikhakHtml);
assert.equal(bhikhakManual.original, bhikhakOriginal, 'manual import keeps the complete source Gurbani');
assert.equal(bhikhakManual.translation, bhikhakTranslation, 'manual import extracts the complete Punjabi meaning');
const bhikhakArtwork = hukamnamaExcerpt(bhikhakManual.original, bhikhakManual.translation);
assert.equal(bhikhakArtwork.original, rahaoExcerpt.original);
assert.equal(bhikhakArtwork.translation, rahaoExcerpt.translation);

// The live Sikhizm article layout labels its Punjabi explanation "Hukamnama
// Meaning in Gurmukhi". Manual import must recognise this real heading format,
// preserve the complete source, and let the artwork excerpt stop at Rahao.
const bhikhakGurmukhiHtml = '<div class="su-box-content">' + bhikhakOriginal + '</div>'
  + '<h3>5. Hukamnama Meaning in Gurmukhi</h3><p>' + bhikhakTranslation + '</p>'
  + '<h3>English Translation</h3><p>Do not import this section.</p>';
const bhikhakGurmukhiManual = parseSikhizmManualArticleContent(bhikhakGurmukhiHtml);
assert.equal(bhikhakGurmukhiManual.original, bhikhakOriginal,
  'Gurmukhi-heading manual import keeps the complete Gurbani');
assert.equal(bhikhakGurmukhiManual.translation, bhikhakTranslation,
  'Gurmukhi-heading manual import extracts the complete Punjabi meaning');
const bhikhakGurmukhiArtwork = hukamnamaExcerpt(
  bhikhakGurmukhiManual.original, bhikhakGurmukhiManual.translation);
assert.equal(bhikhakGurmukhiArtwork.original, rahaoExcerpt.original,
  'Gurmukhi-heading artwork Gurbani stops at Rahao');
assert.equal(bhikhakGurmukhiArtwork.translation, rahaoExcerpt.translation,
  'Gurmukhi-heading artwork meaning stops at the matching Rahao');
assert.ok(!bhikhakGurmukhiArtwork.original.includes('ਬਹੁਤੇ ਫੇਰ ਪਏ'));
assert.ok(!bhikhakGurmukhiArtwork.translation.includes('ਮਾਇਆ-ਵੇੜ੍ਹੇ'));

// Also recognise Punjabi-script Gurmukhi meaning labels when WordPress does
// not render the label as a heading element.
const bhikhakPunjabiLabelHtml = '<div class="su-box-content">' + bhikhakOriginal + '</div>'
  + '<div>ਗੁਰਮੁਖੀ ਅਰਥ</div><p>' + bhikhakTranslation + '</p>';
const bhikhakPunjabiLabelManual = parseSikhizmManualArticleContent(bhikhakPunjabiLabelHtml);
assert.equal(bhikhakPunjabiLabelManual.translation, bhikhakTranslation,
  'non-heading Gurmukhi-script label extracts the complete Punjabi meaning');

const fullRajTranslation = 'ਹੇ ਨਾਨਕ ਜੀ! ਇਹ ਰਾਜ ਰੂਪ ਧਨ ਤੇ (ਉੱਚੀ) ਕੁਲ ਦਾ ਮਾਣ-ਸਭ ਛਲ-ਰੂਪ ਹੈ। ਜੀਵ ਛਲ ਕਰ ਕੇ ਦੂਜਿਆਂ ਤੇ ਦੂਸ਼ਣ ਲਾ ਲਾ ਕੇ (ਕਈ ਢੰਗਾਂ ਨਾਲ) ਮਾਇਆ ਜੋੜਦੇ ਹਨ, ਪਰ ਪ੍ਰਭੂ ਦੇ ਨਾਮ ਤੋਂ ਬਿਨਾ ਕੋਈ ਭੀ ਚੀਜ਼ ਏਥੋਂ ਨਾਲ ਨਹੀਂ ਜਾਂਦੀ ॥੧॥ ਤੁੰਮਾ ਵੇਖਣ ਨੂੰ ਮੈਨੂੰ ਸੋਹਣਾ ਦਿੱਸਿਆ। ਕੀ ਇਹ ਉਕਾਈ ਲੱਗ ਗਈ? ਇਸ ਦਾ ਤਾਂ ਅੱਧੀ ਕੌਡੀ ਭੀ ਮੁੱਲ ਨਹੀਂ ਮਿਲਦਾ। ਹੇ ਨਾਨਕ ਜੀ! ਇਹ ਮਾਇਆ ਜੀਵ ਦੇ ਨਾਲ ਨਹੀਂ ਜਾਂਦੀ ॥੨॥ ਉਸ ਮਾਇਆ ਨੂੰ ਇਕੱਠੀ ਕਰਨ ਦਾ ਕੀ ਲਾਭ, ਜੋ ਨਾਲ ਨਹੀਂ ਜਾਂਦੀ? ਪ੍ਰਭੂ ਨੂੰ ਵਿਸਾਰਿਆਂ ਮਨ ਪ੍ਰਸੰਨ ਨਹੀਂ ਹੁੰਦਾ। ਹੇ ਪ੍ਰਭੂ! ਕਿਰਪਾ ਕਰ, ਦਇਆ ਕਰ, ਨਾਨਕ ਦਾ ਸਹਿਮ ਦੂਰ ਕਰ ਦੇਹ ॥੧੦॥';
const manualLoaded = loadedContent({
  ...rajKaptangContent,
  original: rajKaptang,
  translation: fullRajTranslation,
  manualUrl: 'https://sikhizm.com/raj-kaptang-roop-kaptang/',
});
assert.equal(manualLoaded.original, rajKaptang, 'manual import textareas retain the entire Gurbani passage');
assert.equal(manualLoaded.translation, fullRajTranslation, 'manual import textareas retain the entire Punjabi translation');
assert.equal(manualLoaded.fullOriginal, undefined);
assert.equal(manualLoaded.fullTranslation, undefined);
const automaticLoaded = loadedContent({
  ...rajKaptangContent,
  original: rajKaptang,
  translation: fullRajTranslation,
  manualUrl: undefined,
});
assert.ok(automaticLoaded.original.length < rajKaptang.length,
  'automatic source imports retain their existing media excerpt behaviour');
assert.equal(automaticLoaded.fullOriginal, rajKaptang);

 
// Manual URL imports preserve marked source text even when it does not satisfy
// automatic-fetch completeness rules or has no Ang/Creator metadata.
const manualOnlyGurbani = 'ਸਲੋਕ ॥ ਪਹਿਲੀ ਪੰਕਤੀ ॥੧॥ ਪਉੜੀ ॥ ਵੱਖਰੀ ਬਣਤਰ ਵਾਲੀ ਪੰਕਤੀ ॥੭॥';
assert.equal(isCompleteGurbani(manualOnlyGurbani), false, 'this intentionally fails strict daily-source completeness');
const manualOnlyHtml = '<h3>Hukamnama Darbar Sahib, Amritsar</h3>'
  + '<div class="su-box-content">' + manualOnlyGurbani + '</div>'
  + '<h3>4. Translation in Punjabi</h3>'
  + '<p>ਪਹਿਲਾ ਪੂਰਾ ਪੰਜਾਬੀ ਅਰਥ, ਜਿਸ ਨੂੰ ਮੈਨੂਅਲ ਇੰਪੋਰਟ ਨੇ ਬਿਨਾਂ ਕੱਟੇ ਸੰਭਾਲਣਾ ਹੈ।</p>'
  + '<p>ਦੂਜਾ ਪੈਰਾ ਵੀ ਪੂਰਾ ਸੰਭਾਲਿਆ ਜਾਣਾ ਚਾਹੀਦਾ ਹੈ ॥੭॥</p>';
const manualOnlyContent = parseSikhizmManualArticleContent(manualOnlyHtml);
assert.equal(manualOnlyContent.original, manualOnlyGurbani);
assert.equal(manualOnlyContent.translation,
  'ਪਹਿਲਾ ਪੂਰਾ ਪੰਜਾਬੀ ਅਰਥ, ਜਿਸ ਨੂੰ ਮੈਨੂਅਲ ਇੰਪੋਰਟ ਨੇ ਬਿਨਾਂ ਕੱਟੇ ਸੰਭਾਲਣਾ ਹੈ। ਦੂਜਾ ਪੈਰਾ ਵੀ ਪੂਰਾ ਸੰਭਾਲਿਆ ਜਾਣਾ ਚਾਹੀਦਾ ਹੈ ॥੭॥');
assert.equal(manualOnlyContent.ang, '', 'manual import allows missing Ang metadata');
assert.equal(manualOnlyContent.matchedAuthor, null, 'manual import allows missing Creator metadata');
const splitManualGurbani = 'ਸਲੋਕ ॥ ਪਹਿਲਾ ਹਿੱਸਾ ॥੧॥ ਦੂਜਾ ਹਿੱਸਾ ॥੨॥';
const splitManualHtml = '<div class="su-box-content">ਸਲੋਕ ॥ ਪਹਿਲਾ ਹਿੱਸਾ ॥੧॥</div>'
  + '<div class="su-box-content">ਦੂਜਾ ਹਿੱਸਾ ॥੨॥</div>'
  + '<h3>Translation in Punjabi</h3><p>ਪੂਰਾ ਅਰਥ ਇੱਥੇ ਹੈ।</p>';
assert.equal(parseSikhizmManualArticleContent(splitManualHtml).original, splitManualGurbani,
  'manual import joins separate marked Gurbani blocks without losing a stanza');
assert.equal(slokContent.ang, '706');
assert.equal(slokContent.matchedAuthor, 'Guru Arjan Dev Ji');
assert.equal(parseSikhizmLiveArticle(slokHtml, { publishedAt: '2026-11-20T18:35:00Z', localDateISO: '2026-11-21' }, '2026-11-21').isToday, true);
assert.throws(() => parseSikhizmArticleContent(slokHtml.replace('॥੩॥', '')), /Could not locate the complete Gurmukhi Hukamnama/,
  'strict daily parser rejects an incomplete Gurbani ending');

const url = 'https://sikhizm.com/man-re-prabh-ki-saran-bichaaro/';
const request = body => new Request('https://app.example/api/hukamnama/sikhizm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const page = (text = html) => new Response(text, { headers: { 'Content-Type': 'text/html; charset=UTF-8' } });
const realDate = Date, realFetch = fetch;
class FixedDate extends realDate { constructor(value) { super(value === undefined ? '2026-10-29T00:30:00Z' : value); } }
(async () => {
  global.Date = FixedDate;
  let calls = [];

  // The manual URL endpoint must accept complete editable source text without
  // applying strict daily-source validation, while still marking it unverified.
  global.fetch = async () => page(manualOnlyHtml);
  const permissiveResponse = await POST(request({ url: 'https://sikhizm.com/manual-permissive-example/', translation: false }));
  assert.equal(permissiveResponse.status, 200);
  const permissiveRecord = await permissiveResponse.json();
  assert.equal(permissiveRecord.original, manualOnlyGurbani);
  assert.equal(permissiveRecord.translation, manualOnlyContent.translation);
  assert.equal(permissiveRecord.ang, '');
  assert.equal(permissiveRecord.isToday, false);
  assert.ok(permissiveRecord.manualUrl);
  global.fetch = async (url, options) => { calls.push([String(url), options]); return page(); };
  // The same ਸਲੋਕ-first article must work through the authenticated manual import.
  global.fetch = async () => page(slokHtml);
  const slokResponse = await POST(request({ url: 'https://sikhizm.com/man-ichha-daan-karnang/', translation: false }));
  assert.equal(slokResponse.status, 200);
  const importedSlok = await slokResponse.json();
  assert.equal(importedSlok.original, slok); assert.equal(importedSlok.ang, '706');
  assert.equal(importedSlok.isToday, false, 'manual URL is not proof of today');
  global.fetch = async (url, options) => { calls.push([String(url), options]); return page(); };
  const response = await POST(request({ url, translation: false }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const record = await response.json();
  assert.equal(record.sourceDateISO, '2026-10-29');
  assert.ok(record.dateText.startsWith('29-October-2026'));
  assert.equal(record.isToday, false); assert.equal(record.manualUrl, url);
  assert.equal(record.original, content.original); assert.equal(record.translation, content.translation);
  assert.equal(record.ang, '632'); assert.equal(record.matchedAuthor, 'Guru Tegh Bahadur Ji');
  assert.equal(calls.length, 1); assert.equal(calls[0][1].cache, 'no-store');
  assert.equal(calls[0][1].redirect, 'manual');
  const applied = loadedContent(record);
  assert.ok(applied.original.endsWith('॥੧॥'));
  const state = { ...defaultState(), ...applied, dateISO: record.sourceDateISO, dateText: record.dateText, ang: record.ang, banikar: record.matchedAuthor };
  assert.equal(verifyFreshMorningState(state, record).matchesLive, false);
  assert.equal(verifyFreshMorningState(state, { ...record, isToday: true }).matchesLive, false, 'manual imports never qualify for auto-post');
  assert.throws(() => parseSikhizmLiveArticle(html, { publishedAt: '2026-10-28T00:00:45Z', localDateISO: '2026-10-28' }, '2026-10-29'), /not confirmed for today/);
  for (const bad of ['http://sikhizm.com/post/', 'https://other.example/post/', 'https://sikhizm.com.evil.example/', 'https://127.0.0.1/', 'https://user:secret@sikhizm.com/post/', 'https://sikhizm.com:444/post/', 'https://sikhizm.com/wp-admin/']) {
    calls = [];
    const result = await POST(request({ url: bad }));
    assert.equal(result.status, 400, bad); assert.equal(calls.length, 0, 'reject before any network request');
  }
  for (const body of [null, {}, { url: ' ' }, { url, translation: 'yes' }]) assert.equal((await POST(request(body))).status, 400);
  calls = [];
  global.fetch = async value => { calls.push(String(value)); return new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/private' } }); };
  assert.equal((await POST(request({ url }))).status, 400); assert.equal(calls.length, 1, 'redirect target validated before following');
  calls = [];
  global.fetch = async value => { calls.push(String(value)); return calls.length === 1 ? new Response(null, { status: 301, headers: { location: '/canonical-post/' } }) : page(); };
  const redirect = await (await POST(request({ url }))).json();
  assert.equal(redirect.manualUrl, 'https://sikhizm.com/canonical-post/'); assert.equal(calls.length, 2);
  global.fetch = async () => new Response('image', { headers: { 'Content-Type': 'image/png' } });
  assert.equal((await POST(request({ url }))).status, 400);
  global.fetch = async () => new Response('big', { headers: { 'Content-Type': 'text/html', 'Content-Length': '2000001' } });
  assert.equal((await POST(request({ url }))).status, 400);
  global.fetch = async () => page('<p>No scripture here.</p>');
  assert.equal((await POST(request({ url }))).status, 400);
  const noMeaning = html.replace('Hukamnama Meaning in Gurmukhi', 'English Translation');
  calls = [];
  global.fetch = async value => { calls.push(String(value)); return page(noMeaning); };
  const missing = await (await POST(request({ url, translation: false }))).json();
  assert.equal(missing.translation, ''); assert.equal(missing.original, content.original); assert.equal(calls.length, 1);
  calls = [];
  global.fetch = async value => { calls.push(String(value)); if (String(value).includes('api.banidb.com')) throw new Error('Unavailable'); return page(noMeaning); };
  const unavailable = await (await POST(request({ url, translation: true }))).json();
  assert.equal(unavailable.translation, ''); assert.equal(unavailable.original, content.original);
  assert.equal(calls.length, 2, 'missing meaning may attempt exact BaniDB enrichment without changing source');
  calls = [];
  global.fetch = async value => {
    const target = String(value); calls.push(target);
    if (target.includes('/angs/')) return Response.json({ source: { sourceId: 'G', pageNo: 632 }, page: [{ verse: { unicode: content.original }, shabadId: 123 }] });
    if (target.includes('/shabads/')) return Response.json({ shabadInfo: { source: { sourceId: 'G' }, pageNo: 632 }, verses: [{ verse: { unicode: content.original }, translation: { pu: { ss: { unicode: content.translation } } } }] });
    return page(noMeaning);
  };
  const enriched = await (await POST(request({ url }))).json();
  assert.ok(enriched.translation.startsWith('ਹੇ ਮਨ!'));
  assert.equal(enriched.original, content.original); assert.equal(enriched.isToday, false);
  assert.equal(enriched.sourceDateISO, '2026-10-29'); assert.equal(enriched.manualUrl, url);
  assert.equal(calls.length, 3); assert.ok(enriched.sourceName.includes('BaniDB'));
  console.log('Manual Sikhizm URL import passed: old article, today’s editor date, native/excerpt fields, strict URL/redirect and size checks, missing meanings, unchanged daily validation and no automatic posting. No live posts.');
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => { global.Date = realDate; global.fetch = realFetch; });
