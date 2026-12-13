const jobAction = (page, request, action, details = {}) => page.evaluate((args) => {
  const { jobId, review, deadline, action, details } = args;
  const status = (code, extra = {}) => ({ status: code, ...extra });
  const url = new URL(location.href);
  const inSearch = /^\/jobs\/search(?:-results)?\/?$/.test(url.pathname);
  const sameJob = () => {
    const current = new URL(location.href);
    const ids = current.searchParams.getAll('currentJobId');
    return current.origin === 'https://www.linkedin.com' && (current.pathname.replace(/\/$/, '') === `/jobs/view/${jobId}`
      ? ids.every((id) => id === jobId)
      : /^\/jobs\/search(?:-results)?\/?$/.test(current.pathname) && ids.length === 1 && ids[0] === jobId);
  };
  const norm = (value) => String(value || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const visible = (node) => Boolean(node && node.getClientRects().length &&
    getComputedStyle(node).visibility === 'visible' && !node.closest('[hidden]'));
  const all = (root, selector) => Array.from(root.querySelectorAll(selector)).filter(visible);
  const text = (node) => (node?.innerText || '').trim();
  const name = (node) => norm(node.getAttribute('aria-label') || text(node));
  const enabled = (node) => !node.disabled && !node.closest('[aria-disabled="true"], [inert]');
  const buttons = (root, pattern) => all(root, 'button, [role="button"]').filter((node) => pattern.test(name(node)));
  const applyPattern = /^easy apply(?: to this job)?$/i;

  if (url.origin !== 'https://www.linkedin.com') return status('unexpected_site');
  if (/^\/(checkpoint|challenge|captcha|login|uas|authwall)(\/|$)/i.test(url.pathname) ||
      document.querySelector('iframe[src*="captcha" i], iframe[src*="arkoselabs" i], iframe[src*="turnstile" i], iframe[title*="security verification" i], #challenge-dialog, #captcha-container, [data-sitekey]')) {
    return status('human_intervention_required');
  }
  if (!sameJob()) return status('job_identity_mismatch');
  const ats = url.searchParams.get('applicantTrackingSystemName');
  if (ats && norm(ats) !== 'linkedin') return status('external_application_system');
  if (Date.now() >= deadline) return status('action_timeout');

  const storageKey = 'jat:reviewed-job';
  const attemptKey = `jat:submission-attempt:${jobId}`;
  const receipt = () => localStorage.getItem(attemptKey);
  const reviewed = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
  const hasReview = reviewed?.id === jobId && reviewed.token === review;
  const main = all(document, 'main, [role="main"]').find((node) => node.querySelector('a[href*="/company/"], h1'));
  if (!main) return status('job_loading');

  // The modern LinkedIn header puts the title in a paragraph, not an h1.
  const [titleHint, companyHint] = document.title.split(' | ').map((part) => part.trim());
  const titles = 'h1, [role="heading"][aria-level="1"], p';
  const descriptionSelector = '#job-details, .jobs-description-content__text, .jobs-description__content';
  const aboutPrefix = '[componentkey^="JobDetails_AboutTheJob_"]';
  const aboutSlots = all(main, aboutPrefix);
  const slot = aboutSlots.find((node) => node.getAttribute('componentkey') === `JobDetails_AboutTheJob_${jobId}`);
  if (aboutSlots.length && (aboutSlots.length !== 1 || !slot)) return status('job_identity_mismatch');
  if (inSearch && !slot) return status('job_loading');
  let listing = main;
  if (slot) {
    listing = slot.parentElement;
    while (listing && listing !== main && !all(listing, titles).some((node) => !slot.contains(node) && norm(text(node)) === norm(titleHint))) {
      listing = listing.parentElement;
    }
    if (!listing || (inSearch && listing === main)) return status('job_loading');
  }
  const titleNodes = all(listing, titles).filter((node) => !slot?.contains(node));
  const titleNode = titleNodes.find((node) => titleHint && norm(text(node)) === norm(titleHint)) ||
    titleNodes.find((node) => node.matches('h1, [role="heading"][aria-level="1"]'));
  const title = text(titleNode);
  let header;
  let company = '';
  const descriptionLabel = /^(?:about the job|job description)$/i;
  const heading = 'h1,h2,h3,h4,[role="heading"],p,strong';
  const headerBoundary = titleNode?.closest('header, .jobs-unified-top-card, .job-details-jobs-unified-top-card__container');
  const applyOrStatus = /^(?:easy apply(?: to this job)?|apply(?: now| on company website)?|view application)$/i;
  const appliedPattern = /^(?:applied(?: on .+| \d+\s*(?:[smhdw]|\w+)(?: ago)?)?|you applied(?: on .+)?|application (?:submitted|sent)|view application)$/i;
  for (let node = titleNode, depth = 0; node && node !== main && depth < 9; node = node.parentElement, depth += 1) {
    if (node.querySelector(`${aboutPrefix}, ${descriptionSelector}, aside, footer, [role="button"]:has(button[aria-label^="Dismiss "])`) ||
        all(node, heading).some((element) => descriptionLabel.test(text(element)))) break;
    const names = all(node, 'a[href*="/company/"], .job-details-jobs-unified-top-card__company-name')
      .map(text).filter(Boolean);
    const distinct = [...new Set(names)];
    if (distinct.length === 1 && (!companyHint || norm(companyHint) === norm(distinct[0]))) {
      header ||= node;
      company = distinct[0];
      if (buttons(node, applyOrStatus).length || all(node, 'button, a, p, span, time').some((element) => appliedPattern.test(text(element)))) {
        header = node;
        break;
      }
    }
    if (node === headerBoundary) break;
  }
  if (!title || !company || !header || (titleHint && norm(titleHint) !== norm(title))) return status('job_loading');
  if ([...header.querySelectorAll('a[href*="/jobs/view/"]')].some((link) => {
    const id = new URL(link.href).pathname.match(/^\/jobs\/view\/(\d+)\/?$/)?.[1];
    return id && id !== jobId;
  })) return status('job_identity_mismatch');

  // LinkedIn keeps an empty [role="dialog"] in the header for its search
  // suggestions. That is not a blocking dialog. Only count a painted dialog
  // outside the header/nav that has text or a control.
  const dialogLabel = (node) => (node.getAttribute('aria-label') || text(node) || '').replace(/\s+/g, ' ').trim();
  const dialogs = all(document, 'dialog[open], [role="dialog"]').filter((node) => {
    if (node.closest('header, [role="banner"], nav')) return false;
    const rect = node.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    return Boolean(dialogLabel(node)) || Boolean(node.querySelector('button, input, textarea, select, a[href]'));
  });
  const blockingDialogs = dialogs.map(dialogLabel).filter(Boolean).slice(0, 3);
  const applyDialogs = dialogs.filter((dialog) => /(?:^|\n)\s*Apply to\b/i.test(dialog.getAttribute('aria-label') || text(dialog)));
  const application = applyDialogs.length === 1 && applyDialogs[0];
  // The draft must name the same employer, not merely say "Apply to".
  const ownsApplication = application && [application.getAttribute('aria-label'), ...text(application).split('\n')].some((line) =>
    norm(line) === `apply to ${norm(company)}`) && [...application.querySelectorAll('a[href*="/jobs/view/"]')]
    .every((link) => new URL(link.href).pathname.replace(/\/$/, '') === `/jobs/view/${jobId}`);
  const applied = all(header, 'button, a, p, span, time').some((node) => appliedPattern.test(text(node)));
  if (action === 'verify') {
    // A global success modal can refer to a different job. Only accept the
    // Applied state in this job's own header, or verify its ID in the tracker.
    if (applied && !applyDialogs.length) return status('submitted', { verifiedBy: 'job_page' });
    return status('submission_unverified');
  }

  if (action === 'review') {
    if (applyDialogs.length) return status('application_open');
    if (slot && !text(slot)) {
      if (details.reveal) slot.scrollIntoView({ block: 'center', behavior: 'instant' });
      return status('description_unavailable', {
        title, company, applied,
        reason: details.reveal ? 'description_revealed' : document.hidden ? 'open_job_tab_in_chrome_to_load_description' : 'description_not_loaded',
      });
    }
    const about = all(slot || listing, heading).find((node) => descriptionLabel.test(text(node)));
    let description = all(slot || listing, descriptionSelector)[0] || slot;
    if (!description && about) {
      for (let node = about.parentElement; node && node !== main; node = node.parentElement) {
        if (text(node).length > text(about).length + 15) {
          description = node;
          break;
        }
      }
    }
    if (!text(description) || descriptionLabel.test(text(description))) return status('description_unavailable', { title, company, applied });
    const expand = buttons(slot || description.parentElement || description,
      /^(?:(?:see|show|read) more|(?:\.{3}|\u2026)\s*more|(?:see|expand) (?:the |full )?(?:job )?description)$/i)
      .filter((button) => button.getAttribute('aria-expanded') !== 'true');
    if (expand.length) {
      if (!details.expand || expand.length !== 1 || !enabled(expand[0]) || dialogs.length) {
        return status('description_collapsed', { title, company, applied });
      }
      expand[0].click();
      return status('description_expanding');
    }
    const token = crypto.randomUUID();
    sessionStorage.setItem(storageKey, JSON.stringify({ id: jobId, token, title, company, stage: 'reviewed' }));
    return status('reviewed', {
      title, company, url: `https://www.linkedin.com/jobs/view/${jobId}/`, description: text(description), applied,
      listingDetails: text(header).split('\n').map((line) => line.trim()).filter(Boolean),
      easyApply: buttons(header, applyPattern).length === 1,
      review: token,
    });
  }

  if (!hasReview || norm(reviewed.title) !== norm(title) || norm(reviewed.company) !== norm(company)) {
    return status('review_required');
  }
  const pendingJobId = localStorage.getItem('jat:pending-submission');
  if (pendingJobId || receipt()) {
    if (!pendingJobId && applied) return status('already_applied', { verifiedBy: 'job_page' });
    return status('submission_unverified', { reason: 'prior_attempt_verify_only', pendingJobId: pendingJobId || jobId });
  }
  if (applied) return status('already_applied', { verifiedBy: 'job_page' });

  if (action === 'open') {
    if (applyDialogs.length) return status(ownsApplication && reviewed.stage === 'form' ? 'form_open' : 'form_identity_mismatch');
    if (dialogs.length) return status('manual_step', { reason: 'blocking_dialog', blockingDialogs });
    if (reviewed.stage !== 'reviewed') return status('manual_step', { reason: 'form_already_opened_or_closed' });
    const [button, duplicate] = buttons(header, applyPattern);
    if (duplicate) return status('ambiguous_easy_apply');
    if (!button) return status('easy_apply_unavailable');
    if (!enabled(button)) return status('manual_step', { reason: 'easy_apply_disabled' });
    sessionStorage.setItem(storageKey, JSON.stringify({ ...reviewed, stage: 'form' }));
    button.click();
    return status('opening_form');
  }

  if (!applyDialogs.length) return status('form_not_visible');
  if (!ownsApplication || reviewed.stage !== 'form') return status('form_identity_mismatch');
  if (dialogs.some((dialog) => dialog !== application && !application.contains(dialog))) {
    return status('manual_step', { reason: 'blocking_dialog', blockingDialogs });
  }

  if (action === 'form-status') return status('form_open');

  const formRuntime = /* TASK_FORM_RUNTIME */ null;
  if (!formRuntime) return status('task_failed', { reason: 'form_runtime_unavailable' });
  return formRuntime(application, args, {
    all, buttons, enabled, name, norm, status, text, visible,
    sameJob,
    recordAttempt: () => {
      localStorage.setItem('jat:pending-submission', jobId);
      localStorage.setItem(attemptKey, String(Date.now()));
    },
    stepStorageKey: `jat:form-step:${jobId}:${review}`,
  });
}, { jobId: request.jobId, review: request.review, deadline: request.deadline, action, details });
