const reviewJob = async (page, request) => {
  const stop = await beforeNavigation(page);
  if (stop) return stop;
  // In the extension's background tab, LinkedIn can leave the job description
  // skeleton mounted indefinitely even after the title has loaded.
  if (await page.evaluate(() => document.visibilityState === 'hidden')) await page.bringToFront();
  if (!isJobPage(page, request.jobId)) await navigate(page, jobUrl(request.jobId));
  let reveal = true;
  const found = await observe(page, async () => {
    const state = await jobAction(page, request, 'review', { expand: true, reveal });
    if (state.reason === 'description_revealed') reveal = false;
    return state;
  }, ['job_loading', 'description_unavailable'], 7_000);
  if (found.status === 'description_expanding') {
    return observe(page, () => jobAction(page, request, 'review'), ['job_loading', 'description_collapsed', 'description_unavailable'], 3_000);
  }
  return found;
};

const openEasyApply = async (page, request) => {
  const opened = await jobAction(page, request, 'open');
  if (opened.status !== 'opening_form') return opened;
  const form = await observe(page, () => jobAction(page, request, 'form-status'), ['form_not_visible', 'job_loading'], 5_000);
  return ['form_not_visible', 'job_loading', 'page_changed'].includes(form.status)
    ? { status: 'opening_unverified', reason: 'inspect_same_job_do_not_reclick' } : form;
};

const fillStep = async (page, request) => {
  const initial = await jobAction(page, request, 'inspect');
  const autofill = request.task === 'autofill';
  if (!initial.step || (!autofill && initial.step !== request.step)) return initial.step ? { ...initial, status: 'form_step_changed' } : initial;
  if (autofill && initial.status !== 'needs_answers') return initial;
  const data = await readLocalData(request);
  const labels = new Set(initial.fields.filter(({ supported, filled }) => supported && !filled)
    .map(({ label }) => label.toLowerCase().trim().replace(/\s*\*$/, '').replace(/\s+/g, ' ')));
  const changed = await jobAction(page, request, request.task, {
    step: initial.step,
    ...(autofill ? { answers: data.filter(({ label }) => labels.has(label)) } : { field: request.field, label: data.label, value: data.value }),
  });
  if (!['autofill_checked', 'field_filled'].includes(changed.status)) return changed;
  await page.waitForTimeout(200);
  const current = await jobAction(page, request, 'inspect');
  return { ...current, autofilled: changed.filled, repaired: autofill ? undefined : changed.label };
};

const advanceForm = async (page, request) => {
  const clicked = await jobAction(page, request, 'advance', { step: request.step });
  if (clicked.status !== 'step_clicked') return clicked;
  const updated = await observe(page, async () => {
    const state = await jobAction(page, request, 'inspect');
    if (state.status !== 'field_validation_error' && state.step === request.step) return { ...state, status: 'step_stalled' };
    return state;
  }, ['step_stalled', 'job_loading', 'form_not_visible'], 4_000);
  return updated;
};

const submitForm = async (page, request) => {
  const clicked = await jobAction(page, request, 'submit', { step: request.step });
  if (clicked.status !== 'submit_clicked') return clicked;
  const confirmed = await observe(page, () => jobAction(page, request, 'verify'), ['submission_unverified', 'job_loading'], 3_500);
  return confirmed.status === 'submitted' ? confirmed : {
    status: 'submission_unverified', reason: confirmed.status === 'human_intervention_required' ? confirmed.status : 'verify_exact_id_do_not_resubmit',
  };
};

const scanTrackerTab = async (page) => {
  // Keep the draft and any post-submit confirmation in their original tab.
  if (page.url().startsWith(`${LINKEDIN}/`) && await siteStatus(page) === 'human_intervention_required') {
    return { status: 'unknown', count: null, reason: 'challenge', jobs: [], pagesScanned: 0 };
  }
  const tracker = await page.context().newPage();
  try {
    return await verifyTracker(tracker);
  } finally {
    await tracker.close();
  }
};

const verifyJob = async (page, request) => {
  const currentJob = isJobPage(page, request.jobId);
  const site = currentJob ? await jobAction(page, request, 'verify') : null;
  if (site?.status === 'human_intervention_required') return site;
  const tracker = await scanTrackerTab(page);
  const inTracker = tracker.jobs?.some(({ id }) => id === request.jobId) || false;
  const verified = inTracker || site?.status === 'submitted';
  if (verified && page.url().startsWith(`${LINKEDIN}/`)) {
    await page.evaluate((id) => {
      if (location.origin !== 'https://www.linkedin.com') return;
      localStorage.setItem(`jat:submission-verified:${id}`, String(Date.now()));
      if (localStorage.getItem('jat:pending-submission') === id) localStorage.removeItem('jat:pending-submission');
    }, request.jobId).catch(() => {});
  }
  return {
    status: verified ? 'submitted' : 'submission_unverified',
    verifiedBy: verified ? [inTracker ? 'applied_tracker' : null, site?.verifiedBy].filter(Boolean) : [],
    tracker: { status: tracker.status, reason: tracker.reason, count: tracker.count, pagesScanned: tracker.pagesScanned, inTracker },
  };
};
