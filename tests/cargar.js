// Carga archivos .js del proyecto en un contexto aislado, como Apps Script
// (un único scope global), y devuelve un accesor para leer sus globales.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const RAIZ = path.join(__dirname, '..');

function cargar(...archivos) {
  const codigo = archivos
    .map((archivo) => fs.readFileSync(path.join(RAIZ, archivo), 'utf8'))
    .join('\n');
  const contexto = vm.createContext({});
  // eval dentro del mismo script permite leer también los const de nivel superior
  vm.runInContext(codigo + '\n;globalThis.__get = (n) => eval(n);', contexto);
  return contexto.__get;
}

module.exports = { cargar };
