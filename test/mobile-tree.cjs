const fs = require('node:fs'),
  assert = require('node:assert/strict'),
  ts = require('typescript');
const path = require('node:path');
const scan = 'mobile/src',
  issues = [],
  roots = [];
for (const f of fs.readdirSync(scan, { recursive: true })) {
  if (f.endsWith('.d.ts') || !/\.tsx?$/.test(f)) continue;
  const file = path.join(scan, f),
    source = fs.readFileSync(file, 'utf8');
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const output = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ESNext },
  }).outputText;
  const js = ts.createSourceFile('view.js', output, ts.ScriptTarget.Latest, true);
  function visit(n) {
    if (ts.isCallExpression(n) && n.expression.getText(js) === 'React.createElement') {
      const [node, , ...children] = n.arguments,
        tag = node.getText(js);
      if (/NavigationContainer|ExpoRoot|^Stack$|^Slot$/.test(tag)) roots.push([file, tag]);
      if (!/(^|\.)(ThemedText|Text|TextInput|SymbolView|SectionTitle|TabButton|Label)$/.test(tag))
        for (const child of children) {
          if (ts.isStringLiteral(child) || ts.isNumericLiteral(child))
            issues.push([file, tag, JSON.stringify(child.getText(js)).slice(0, 80)]);
        }
    }
    ts.forEachChild(n, visit);
  }
  visit(js);
  if (
    /registerRootComponent\(|AppRegistry\.registerComponent\(|<NavigationContainer\b|<ExpoRoot\b|\blinking=\{/.test(
      ast.text,
    )
  )
    issues.push([file, 'extra root']);
}
console.log({ roots, issues });
assert.equal(require('../mobile/package.json').main, 'expo-router/entry');
assert.deepEqual(roots, [['mobile/src/app/_layout.tsx', 'Stack']]);
assert.deepEqual(issues, []);
const out = {};
new Function(
  'exports',
  ts.transpileModule(fs.readFileSync('mobile/src/components/swipeStep.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText,
)(out);
for (const [x, y, d, step] of [
  [-102, 9, 160, 1],
  [127, 22, 220, -1],
  [50, 4, 180, 0],
  [121, 200, 140, 0],
  [155, 0, 950, 0],
  [97, 60, 195, 0],
])
  assert.equal(out.swipeStep(x, y, d, 390), step);
