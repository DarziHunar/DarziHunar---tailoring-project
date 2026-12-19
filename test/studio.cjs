const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { STYLE_CATALOGUE } = require('../dist/styles/styles.service');
function load(file) {
  const src = fs.readFileSync('mobile/src/components/' + file + '.ts', 'utf8');
  const compiled = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const out = {};
  new Function('exports', compiled)(out);
  return out;
}
const { example, chart, matching, family } = load('fitGuide');
const { bodyModel, studioHtml, swatches } = load('bodyModel');
let count = 0;
for (const style of STYLE_CATALOGUE) {
  const keys = style.measurementFields.map((f) => f.key);
  assert.equal(family(style.name), style.garmentType, style.name);
  assert.deepEqual(example(style, '', keys), {});
  assert.deepEqual(example({ ...style, audience: null }, 'M', keys), {});
  for (const size of chart) {
    const measurements = example(style, size, keys);
    for (const key of keys) assert.ok(measurements[key] > 0, style.name + ' ' + key);
    const render = (m, unit = 'cm') =>
      bodyModel(m, unit, style.garmentType, style.audience, style.name, {
        garmentColor: 'Blue',
        designType: '<script>invalidUserInput</script>',
        fabric: 'Cotton',
      });
    const model = render(measurements);
    assert.deepEqual(model.features.swatch, swatches.Blue);
    assert.ok(model.parts.some((p) => p.cloth) && model.parts.some((p) => !p.cloth));
    for (const part of model.parts) {
      assert.ok(part.rings.length > 1);
      for (const ring of part.rings) assert.ok(ring.every(Number.isFinite));
    }
    assert.ok(!studioHtml(model).includes('invalidUserInput'));
    assert.notDeepEqual(model.parts, render({ ...measurements, waist: measurements.waist + 6 }).parts);
    const inches = render(
      Object.fromEntries(Object.entries(measurements).map(([k, v]) => [k, v / 2.54])),
      'in',
    );
    const coords = model.parts.flatMap((p) => p.rings.flat());
    const other = inches.parts.flatMap((p) => p.rings.flat());
    assert.equal(coords.length, other.length);
    assert.ok(
      coords.every((x, i) => Math.abs(x - other[i]) < 1e-6),
      style.name + ' ' + size,
    );
    count++;
  }
}
const p = {
  audience: 'MEN',
  garmentType: 'SHIRT',
  measurements: { chest: 95, waist: 82 },
  updatedAt: '2026-01-01',
};
assert.deepEqual(
  matching(
    p,
    [
      { ...p, id: 1, measurements: { chest: 99 } },
      { ...p, id: 2 },
      { ...p, id: 3, updatedAt: '2026-03-01' },
      { ...p, id: 4, audience: 'TEENAGERS' },
      { ...p, id: 5, garmentType: 'KURTA' },
    ],
    ['chest', 'waist'],
  ).map((x) => x.id),
  [3, 2, 1],
);
console.log(
  'Studio passed for ' +
    STYLE_CATALOGUE.length +
    ' styles, ' +
    count +
    ' size combinations and profile ranking.',
);
