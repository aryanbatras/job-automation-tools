// Inlined into the guarded page callback; no answers or helpers are persisted on the site.
function formAction(root, { action, details, deadline }, { all, buttons, enabled, name, norm, status, text, visible, sameJob, recordAttempt, stepStorageKey }) {
  const labelledBy = (node) => (node.getAttribute('aria-labelledby') || '').split(/\s+/)
    .map((id) => text(document.getElementById(id))).filter(Boolean).join(' ');
  const labelOf = (node) => labelledBy(node) || node.getAttribute('aria-label') || [...(node.labels || [])].map(text).join(' ').trim();
  const questionKey = (label) => norm(label).replace(/\s*\*$/, '');
  const errorSelector = '.artdeco-inline-feedback--error, .jobs-application-form__error, [aria-invalid="true"], [data-testid*="field-error" i]';
  const isInlineError = (node) => {
    if (node.matches(errorSelector)) return true;
    const content = text(node);
    if (node.children.length || !content || /^[*!]+$/.test(content)) return false;
    const [red, green, blue] = (getComputedStyle(node).color.match(/\d+/g) || []).map(Number);
    return (red >= 140 && red > green + 65 && red > blue + 65) ||
      /^(?:invalid (?:input|answer)|this field is required|please (?:enter|select|choose|provide|upload|confirm)\b[^\n]{0,90})[.!]?$/i.test(content);
  };
  const fieldError = (node) => ['aria-errormessage', 'aria-describedby'].some((attribute) =>
    (node.getAttribute(attribute) || '').split(/\s+/).some((id) => {
      const message = document.getElementById(id);
      return message && root.contains(message) && visible(message) && isInlineError(message);
    }));
  const fieldEntries = [];
  const radioGroups = new Map();
  for (const node of root.querySelectorAll('input:not([type="hidden"]), select, textarea')) {
    const type = node.type;
    if (!enabled(node) || node.readOnly || ['button', 'submit', 'reset', 'image'].includes(type)) continue;
    const label = labelOf(node);
    if (!visible(node) && !((type === 'radio' || type === 'checkbox') && [...(node.labels || [])].some(visible))) continue;
    if (type === 'radio') {
      const group = node.closest('fieldset, [role="radiogroup"]');
      const groupLabel = group && (labelledBy(group) || group.getAttribute('aria-label') || text(group.querySelector('legend')));
      const key = node.name || group || node;
      if (!radioGroups.has(key)) {
        const entry = { node, label: groupLabel || '', type, radios: [] };
        radioGroups.set(key, entry);
        fieldEntries.push(entry);
      }
      radioGroups.get(key).radios.push({ node, label });
    } else {
      fieldEntries.push({ node, label, type });
    }
  }

  const required = (node, label) => node.required || node.getAttribute('aria-required') === 'true' || /\*\s*$/.test(label);
  const invalid = (node) => node.getAttribute('aria-invalid') === 'true' || Boolean(node.validity && !node.validity.valid);
  const resumeRadio = (field) => field.type === 'radio' && field.radios.some(({ label }) => /\.(?:pdf|docx?)\b/i.test(label));
  const isPrivate = (field) => field.type === 'file' || resumeRadio(field) || /\b(?:e-?mail|phone|resume|cv)\b/i.test(field.label);
  const knownOptions = (field) => field.radios ? field.radios.map((item) => item.label) :
    [...(field.node.options || [])].filter((item) => item.value && !item.disabled).map((item) => item.label);
  const supported = (field) => resumeRadio(field) || (field.label &&
    ['text', 'textarea', 'email', 'tel', 'url', 'number', 'select-one', 'radio', 'checkbox'].includes(field.type) &&
    !field.node.matches('input[role="combobox"], input[aria-autocomplete="list"]'));
  const inventory = fieldEntries.map((field, index) => {
    const { node, type, radios } = field;
    const isResume = resumeRadio(field);
    const label = isResume ? 'Resume' : field.label || '(unlabeled field)';
    const isRequired = required(node, label) || Boolean(radios?.some((item) => required(item.node, label))) ||
      Boolean(radios && node.closest('[aria-required="true"]'));
    const filled = radios ? radios.some((item) => item.node.checked) :
      type === 'checkbox' ? node.checked : Boolean(String(node.value || '').trim()) &&
        !(type === 'select-one' && /^(?:please )?(?:select|choose)(?: an? option| a value)?[.\s]*$/i.test(node.selectedOptions[0]?.label || ''));
    return {
      field: index + 1, label, type, required: isRequired, filled, supported: Boolean(supported(field)),
      invalid: radios ? radios.some((item) => invalid(item.node) || fieldError(item.node)) : invalid(node) || fieldError(node),
      options: isPrivate(field) ? [] : knownOptions(field),
    };
  });
  const manualControls = all(root, 'iframe, [contenteditable="true"], [role="combobox"]:not(input):not(select), [role="checkbox"]:not(input), [role="radio"]:not(input), [role="listbox"]:not(select)')
    .filter((node) => !node.matches('label') && !node.querySelector('input, select') && enabled(node));
  const next = buttons(root, /^(?:next(?: step)?|(?:continue|go) to (?:the )?next step|continue|review(?: (?:your )?application)?)$/i);
  const submit = buttons(root, /^(?:submit|send) (?:your )?application$|^submit$/i);
  const progress = text(root).match(/\b(\d+)\s*\/\s*(\d+)\s*(?:pages?|steps?)\b/i)?.[0] || '';
  const reviewHeadings = all(root, 'h2,h3,h4,[role="heading"]').map(text).filter((heading) => heading.length <= 80);
  const signature = JSON.stringify([progress, reviewHeadings, fieldEntries.map(({ node }, index) => {
    const { label, type, required } = inventory[index];
    return [label, type, required, node.name, node.id];
  }), next.map(name), submit.map(name)]);
  let stepRecord = JSON.parse(sessionStorage.getItem(stepStorageKey) || 'null');
  if (stepRecord?.signature !== signature) {
    stepRecord = { signature, token: crypto.randomUUID(), advanced: false };
    sessionStorage.setItem(stepStorageKey, JSON.stringify(stepRecord));
  }
  const step = stepRecord.token;
  const errorText = () => {
    const node = all(root, `${errorSelector}, [role="alert"], p, span`).find(isInlineError);
    return node ? text(node).slice(0, 160) : '';
  };
  const hasInlineError = () => Boolean(errorText());
  const missing = inventory.filter((field) => field.required && !field.filled);
  const invalidAnswers = inventory.filter(({ invalid: bad, filled, required: must }) => bad && (filled || !must));
  // LinkedIn keeps a message on screen after a corrected value. Only a field
  // that still reports itself invalid blocks the step. A page-level error that
  // appears after Next with no field markup is also a real stop.
  const inlineErrorText = errorText();
  const pageError = stepRecord.advanced && Boolean(inlineErrorText) && inlineErrorText !== stepRecord.errorBefore;
  const inlineError = invalidAnswers.length > 0 || pageError;
  if (inlineError && stepRecord.advanced && !stepRecord.validationRejected) {
    stepRecord.validationRejected = true;
    sessionStorage.setItem(stepStorageKey, JSON.stringify(stepRecord));
  }
  const summary = { step, progress, fields: inventory, missing: missing.map(({ label }) => label), inlineError, inlineErrorText };
  const state = () => {
    if (inlineError || invalidAnswers.length) return status('field_validation_error', summary);
    if (manualControls.length || inventory.some((field) => field.required && !field.supported && !field.filled)) {
      return status('manual_step', {
        ...summary, reason: 'unsupported_controls', unsupported: manualControls.map((node) => ({
          role: node.getAttribute('role') || node.tagName.toLowerCase(), label: labelOf(node) || '(unlabeled control)',
        })),
      });
    }
    if (missing.length) return status('needs_answers', summary);
    if (submit.length === 1 && next.length === 0 && enabled(submit[0])) return status('ready_to_submit', summary);
    if (next.length === 1 && submit.length === 0 && enabled(next[0]) &&
        (!next[0].form || (next[0].tagName === 'BUTTON' && next[0].type === 'button'))) {
      return status('ready_to_advance', summary);
    }
    return status('manual_step', { ...summary, reason: 'missing_or_ambiguous_form_control' });
  };

  if (action === 'inspect') return state();
  if (details.step !== step) return status('form_step_changed', summary);
  if (Date.now() >= deadline) return status('action_timeout', summary);

  const setField = (field, value) => {
    if (!sameJob() || !field.node.isConnected || !enabled(field.node) || Date.now() >= deadline) return false;
    const { node, type, radios } = field;
    if (radios) {
      const matches = radios.filter((option) => resumeRadio(field) ?
        norm(option.label).match(/\b[^/\\]+?\.(?:pdf|docx?)\b/)?.[0].replace(/^(?:pdf|docx?)\s+/, '') === norm(value) :
        norm(option.label) === norm(value));
      if (matches.length !== 1 || !enabled(matches[0].node)) return false;
      const target = matches[0].node;
      if (!target.checked) (visible(target) ? target : [...target.labels].find(visible) || target).click();
      return target.checked;
    }
    if (type === 'checkbox') {
      if (!['true', 'false', 'yes', 'no'].includes(norm(value))) return false;
      const checked = ['true', 'yes'].includes(norm(value));
      if (node.checked !== checked) (visible(node) ? node : [...node.labels].find(visible) || node).click();
      return node.checked === checked;
    }
    let wanted = String(value);
    if (type === 'select-one') {
      const matches = [...node.options].filter((option) => option.value && !option.disabled &&
        (norm(option.label) === norm(value) || norm(option.value) === norm(value)));
      if (matches.length !== 1) return false;
      wanted = matches[0].value;
    } else if (node.maxLength > 0 && wanted.length > node.maxLength) {
      return false;
    }
    const prototype = type === 'select-one' ? HTMLSelectElement.prototype :
      type === 'textarea' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(node, wanted);
    node.dispatchEvent(new Event('input', { bubbles: true }));
    node.dispatchEvent(new Event('change', { bubbles: true }));
    return node.value === wanted;
  };

  if (action === 'fill') {
    const index = details.field - 1;
    const info = inventory[index];
    if (!info?.supported || details.label !== questionKey(info.label)) return status('field_identity_mismatch', summary);
    if (!setField(fieldEntries[index], details.value)) return status('field_not_changed', summary);
    return status('field_filled', { field: info.field, label: info.label });
  }

  if (action === 'autofill') {
    if (inlineError || invalidAnswers.length) return state();
    const filled = [];
    inventory.some((info, index) => {
      if (Date.now() >= deadline || !sameJob() || !visible(root)) return true;
      if (!info.supported || info.filled || info.type === 'checkbox') return false;
      const label = questionKey(info.label);
      const matches = details.answers.filter((answer) => answer.label === label);
      if (matches.length === 1 && setField(fieldEntries[index], matches[0].value)) {
        filled.push({ field: info.field, label: info.label, source: matches[0].source });
      }
      return hasInlineError();
    });
    return status('autofill_checked', { filled });
  }

  const current = state();
  if (action === 'advance' && current.status === 'ready_to_advance') {
    if (stepRecord.advanced && !stepRecord.validationRejected) return status('step_stalled', summary);
    sessionStorage.setItem(stepStorageKey, JSON.stringify({
      ...stepRecord, advanced: true, validationRejected: false, errorBefore: inlineErrorText,
    }));
    next[0].click();
    return status('step_clicked');
  }
  if (action === 'submit' && current.status === 'ready_to_submit') {
    recordAttempt();
    submit[0].click();
    return status('submit_clicked');
  }
  return current;
}

module.exports = formAction;
