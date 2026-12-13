const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const workflowPath = (name) =>
  name === 'read-whatsapp-channel.js'
    ? path.join(__dirname, '..', 'whatsapp', name)
    : path.join(__dirname, '..', 'companies', 'generic', name);
const radioGroupScopes = new Map();

function loadWorkflow(name) {
  const source = fs.readFileSync(workflowPath(name), 'utf8');
  // Trailing semicolons break browser_run_code_unsafe filename loading.
  assert.ok(source.trimEnd().endsWith('}'), `${name} must end with a closing brace, no trailing semicolon`);
  const workflow = vm.runInNewContext(source, { URL, Set, Map, Array, Object, String, RegExp });
  assert.equal(typeof workflow, 'function', `${name} must evaluate to an async function`);
  return workflow;
}

function control({ label = '', value = '', type = 'text', required = false, invalid = false, options = [], checked = false, name = '', groupLabel = '', visible = true } = {}) {
  let group = null;
  if (groupLabel) {
    group = radioGroupScopes.get(groupLabel);
    if (!group) {
      group = { querySelector: () => ({ innerText: groupLabel }), getAttribute: () => null };
      radioGroupScopes.set(groupLabel, group);
    }
  }
  const attributes = {
    'aria-label': label,
    placeholder: '',
    'aria-required': required ? 'true' : null,
    'aria-invalid': invalid ? 'true' : null,
  };
  return {
    tagName: type === 'textarea' ? 'TEXTAREA' : type === 'select' ? 'SELECT' : 'INPUT',
    type,
    name,
    value,
    checked,
    required,
    visible,
    labels: label ? [{ innerText: label }] : [],
    options: options.map((text) => ({ text, label: text })),
    validity: { valid: !invalid },
    getAttribute(name) { return attributes[name] ?? null; },
    closest() {
      return group;
    },
    getBoundingClientRect() { return { width: visible ? 100 : 0, height: visible ? 24 : 0 }; },
  };
}

function button(text, { disabled = false, insideForm = false, nativeSubmit = false, visible = true } = {}) {
  return {
    innerText: text,
    value: '',
    disabled,
    insideForm,
    nativeSubmit,
    visible,
    clicks: 0,
    tagName: 'BUTTON',
    role: '',
    getAttribute(name) {
      if (name === 'aria-disabled' && disabled) return 'true';
      if (name === 'type' && nativeSubmit) return 'submit';
      return null;
    },
    closest(selector) { return selector === 'form' && insideForm ? {} : null; },
    getBoundingClientRect() { return { width: visible ? 100 : 0, height: visible ? 24 : 0 }; },
  };
}

function link(text, { visible = true } = {}) {
  return {
    innerText: text,
    value: '',
    disabled: false,
    insideForm: false,
    visible,
    clicks: 0,
    tagName: 'A',
    role: '',
    getAttribute() { return null; },
    closest() { return null; },
    getBoundingClientRect() { return { width: visible ? 100 : 0, height: visible ? 24 : 0 }; },
  };
}

function jobCard({ id, title, lines, visible = true }) {
  const dismiss = {
    getAttribute: (name) => (name === 'aria-label' ? `Dismiss ${title} job` : null),
  };
  return {
    innerText: lines.join('\n'),
    tagName: 'DIV',
    getAttribute(name) {
      if (name === 'componentkey') return `job-card-component-ref-${id}`;
      return null;
    },
    querySelector(selector) {
      if (selector.includes('Dismiss')) return dismiss;
      return null;
    },
    getBoundingClientRect() { return { width: visible ? 320 : 0, height: visible ? 120 : 0 }; },
  };
}

