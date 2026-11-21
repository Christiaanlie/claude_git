#!/usr/bin/env node
/*
 * Regression test for the statement parser.
 *
 * Put real PDF and CSV statements in tests/private/ (git-ignored, never committed) and run:
 *   node tests/check-statements.js [path/to/pdfjs-dist]
 *
 * For each PDF it compares the parsed money in / money out with the totals the
 * bank prints on page 1 (Lloyds: "Money In £x" / "Money Out £y"), and checks that
 * no transaction was left uncertain and that the Type column (DEB, TFR, ...)
 * is not stuck onto descriptions. For CSV files (e.g. Lloyds Instant Savings) it checks
 * that every balance equals the previous balance plus the amount, and lists the
 * monthly Money in / Money out / Interest (Gross). Exits non-zero on any failure.
 *
 * pdfjs-dist: uses ./node_modules/pdfjs-dist if present, otherwise pass its path
 * (npm pack pdfjs-dist@3.11.174 && tar xzf pdfjs-dist-3.11.174.tgz -> ./package).
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const pdfjsDir = process.argv[2] || path.join(root, 'node_modules', 'pdfjs-dist');
global.window = global;
const lib = require(path.join(pdfjsDir, 'legacy', 'build', 'pdf.js'));
global.pdfjsLib = lib;
require(path.join(root, 'docs', 'parsers.js'));

const dir = path.join(__dirname, 'private');
const all = fs.existsSync(dir) ? fs.readdirSync(dir).sort() : [];
const files = all.filter((f) => /\.pdf$/i.test(f));
const csvs = all.filter((f) => /\.csv$/i.test(f));
if (!files.length && !csvs.length) { console.log('No statements in tests/private/. Nothing to check.'); process.exit(0); }

const money = (s) => parseFloat(s.replace(/[£$€,\s]/g, ''));
const TYPE_LEAK = / (DEB|TFR|FPO|FPI|DD|SO|BGC|CHG|CPT|BP)$/;

(async () => {
  let failed = 0;
  for (const name of files) {
    const data = fs.readFileSync(path.join(dir, name));
    const pdf = await lib.getDocument({ data: new Uint8Array(data), isEvalSupported: false }).promise;
    const page1 = (await (await pdf.getPage(1)).getTextContent()).items.map((i) => i.str).join(' ');
    const bankIn = page1.match(/Money In\s*\.?\s*(£[\d,]+\.\d\d)/);
    const bankOut = page1.match(/Money Out\s*\.?\s*(£[\d,]+\.\d\d)/);

    const file = { name, arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.length) };
    const list = await StatementParser.parseFile(file, {});
    const inn = list.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
    const out = list.filter((t) => t.amount < 0).reduce((s, t) => s - t.amount, 0);
    const problems = [];
    if (!list.length) problems.push('no transactions found');
    if (!bankIn || !bankOut) problems.push('bank totals not found on page 1 (cannot verify)');
    else {
      if (Math.abs(inn - money(bankIn[1])) > 0.005) problems.push(`money in ${inn.toFixed(2)} != bank ${bankIn[1]}`);
      if (Math.abs(out - money(bankOut[1])) > 0.005) problems.push(`money out ${out.toFixed(2)} != bank ${bankOut[1]}`);
    }
    const unc = list.filter((t) => t.uncertain);
    if (unc.length) problems.push(`${unc.length} uncertain transaction(s)`);
    const leaks = list.filter((t) => TYPE_LEAK.test(t.desc));
    if (leaks.length) problems.push(`type code in description: ${leaks.map((t) => t.desc).join(', ')}`);

    const dates = list.map((t) => t.date).sort();
    console.log(`${problems.length ? 'FAIL' : 'ok  '} ${name}: ${list.length} txns, ${dates[0]}..${dates[dates.length - 1]}, in ${inn.toFixed(2)}, out ${out.toFixed(2)}`);
    problems.forEach((p) => console.log('       - ' + p));
    if (problems.length) failed++;
  }
  for (const name of csvs) {
    const list = StatementParser.csvToTxns(fs.readFileSync(path.join(dir, name), 'utf8'), {});
    const asc = list.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    // CSVs are usually newest-first; keep the file's own order within a day by using the original order reversed
    const chron = list.length > 1 && list[0].date > list[list.length - 1].date ? list.slice().reverse() : list;
    const problems = [];
    if (!list.length) problems.push('no transactions found');
    let breaks = 0;
    for (let i = 1; i < chron.length; i++) {
      if (chron[i].balance === undefined || chron[i - 1].balance === undefined) continue;
      if (Math.abs(chron[i - 1].balance + chron[i].amount - chron[i].balance) > 0.005) breaks++;
    }
    if (breaks) problems.push(`${breaks} balance break(s): amounts do not add up to the running balance`);
    const unc = list.filter((t) => t.uncertain);
    if (unc.length) problems.push(`${unc.length} uncertain transaction(s)`);
    console.log(`${problems.length ? 'FAIL' : 'ok  '} ${name}: ${list.length} txns, ${asc[0] && asc[0].date}..${asc.length ? asc[asc.length - 1].date : ''}, balances chain correctly: ${breaks ? 'no' : 'yes'}`);
    const by = {};
    for (const t of list) {
      const k = t.date.slice(0, 7), c = StatementParser.classify(t);
      by[k] = by[k] || { in: 0, out: 0, int: 0 };
      if (c === 'interestEarned') by[k].int += t.amount; else if (t.amount > 0) by[k].in += t.amount; else by[k].out -= t.amount;
    }
    Object.keys(by).sort().forEach((k) => console.log(`       ${k}  in ${by[k].in.toFixed(2)}  out ${by[k].out.toFixed(2)}  interest (gross) ${by[k].int.toFixed(2)}`));
    problems.forEach((p) => console.log('       - ' + p));
    if (problems.length) failed++;
  }
  const n = files.length + csvs.length;
  console.log(failed ? `\n${failed} of ${n} statement(s) failed.` : `\nAll ${n} statement(s) passed.`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
