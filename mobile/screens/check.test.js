// The checks themselves, on a page with known faults: node --test screens/check.test.js
const assert = require('node:assert/strict');
const { test } = require('node:test');

const { chromium } = require('playwright');

const { findProblems } = require('./check');

const PAGE = `<!doctype html><html><body style="margin:0;font:14px sans-serif">
  <div style="width:360px">
    <div id="time" style="width:20px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">15:00</div>
    <div style="width:60px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Nottingham Forest</div>
    <div style="width:60px;overflow:hidden"><div style="width:120px">Sticking out</div></div>
    <div style="display:flex;width:200px"><div style="width:20px;white-space:nowrap"><div style="display:inline-block">17:30</div></div><div>Leeds</div></div>
    <div style="width:40px;height:16px;overflow:hidden;line-height:16px">Two lines of words cut</div>
    <div style="display:flex;overflow-x:auto;width:360px"><div style="flex:none;width:300px">Chip one</div><div style="flex:none;width:300px">Chip two</div></div>
    <div aria-hidden="true" style="width:30px;overflow:hidden;white-space:nowrap"><div style="width:200px">VS decoration</div></div>
    <div style="width:30px;overflow:hidden"><div style="width:200px">\u{F0438}</div></div>
  </div>
  <div style="position:relative;left:300px;width:200px">Off the side</div>
</body></html>`;

test('flags cut-off numbers, text outside or wider than its box, text off the screen and a page wider than the screen; not names ending in "…", rows that scroll sideways, icons or decoration', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
    await page.setContent(PAGE);
    const found = await page.evaluate(findProblems);
    const has = (kind, text) => found.some((p) => p.kind === kind && p.text === text);
    assert.ok(has('number or short label shortened', '15:00'), JSON.stringify(found));
    assert.ok(has('text outside its box', 'Sticking out'));
    assert.ok(has('text cut off', 'Two lines of words cut'));
    assert.ok(has('text wider than its box', '17:30'));
    assert.ok(has('text off the screen', 'Off the side'));
    assert.ok(found.some((p) => p.kind === 'page wider than the screen'));
    for (const fine of ['Nottingham Forest', 'Chip one', 'Chip two', 'VS decoration', '\u{F0438}']) assert.ok(!found.some((p) => p.text === fine), `${fine} flagged: ${JSON.stringify(found)}`);
  } finally {
    await browser.close();
  }
});