function fakePage({
  url = 'https://example.com/apply',
  captchaCount = 0,
  fields = [],
  buttons = [],
  links = [],
  cards = [],
  anchors = [],
  messages = [],
  bodyText = '',
} = {}) {
  const controls = [...buttons, ...links];
  return {
    url: () => url,
    title: async () => 'Test application',
    waitForTimeout: async () => {},
    // The WhatsApp reader asks the page two yes/no questions: is the QR login
    // shown, and is the chat list ready. Answer from the callback source.
    evaluate: async (fn) => {
      const source = String(fn);
      if (source.includes('canvas')) return false;
      if (source.includes('pane-side')) return true;
      if (source.includes('copyable-text')) {
        return messages
          .filter((message) => !message.getBoundingClientRect || message.getBoundingClientRect().width > 0)
          .map((message, index) => {
            const text = message.innerText || '';
            const link = (text.match(/https?:\/\/\S+/) || [])[0];
            return { id: `m${index}`, meta: '[4:33 pm, 11/12/2026] Poster:', text, links: link ? [link] : [] };
          });
      }
      if (source.includes('innerText')) return 'Test Channel';
      return false;
    },
    goto: async () => {},
    locator(selector) {
      const make = (sel) => ({
        first() { return this; },
        nth() { return this; },
        isVisible: async () => true,
        scrollIntoViewIfNeeded: async () => {},
        locator: (inner) => make(`${sel} ${inner}`),
        filter() { return this; },
        click: async () => {},
        count: async () => (sel.includes('Channel list') ? 1 : sel.includes('captcha') ? captchaCount : 0),
        innerText: async () => bodyText,
        evaluateAll: async (callback) => {
          if (sel.includes('Channel list')) return callback([{ innerText: 'Test Channel\n2 unread' }]);
          if (sel.includes('input[type="submit"]')) return callback(buttons);
          if (sel.includes('a[href]')) return callback(controls);
          if (sel.includes('[role="button"]')) return callback(cards);
          if (sel.includes('/jobs/view/')) return callback(anchors.map((anchor) => ({
            ...anchor,
            getBoundingClientRect: anchor.getBoundingClientRect || (() => ({ width: 100, height: 24 })),
          })));
          if (sel.includes('selectable-text') || sel.includes('copyable-text')) return callback(messages.map((message) => ({
            ...message,
            getBoundingClientRect: message.getBoundingClientRect || (() => ({ width: 100, height: 24 })),
          })));
          if (sel.includes('button')) return callback(buttons);
          if (sel.includes('input:not')) return callback(sel.includes(':visible') ? fields.filter((field) => field.visible) : fields);
          return callback([]);
        },
      });
      return make(selector);
    },
    getByRole(role, { name } = {}) {
      const match = controls.find((item) => {
        const matchesRole = role === 'link' ? item.tagName === 'A' : item.tagName === 'BUTTON';
        if (!matchesRole) return false;
        return name instanceof RegExp ? name.test(item.innerText) : item.innerText === name;
      });
      return {
        count: async () => match ? 1 : 0,
        click: async () => { if (match) match.clicks += 1; },
      };
    },
  };
}

test('form preparation reports filled state without exposing entered values', async () => {
  const secretSentinel = 'PRIVATE-FORM-VALUE-DO-NOT-RETURN';
  const result = await loadWorkflow('prepare-application.js')(fakePage({
    fields: [control({ label: 'Email', value: secretSentinel, required: true })],
  }));

  const serialized = JSON.stringify(result);
  assert.equal(serialized.includes(secretSentinel), false);
  assert.equal(result.fields[0].filled, true);
  assert.equal(result.status, 'ready_for_review');
});

test('form preparation never clicks a final submission control', async () => {
  const submit = button('Submit application');
  const result = await loadWorkflow('prepare-application.js')(fakePage({
    fields: [control({ label: 'Name', value: 'Filled', required: true })],
    buttons: [submit],
  }));

  assert.equal(result.status, 'approval_required');
  assert.equal(submit.clicks, 0);
});

test('form preparation does not mistake a job-level Apply button for final submission', async () => {
  const apply = button('Apply');
  const result = await loadWorkflow('prepare-application.js')(fakePage({ buttons: [apply] }));

  assert.equal(result.status, 'ready_for_review');
  assert.equal(apply.clicks, 0);
});

test('form preparation gates an Apply button inside an application form', async () => {
  const apply = button('Apply', { insideForm: true });
  const result = await loadWorkflow('prepare-application.js')(fakePage({ buttons: [apply] }));

  assert.equal(result.status, 'approval_required');
  assert.equal(apply.clicks, 0);
});

test('form preparation recognizes a compound final-submit label', async () => {
  const submit = button('Review and Submit');
  const result = await loadWorkflow('prepare-application.js')(fakePage({ buttons: [submit] }));

  assert.equal(result.status, 'approval_required');
  assert.equal(submit.clicks, 0);
});

test('form preparation stops at CAPTCHA before clicking anything', async () => {
  const next = button('Next');
  const result = await loadWorkflow('prepare-application.js')(fakePage({
    captchaCount: 1,
    buttons: [next],
  }));

  assert.equal(result.status, 'human_intervention_required');
  assert.equal(next.clicks, 0);
});

test('form preparation does not advance with a missing required answer', async () => {
  const next = button('Next');
  const result = await loadWorkflow('prepare-application.js')(fakePage({
    fields: [control({ label: 'Work authorization', required: true })],
    buttons: [next],
  }));

  assert.equal(result.status, 'needs_answers');
  assert.equal(next.clicks, 0);
});

