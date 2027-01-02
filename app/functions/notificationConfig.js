const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { parseEnv } = require('node:util');

// CLI 15 discovers endpoints before it merges project dotenv into runtime env.
// Never load credentials from disk. Only use public deployment switches here.
function deploymentOptions(env = process.env, directory = __dirname) {
  const values = {};
  if (env.FUNCTIONS_CONTROL_API === 'true' && env.GCLOUD_PROJECT) {
    for (const file of ['.env', '.env.' + env.GCLOUD_PROJECT]) {
      try {
        Object.assign(values, parseEnv(readFileSync(join(directory, file), 'utf8')));
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
  }
  const read = key => (values[key] ?? env[key] ?? '').trim();
  const enabled = key => {
    const flag = read(key);
    if (flag && !['true', 'false'].includes(flag)) throw new Error(key + ' must be true or false');
    return flag === 'true';
  };
  const resend = enabled('NESTMATE_RESEND_ENABLED');
  const from = read('NESTMATE_EMAIL_FROM');
  if (resend && !from) throw new Error('Resend requires NESTMATE_EMAIL_FROM');
  const webhookSecret = enabled('NESTMATE_EMAIL_WEBHOOK_SECRET_ENABLED');
  const mail = enabled('NESTMATE_MAIL_COLLECTION_ENABLED');
  const webhook = read('NESTMATE_EMAIL_WEBHOOK_URL');
  if ([mail, resend, webhook].filter(Boolean).length > 1) throw new Error('Select only one email provider');
  if (webhook) {
    // Avoid exposing a malformed endpoint (which may contain a secret) in URL errors.
    const endpoint = URL.parse(webhook);
    if (endpoint?.protocol !== 'https:' || endpoint.username || endpoint.password) {
      throw new Error('Email webhook requires HTTPS without embedded credentials');
    }
  }
  return {
    chatPush: enabled('NESTMATE_CHAT_PUSH_ENABLED'),
    enforceAppCheck: enabled('NESTMATE_ENFORCE_APP_CHECK'),
    resend, from, webhookSecret,
    secrets: [
      ...(resend ? ['RESEND_API_KEY'] : []),
      ...(webhookSecret ? ['NESTMATE_EMAIL_WEBHOOK_SECRET'] : []),
    ],
  };
}

module.exports = { deploymentOptions };
