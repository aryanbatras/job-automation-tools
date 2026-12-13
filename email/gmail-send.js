async (page, options) => {
  const option = options && typeof options === 'object' ? options : {};
  const to = String(option.to || '').trim();
  const bcc = String(option.bcc || '').trim();
  const subject = String(option.subject || '').trim();
  const message = String(option.body || option.message || '');
  const attachments = Array.isArray(option.attachments) ? option.attachments.filter(Boolean) : [];
  if (!to || !subject || !message) {
    return {
      status: 'invalid_options',
      missing: [!to && 'to', !subject && 'subject', !message && 'message'].filter(Boolean),
    };
  }

  const splitAddresses = (value) =>
    String(value || '')
      .split(/[,;]/)
      .map((part) => part.trim())
      .filter(Boolean);

  const challenge = await page
    .locator(
      'iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="turnstile"], [class*="captcha" i], [data-sitekey]',
    )
    .count();
  if (challenge > 0) return { status: 'human_intervention_required', reason: 'captcha_detected' };

  await page
    .goto('https://mail.google.com/mail/u/0/#inbox?compose=new', { waitUntil: 'domcontentloaded', timeout: 45000 })
    .catch(() => {});
  if (/^https:\/\/accounts\.google\.com\//.test(page.url())) return { status: 'needs_login' };
  if (!/^https:\/\/mail\.google\.com\//.test(page.url())) {
    return { status: 'not_ready', reason: 'gmail_not_open' };
  }

  const subjectBox = page.locator('input[name="subjectbox"]').last();
  try {
    await subjectBox.waitFor({ state: 'visible', timeout: 45000 });
  } catch {
    return { status: 'not_ready', reason: 'compose_missing' };
  }
  const dialog = subjectBox.locator('xpath=ancestor::div[@role="dialog"][1]');
  const scope = (await dialog.count()) > 0 ? dialog : page.locator('body');

  const toField = scope.locator('input[aria-label^="To" i], textarea[name="to"], input[name="to"]').first();
  if ((await toField.count()) === 0) return { status: 'not_ready', reason: 'to_field_missing' };
  await toField.click();
  for (const address of splitAddresses(to)) {
    await page.keyboard.type(address, { delay: 15 });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
  }

  const bccAddresses = splitAddresses(bcc);
  if (bccAddresses.length > 0) {
    let bccField = scope.locator('input[aria-label^="Bcc" i], textarea[name="bcc"], input[name="bcc"]').first();
    if ((await bccField.count()) === 0 || !(await bccField.isVisible().catch(() => false))) {
      const toggle = scope.getByText('Bcc', { exact: true }).first();
      if ((await toggle.count()) > 0) {
        await toggle.click().catch(() => {});
        await page.waitForTimeout(300);
      }
      bccField = scope.locator('input[aria-label^="Bcc" i], textarea[name="bcc"], input[name="bcc"]').first();
    }
    if ((await bccField.count()) === 0) return { status: 'not_ready', reason: 'bcc_field_missing' };
    await bccField.click();
    for (const address of bccAddresses) {
      await page.keyboard.type(address, { delay: 15 });
      await page.keyboard.press('Enter');
      await page.waitForTimeout(200);
    }
  }

  await subjectBox.fill(subject);

  const bodyField = scope
    .locator('div[aria-label="Message Body"], div[aria-label*="Message Body" i], div[role="textbox"][contenteditable="true"]')
    .first();
  if ((await bodyField.count()) === 0) return { status: 'not_ready', reason: 'body_field_missing' };
  await bodyField.click();
  await page.keyboard.insertText(message);

  if (attachments.length > 0) {
    // The Chrome extension blocks DOM.setFileInputFiles, so attach by handing
    // Gmail's own file input a File built from base64 bytes and firing change.
    const fileInput = scope.locator('input[type="file"], input[name="Filedata"]').first();
    if ((await fileInput.count()) === 0) return { status: 'attachment_failed', reason: 'file_input_missing' };
    for (const file of attachments) {
      const name = String(file && file.name ? file.name : '');
      const data = String(file && file.data ? file.data : '');
      if (!name || !data) return { status: 'attachment_failed', reason: 'attachment_not_embedded', file: name };
      const injected = await fileInput
        .evaluate((node, payload) => {
          const bin = atob(payload.data);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
          const blob = new File([bytes], payload.name, { type: payload.mimeType || 'application/octet-stream' });
          const transfer = new DataTransfer();
          transfer.items.add(blob);
          node.files = transfer.files;
          node.dispatchEvent(new Event('change', { bubbles: true }));
          return node.files.length;
        }, { name, data, mimeType: String(file.mimeType || '') })
        .catch(() => 0);
      if (injected !== 1) return { status: 'attachment_failed', reason: 'inject_failed', file: name };
      const probe = name.slice(0, 18);
      const attached = await page
        .waitForFunction(
          ({ needle }) => {
            const dialog = document.querySelector('div[role="dialog"]');
            const text = dialog ? dialog.innerText : document.body.innerText;
            return text.includes(needle);
          },
          { needle: probe },
          { timeout: 60000 },
        )
        .then(() => true)
        .catch(() => false);
      if (!attached) return { status: 'attachment_failed', file: name };
    }
  }

  const chipEmails = await scope
    .locator('[email], [data-hovercard-id]')
    .evaluateAll((nodes) =>
      nodes
        .map((node) => node.getAttribute('email') || node.getAttribute('data-hovercard-id') || '')
        .filter((value) => value.includes('@'))
        .map((value) => value.toLowerCase()),
    );
  const expected = [...splitAddresses(to), ...bccAddresses].map((value) => value.toLowerCase());
  const missing = expected.filter((address) => !chipEmails.includes(address));
  if (missing.length > 0) {
    return { status: 'recipient_not_set', missing };
  }
  if ((await subjectBox.inputValue()) !== subject) return { status: 'compose_mismatch', field: 'subject' };

  const sendButton = scope.locator('div[role="button"][aria-label^="Send" i], button[aria-label^="Send" i]').first();
  if ((await sendButton.count()) === 0) return { status: 'send_button_missing' };
  await sendButton.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(500);

  await sendButton.scrollIntoViewIfNeeded().catch(() => {});
  await sendButton.click();
  const verified = await page
    .waitForFunction(() => /message sent|your message has been sent/i.test(document.body.innerText), null, {
      timeout: 30000,
    })
    .then(() => true)
    .catch(() => false);
  if (verified) return { status: 'sent', verified: true };
  const after = {
    url: page.url(),
    compose: await page.locator('input[name="subjectbox"]').count(),
    dialogs: await page.locator('div[role="dialog"]').count(),
    sendButtons: await scope.locator('[aria-label^="Send" i]').count(),
    attached: /attachment/i.test(await page.locator('body').innerText().catch(() => '')),
  };
  return { status: 'send_unverified', after };
}