test('form preparation does not advance with an invalid required field', async () => {
  const next = button('Continue');
  const result = await loadWorkflow('prepare-application.js')(fakePage({
    fields: [control({ label: 'Email', value: 'entered', required: true, invalid: true })],
    buttons: [next],
  }));

  assert.equal(result.status, 'needs_answers');
  assert.equal(next.clicks, 0);
});

test('form preparation treats a selected required radio group as filled', async () => {
  const result = await loadWorkflow('prepare-application.js')(fakePage({
    fields: [
      control({ label: 'Yes', type: 'radio', name: 'authorization', required: true, checked: true, groupLabel: 'Work authorization' }),
      control({ label: 'No', type: 'radio', name: 'authorization', required: true, checked: false, groupLabel: 'Work authorization' }),
    ],
  }));

  assert.equal(result.status, 'ready_for_review');
  assert.equal(result.fields.length, 1);
  assert.equal(result.fields[0].filled, true);
  assert.deepEqual(JSON.parse(JSON.stringify(result.fields[0].options)), ['Yes', 'No']);
});

test('form preparation ignores hidden required fields', async () => {
  const next = button('Next');
  const result = await loadWorkflow('prepare-application.js')(fakePage({
    fields: [control({ label: 'Conditional field', required: true, visible: false })],
    buttons: [next],
  }));

  assert.equal(result.status, 'manual_step');
  assert.equal(result.reason, 'progression_requires_verified_adapter');
  assert.equal(next.clicks, 0);
});

test('form preparation never clicks a progression control without a verified adapter', async () => {
  const next = button('Review');
  const result = await loadWorkflow('prepare-application.js')(fakePage({
    fields: [control({ label: 'Name', value: 'Filled', required: true })],
    buttons: [next],
  }));

  assert.equal(result.status, 'manual_step');
  assert.equal(next.clicks, 0);
});

test('form preparation flags a native submit control that may submit the form', async () => {
  const next = button('Next', { nativeSubmit: true });
  const result = await loadWorkflow('prepare-application.js')(fakePage({
    fields: [control({ label: 'Name', value: 'Filled', required: true })],
    buttons: [next],
  }));

  assert.equal(result.status, 'manual_step');
  assert.equal(result.reason, 'progression_control_may_submit');
  assert.equal(next.clicks, 0);
});

test('application start rejects unsupported domains and lookalike hosts', async () => {
  const workflow = loadWorkflow('start-application.js');

  const unsupported = await workflow(fakePage({ url: 'https://jobs.example.test/apply' }));
  assert.equal(unsupported.status, 'unsupported_site');

  const lookalike = await workflow(fakePage({ url: 'https://www.linkedin.com.evil.test/jobs/view/4490325744' }));
  assert.equal(lookalike.status, 'unsupported_site');

  const malformed = await workflow(fakePage({ url: 'not-a-url' }));
  assert.equal(malformed.status, 'unsupported_job_url');

  const searchPage = await workflow(fakePage({ url: 'https://www.linkedin.com/jobs/search/' }));
  assert.equal(searchPage.status, 'unsupported_job_url');
});

test('application start opens one Apply entry control on a supported job page', async () => {
  const apply = button('Apply');
  const result = await loadWorkflow('start-application.js')(fakePage({
    url: 'https://www.linkedin.com/jobs/view/4490325744/',
    buttons: [apply],
  }));

  assert.equal(result.status, 'started');
  assert.equal(apply.clicks, 1);
});

test('application start never clicks a final submission control', async () => {
  const submit = button('Submit application', { insideForm: true });
  const result = await loadWorkflow('start-application.js')(fakePage({
    url: 'https://www.linkedin.com/jobs/view/4490325744/',
    buttons: [submit],
  }));

  assert.equal(result.status, 'manual_step');
  assert.equal(submit.clicks, 0);
});

test('submission clicks one unambiguous final control and verifies success', async () => {
  const submit = button('Submit application', { insideForm: true });
  const result = await loadWorkflow('submit-application.js')(fakePage({
    buttons: [submit],
    bodyText: 'Your application has been submitted',
  }));

  assert.equal(result.status, 'submitted');
  assert.equal(submit.clicks, 1);
});

test('submission refuses to guess between multiple final controls', async () => {
  const submit = button('Submit application', { insideForm: true });
  const send = button('Send application', { insideForm: true });
  const result = await loadWorkflow('submit-application.js')(fakePage({
    buttons: [submit, send],
    bodyText: 'Your application has been submitted',
  }));

  assert.equal(result.status, 'ambiguous_final_control');
  assert.equal(submit.clicks, 0);
  assert.equal(send.clicks, 0);
});

