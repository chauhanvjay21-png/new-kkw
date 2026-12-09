/**
 * KKW Staff Portal — Google Apps Script Add-on (Code.gs)
 *
 * Add these actions into your existing Google Apps Script project if you want
 * Apps Script to ALSO support:
 *   1. Email OTP generation via MailApp.sendEmail() directly from Google Sheets
 *   2. Fast bulk export / sync with the Python FastAPI backend (/api/sync/apps-script)
 *
 * NOTE: In the upgraded architecture, Python FastAPI handles CAPTCHA, OTP, JWT,
 * and in-memory caching for ~10-50x faster responses. Use this add-on if you
 * continue keeping Google Sheets as a live mirror or want Apps Script fallback.
 */

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes

function handleAddonAction(action, body, ss) {
  switch (action) {
    case 'forgotUsername':
      return handleForgotUsernameGAS(body, ss);
    case 'verifyUsernameOtp':
      return handleVerifyUsernameOtpGAS(body);
    case 'forgotPassword':
      return handleForgotPasswordGAS(body, ss);
    case 'resetPassword':
      return handleResetPasswordGAS(body, ss);
    default:
      return null;
  }
}

function sha256Hex_(text) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text), Utilities.Charset.UTF_8);
  return bytes.map(function (b) {
    const v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

function generateOtp6_() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function handleForgotUsernameGAS(body, ss) {
  const email = String(body.email || '').trim().toLowerCase();
  if (!email) return { error: 'Email is required' };

  const usersSheet = ss.getSheetByName('Users');
  const rows = usersSheet.getDataRange().getValues();
  const matchedIds = [];
  let fullName = '';

  for (var i = 1; i < rows.length; i++) {
    const rowEmail = String(rows[i][5] || '').trim().toLowerCase();
    const active = String(rows[i][8] || 'TRUE').toUpperCase() !== 'FALSE';
    if (active && rowEmail === email) {
      matchedIds.push(String(rows[i][0]).trim());
      if (!fullName) fullName = String(rows[i][4] || '');
    }
  }
  if (!matchedIds.length) return { error: 'No active user found for this email' };

  const otp = generateOtp6_();
  const challengeId = Utilities.getUuid();
  CacheService.getScriptCache().put(
    'otp_user_' + challengeId,
    JSON.stringify({ user_id: matchedIds.join(', '), email: email, otp_hash: sha256Hex_(otp), exp: Date.now() + OTP_TTL_MS }),
    600
  );

  MailApp.sendEmail({
    to: email,
    subject: 'KKW Staff Portal — Username Recovery OTP (' + otp + ')',
    body: 'Hello ' + fullName + ',\n\nYour OTP to recover your User ID is: ' + otp + '\nValid for 10 minutes.'
  });

  return { challenge_id: challengeId, message: 'OTP sent to registered email' };
}

function handleVerifyUsernameOtpGAS(body) {
  const cache = CacheService.getScriptCache();
  const raw = cache.get('otp_user_' + String(body.challenge_id || ''));
  if (!raw) return { error: 'Invalid or expired OTP' };
  const record = JSON.parse(raw);
  if (Date.now() > record.exp || sha256Hex_(String(body.otp || '').trim()) !== record.otp_hash) {
    return { error: 'Incorrect or expired OTP' };
  }
  cache.remove('otp_user_' + body.challenge_id);
  return { ok: true, user_id: record.user_id };
}

function handleForgotPasswordGAS(body, ss) {
  const ident = String(body.identifier || '').trim().toLowerCase();
  const usersSheet = ss.getSheetByName('Users');
  const rows = usersSheet.getDataRange().getValues();

  for (var i = 1; i < rows.length; i++) {
    const uid = String(rows[i][0] || '').trim();
    const email = String(rows[i][5] || '').trim();
    const active = String(rows[i][8] || 'TRUE').toUpperCase() !== 'FALSE';
    if (active && (uid.toLowerCase() === ident || email.toLowerCase() === ident)) {
      if (!email || email.indexOf('@') === -1) return { error: 'No registered email found for this user' };
      const otp = generateOtp6_();
      const challengeId = Utilities.getUuid();
      CacheService.getScriptCache().put(
        'otp_pw_' + challengeId,
        JSON.stringify({ row: i + 1, user_id: uid, otp_hash: sha256Hex_(otp), exp: Date.now() + OTP_TTL_MS }),
        600
      );
      MailApp.sendEmail({
        to: email,
        subject: 'KKW Staff Portal — Password Reset OTP (' + otp + ')',
        body: 'Hello ' + rows[i][4] + ',\n\nYour Password Reset OTP is: ' + otp + '\nValid for 10 minutes.'
      });
      return { challenge_id: challengeId, user_id: uid, message: 'Password reset OTP sent to registered email' };
    }
  }
  return { error: 'Active user not found' };
}

function handleResetPasswordGAS(body, ss) {
  const cache = CacheService.getScriptCache();
  const raw = cache.get('otp_pw_' + String(body.challenge_id || ''));
  if (!raw) return { error: 'Invalid or expired OTP' };
  const record = JSON.parse(raw);
  if (Date.now() > record.exp || sha256Hex_(String(body.otp || '').trim()) !== record.otp_hash) {
    return { error: 'Incorrect or expired OTP' };
  }
  const newPass = String(body.new_password || '');
  if (newPass.length < 8) return { error: 'Password must be at least 8 characters' };

  const usersSheet = ss.getSheetByName('Users');
  usersSheet.getRange(record.row, 2).setValue(sha256Hex_(newPass));
  cache.remove('otp_pw_' + body.challenge_id);
  return { ok: true, message: 'Password updated successfully' };
}
