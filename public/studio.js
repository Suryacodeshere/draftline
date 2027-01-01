const el = id => document.getElementById(id);
const form = el('form');
const purpose = el('purpose');
const recipient = el('recipient');
const subject = el('subject');
const message = el('message');
const fields = el('fields');
const editor = el('editor');
const copy = el('copy');
let config;
let previous = '';
let edited = false;
let copyTimer;

function readForm() {
  return {
    recipient_name: recipient.value.trim(),
    purpose: purpose.value.trim(),
    tone: form.querySelector('input[name=tone]:checked').value,
  };
}

function updateForm() {
  el('count').textContent = purpose.value.length.toLocaleString('en-US') + ' / 1,000';
  [...el('samples').children].forEach((button, i) => {
    button.setAttribute('aria-pressed', String(purpose.value === config.examples[i].purpose));
  });
  el('stale').hidden = !previous || JSON.stringify(readForm()) === previous;
  el('error').textContent = '';
}

function updateEditor() {
  const words = message.value.trim().match(/\S+/g)?.length || 0;
  el('words').textContent = words + (words === 1 ? ' word' : ' words') + ' · Editable';
  copy.disabled = fields.disabled || !subject.value.trim() || !message.value.trim();
  copy.querySelector('span').textContent = 'Copy email';
  el('status').textContent = '';
}

function fieldError(input, id, text = '') {
  el(id).textContent = text;
  input.setAttribute('aria-invalid', String(Boolean(text)));
}

function selectExample(example) {
  purpose.value = example.purpose;
  fieldError(purpose, 'purposeError');
  updateForm();
}

function reset() {
  if (edited && !confirm('Discard your edits and reset the form?')) return;
  form.reset();
  edited = false;
  previous = '';
  editor.hidden = true;
  el('empty').hidden = false;
  fieldError(recipient, 'nameError');
  fieldError(purpose, 'purposeError');
  if (config.preview) {
    recipient.value = 'Priya';
    selectExample(config.examples[0]);
  }
  subject.value = message.value = '';
  updateEditor();
  updateForm();
}

async function init() {
  el('clear').disabled = true;
  try {
    const response = await fetch('/config.json');
    if (!response.ok) throw new Error();
    config = await response.json();
  } catch {
    el('error').textContent = 'Could not connect to Draftline. Reload the page to try again.';
    return;
  }
  const { preview, examples } = config;
  el('mode').disabled = false;
  el('mode').classList.toggle('sample', preview);
  el('mode').querySelector('span').textContent = preview ? 'Sample mode' : 'Gemini live';
  el('mode-title').textContent = preview ? 'Using local samples' : 'Using Gemini';
  el('mode-text').textContent = preview
    ? 'Choose a sample purpose, enter a name and try different tones. This preview uses three local templates. To draft from a custom purpose, configure Gemini and run npm start.'
    : 'The purpose and tone go to Gemini. Draftline inserts the recipient name locally. Avoid sensitive details in the purpose and check the facts before using a draft.';
  el('mode').addEventListener('click', () => el('about').showModal());
  if (preview) {
    el('description').textContent = 'Choose one of three sample prompts and try a tone. This preview uses local templates.';
    el('privacy').textContent = 'Sample mode runs locally. No AI calls or emails are sent.';
    purpose.readOnly = true;
    el('regenerate').hidden = true;
  } else {
    el('privacy').textContent = 'Only purpose and tone go to Gemini. Draftline never sends email.';
  }
  examples.forEach(example => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = example.label;
    button.addEventListener('click', () => selectExample(example));
    el('samples').append(button);
  });
  fields.disabled = el('clear').disabled = false;
  reset();
}

form.addEventListener('input', event => {
  if (event.target === recipient) fieldError(recipient, 'nameError');
  if (event.target === purpose) fieldError(purpose, 'purposeError');
  updateForm();
});

function loading(busy) {
  fields.disabled = el('clear').disabled = el('regenerate').disabled = busy;
  el('submit').querySelector('span').textContent = busy ? 'Generating…' : 'Generate email';
  subject.readOnly = message.readOnly = busy;
  el('result').setAttribute('aria-busy', String(busy));
  if (busy) {
    copy.disabled = true;
    el('status').textContent = 'Preparing your draft…';
  } else updateEditor();
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (fields.disabled) return;
  el('error').textContent = '';
  const input = readForm();
  fieldError(recipient, 'nameError', input.recipient_name ? '' : 'Enter the recipient’s name.');
  fieldError(purpose, 'purposeError', input.purpose ? '' : 'Describe what the email should say.');
  if (!input.recipient_name || !input.purpose) {
    (input.recipient_name ? purpose : recipient).focus();
    return;
  }
  if (edited && !confirm('Replace your edited draft with a new one?')) return;
  loading(true);
  const body = JSON.stringify(input);
  try {
    const response = await fetch(config.endpoint, {
      method: 'POST', body, headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(20000),
    });
    const draft = await response.json();
    if (!response.ok) {
      el('error').textContent = draft.error?.message || 'Generation failed. Please try again.';
      return;
    }
    subject.value = draft.subject;
    message.value = draft.body;
    previous = body;
    edited = false;
    el('empty').hidden = true;
    editor.hidden = false;
    updateForm();
    if (window.matchMedia('(max-width: 760px)').matches) {
      el('result').scrollIntoView({ block: 'start' });
    }
    el('draft-title').focus({ preventScroll: true });
  } catch {
    el('error').textContent = 'Could not reach Draftline. Check the connection and try again.';
  } finally {
    loading(false);
    if (el('error').textContent) {
      el('error').scrollIntoView({ block: 'nearest' });
    }
  }
});

for (const field of [subject, message]) {
  field.addEventListener('input', () => {
    edited = true;
    updateEditor();
  });
}

copy.addEventListener('click', async () => {
  const text = 'Subject: ' + subject.value.trim() + '\n\n' + message.value.trim();
  try {
    await navigator.clipboard.writeText(text);
    copy.querySelector('span').textContent = 'Copied!';
    el('status').textContent = 'Subject and message copied.';
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copy.querySelector('span').textContent = 'Copy email';
      if (el('status').textContent === 'Subject and message copied.') el('status').textContent = '';
    }, 2200);
  } catch {
    message.select();
    el('status').textContent = 'Clipboard access is blocked. Copy the selected message and subject manually.';
  }
});
el('regenerate').addEventListener('click', () => form.requestSubmit());
el('clear').addEventListener('click', reset);
init();