test('submission never clicks a misleading job-page Apply control', async () => {
  const apply = button('Apply');
  const result = await loadWorkflow('submit-application.js')(fakePage({
    buttons: [apply],
    bodyText: 'Your application has been submitted',
  }));

  assert.equal(result.status, 'no_final_control');
  assert.equal(apply.clicks, 0);
});

test('submission reports unverified success once without retrying', async () => {
  const submit = button('Submit application', { insideForm: true });
  const result = await loadWorkflow('submit-application.js')(fakePage({
    buttons: [submit],
    bodyText: 'Thanks for your time',
  }));

  assert.equal(result.status, 'submission_unverified');
  assert.equal(submit.clicks, 1);
});

test('submission stops at a challenge before clicking anything', async () => {
  const submit = button('Submit application', { insideForm: true });
  const result = await loadWorkflow('submit-application.js')(fakePage({
    captchaCount: 1,
    buttons: [submit],
  }));

  assert.equal(result.status, 'human_intervention_required');
  assert.equal(submit.clicks, 0);
});

test('WhatsApp reading deduplicates messages and links and caps message output', async () => {
  const messages = [
    { innerText: 'Hidden role https://jobs.example/hidden', getBoundingClientRect: () => ({ width: 0, height: 0 }) },
    { innerText: 'Role one https://jobs.example/1' },
    { innerText: 'Role one https://jobs.example/1' },
    ...Array.from({ length: 105 }, (_, index) => ({ innerText: `Role ${index + 2} https://jobs.example/${index + 2}` })),
  ];
  const result = await loadWorkflow('read-whatsapp-channel.js')(fakePage({
    url: 'https://web.whatsapp.com/', messages,
  }));

  assert.equal(result.status, 'ok');
  assert.equal(result.messages.length, 100);
  assert.equal(result.links.length, 100);
  assert.equal(new Set(result.messages.map((message) => message.text)).size, result.messages.length);
  assert.equal(result.messages.some((message) => message.text.startsWith('Hidden role')), false);
  assert.equal(result.links.some((link) => link.url === 'https://jobs.example/hidden'), false);
});

test('local content examples are placeholders and build output stays ignored', () => {
  const examples = path.join(__dirname, '..', 'linkedin', 'content', 'examples');
  const profile = JSON.parse(fs.readFileSync(path.join(examples, 'profile.example.json'), 'utf8'));
  const answerBank = JSON.parse(fs.readFileSync(path.join(examples, 'answer-bank.example.json'), 'utf8'));
  const sitePolicies = JSON.parse(fs.readFileSync(path.join(examples, 'site-policies.example.json'), 'utf8'));

  assert.equal(profile.onboarding.confirmed, false);
  assert.equal(profile.identity.legalName, '');
  assert.equal(profile.contact.email, '');
  assert.equal(answerBank.entries.length, 0);
  assert.equal(sitePolicies.default.captcha, 'stop');
  const learned = JSON.parse(fs.readFileSync(path.join(examples, 'learned-answers.example.json'), 'utf8'));
  assert.ok(Object.keys(learned.answers).length > 0);
  for (const entry of Object.values(learned.answers)) {
    assert.equal(entry.value, '');
    assert.ok(entry.label);
  }
  for (const domain of ['linkedin.com', 'wellfound.com', 'ashbyhq.com', 'docs.google.com']) {
    assert.equal(sitePolicies.domains[domain].captcha, 'stop');
  }

  const ignoreRules = fs.readFileSync(path.join(__dirname, '..', '.gitignore'), 'utf8');
  assert.doesNotMatch(ignoreRules, /^linkedin\/content\/local\/$/m);
  assert.match(ignoreRules, /^linkedin\/automation\/dist\/$/m);
  assert.match(ignoreRules, /^\.venv\/$/m);
});

test('active browser workflows do not use direct Playwright/CDP or embed personal contact data', () => {
  const roots = ['linkedin', 'companies', 'whatsapp'];
  const sourceFiles = [];
  const visit = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'dist') visit(fullPath);
      } else if (/\.(?:cjs|js)$/i.test(entry.name)) sourceFiles.push(fullPath);
    }
  };
  for (const root of roots) {
    const directory = path.join(__dirname, '..', root);
    if (fs.existsSync(directory)) visit(directory);
  }

  assert.ok(sourceFiles.length >= 3);
  for (const file of sourceFiles) {
    const source = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(source, /connectOverCDP|CDP_ENDPOINT|remote-debugging-port|127\.0\.0\.1:9222/i, file);
    assert.doesNotMatch(source, /require\s*\(\s*['"]playwright['"]\s*\)/i, file);
    assert.doesNotMatch(source, /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i, file);
    assert.doesNotMatch(source, /Aryan\s+Batra/i, file);
  }

  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.equal(manifest.dependencies?.playwright, undefined);
});
