import { createHash } from 'node:crypto';
import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';

// Only application assets intentionally loaded outside Next bundles belong here.
const roots = ['.next/standalone', '.next/server', '.next/static', 'public'];
const standaloneRoots = new Set(['.next', 'node_modules', 'package.json', 'server.js', 'src']);
const forbidden = /(?:^|\/)(?:privado|output|docs|scripts|\.git|\.firebase|\.npm-cache|coverage|test-results)(?:\/|$)|(?:^|\/)(?:\.env(?:\..*)?|.*-debug\.log|.*\.(?:csv|tsv|tmp|docx|pem|p12|key))$/i;
const privateExports = new Map([
  [105, '23e003482431572735637b6fd8a4ef8bea81d94130bf14e8ca6944f43cef3633'],
  [72675, '1b26893c1307b6ab7c44d1af51715092166a6e4614cd98e893d5c91466ae0160'],
  [55512, '267e6b072c2c3c612828c5f942e57509465f6160f748d35915216c245ea48d42'],
  [221, '475dccf2e83142dcc2988b042965fba0979efd587d367d8b967cae5fb66262ef'],
  [15616, '79874af51478edac25ba05f36992f5af5d0671fa19636aa7824344f78e921003'],
  [30553, 'd08cecd72a6f91b3b82fd56b0deb455946e9974efa23a33f1a6dfe39ba093c64'],
]);
const contingency = new Set([
  'src/assets/contract-contingency/Modelo-Contrato-Mandato-y-Anexos-I-II-III.pdf',
  'src/assets/contract-contingency/Modelo-Pagare-ARS-Vencimiento-Unico.pdf',
  'src/assets/contract-contingency/Modelo-Pagare-ARS-Sin-Referencia-Contrato.pdf',
  'src/assets/contract-contingency/sources.json',
]);
let inspected = 0;
for (const root of roots) {
  const base = await realpath(root);
  async function inspect(relative) {
    const file = path.join(base, relative);
    const actual = await realpath(file);
    if (!actual.startsWith(base + path.sep)) throw Error('External link in artifact: ' + relative);
    const dependency = root === roots[0] && relative.startsWith('node_modules/');
    if (root === roots[0] && !standaloneRoots.has(relative.split('/')[0])) throw Error('Unexpected standalone entry: ' + relative);
    if (!dependency && forbidden.test(relative)) throw Error('Private artifact entry: ' + relative);
    const info = await stat(file);
    if (info.isDirectory()) {
      for (const name of await readdir(file)) await inspect(path.join(relative, name));
      return;
    }
    if (privateExports.has(info.size) && privateExports.get(info.size) === createHash('sha256').update(await readFile(file)).digest('hex')) throw Error('Known private export: ' + relative);
    if (!info.isFile()) throw Error('Unexpected file type: ' + relative);
    if (relative.startsWith('src/') && !contingency.has(relative)) throw Error('Unexpected application source: ' + relative);
    const cashModel = root === 'public' && relative === 'modelos/mandato-contado-c1.pdf';
    if (cashModel && createHash('sha256').update(await readFile(file)).digest('hex') !== '4ae27798fc6a40bf6c2e87fe788b6f7504cd80e6adc4326afe99bb85bea7060f') throw Error('Unapproved C1 model');
    if (!dependency && !cashModel && /\.(?:pdf|xlsx|zip|log)$/i.test(relative) && !relative.startsWith('src/assets/contract-contingency/') && !(root === 'public' && relative === 'plantilla-catalogo.xlsx')) throw Error('Unexpected attachment: ' + relative);
    if (!dependency && /\.(?:js|json|html|txt|xml|map)$/i.test(relative)) {
      const contents = await readFile(file, 'utf8');
      if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\r\n\\]|github_pat_[A-Za-z0-9_]{50,}|ghp_[A-Za-z0-9]{36}|AKIA[A-Z0-9]{16}/.test(contents)) throw Error('Credential signature: ' + relative);
    }
    inspected++;
  }
  for (const name of await readdir(base)) await inspect(name);
}
console.log('Deployment artifact verified:', inspected, 'file inspections across standalone, server, static and public.');
