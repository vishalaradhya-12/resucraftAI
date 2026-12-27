'use strict';
/** Load the browser engine files into a Node VM exactly as tests/run_tests.js does. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..', '..');

function loadEngine() {
  const ctx = { window: {}, console, Date, Math, Array, Object, String, RegExp, Set, Map, JSON };
  vm.createContext(ctx);
  for (const f of ['js/parser-v3.js', 'js/resume-parser.js', 'js/engine.js', 'js/templates.js', 'js/chat-corrections.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  }
  return {
    parser: ctx.window.resumeParser,
    templates: ctx.window.resumeTemplates,
    chat: ctx.window.ResuCraftChat,
    resumeEngine: ctx.window.resumeEngine,
    ParserV3: ctx.window.ResumeParserV3
  };
}

module.exports = { loadEngine, ROOT };
