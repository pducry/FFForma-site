import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

const scripts = [...html.matchAll(/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const script = scripts.find((s) => s.includes('themeToggle') && s.includes('projectForm'));
if (!script) {
  console.error('FAIL: theme + contact form script not found in index.html');
  process.exit(1);
}

if (!script.includes('themeStore') || !/try\s*\{\s*return localStorage\.getItem/.test(script)) {
  console.error('FAIL: themeStore must guard localStorage.getItem with try/catch');
  process.exit(1);
}

// Bare localStorage calls in this script would still abort form binding when storage throws.
const stripped = script
  .replace(/themeStore\s*=\s*\{[\s\S]*?\};/, 'themeStore = {};')
  .replace(/\/\/[^\n]*/g, '');
if (/\blocalStorage\.(getItem|setItem)\s*\(/.test(stripped)) {
  console.error('FAIL: unguarded localStorage access remains in the theme/form script');
  process.exit(1);
}

let formBound = false;
let openBound = false;

const throwingStorage = {
  getItem() {
    throw new Error('SecurityError: localStorage disabled');
  },
  setItem() {
    throw new Error('SecurityError: localStorage disabled');
  },
};

const elements = {
  themeToggle: { addEventListener() {} },
  formModal: {
    classList: { add() {}, remove() {} },
    addEventListener() {},
  },
  openFormBtn: {
    addEventListener(ev) {
      if (ev === 'click') openBound = true;
    },
  },
  closeFormBtn: { addEventListener() {} },
  projectForm: {
    action: 'https://formsubmit.co/ajax/test@example.com',
    style: {},
    reset() {},
    querySelector() {
      return { disabled: false };
    },
    addEventListener(ev) {
      if (ev === 'submit') formBound = true;
    },
  },
  formSuccess: { classList: { add() {}, remove() {} } },
  formError: { classList: { add() {}, remove() {} }, textContent: '' },
  typeOfWork: { value: '' },
  budgetField: { value: '' },
};

const sandbox = {
  localStorage: throwingStorage,
  window: {
    localStorage: throwingStorage,
    matchMedia() {
      return { matches: false, addEventListener() {} };
    },
  },
  document: {
    documentElement: {
      setAttribute() {},
      getAttribute() {
        return 'light';
      },
    },
    getElementById(id) {
      return (
        elements[id] || {
          addEventListener() {},
          classList: { add() {}, remove() {} },
          querySelector() {
            return {};
          },
          style: {},
          textContent: '',
          value: '',
        }
      );
    },
    querySelectorAll() {
      return [];
    },
    querySelector() {
      return null;
    },
    addEventListener() {},
  },
  FormData: class {
    entries() {
      return [];
    }
  },
  fetch: async () => ({ ok: true, json: async () => ({ success: true }) }),
  console,
  setTimeout,
  clearTimeout,
};

try {
  vm.runInNewContext(script, sandbox, { timeout: 1000 });
} catch (err) {
  console.error('FAIL: script threw when localStorage is unavailable:', err.message);
  process.exit(1);
}

if (!openBound || !formBound) {
  console.error('FAIL: contact form handlers did not bind when localStorage throws', {
    openBound,
    formBound,
  });
  process.exit(1);
}

console.log('ok — themeStore guards keep contact form binding when localStorage throws');
