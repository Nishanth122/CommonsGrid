/**
 * Backend-only Admin Custom Claim management script (grant or revoke).
 * Run securely from your admin terminal with GOOGLE_APPLICATION_CREDENTIALS set:
 *   node functions/scripts/grant-admin.mjs grant  makamnishant@gmail.com
 *   node functions/scripts/grant-admin.mjs revoke other@example.com
 */
import admin from 'firebase-admin';

const arg1 = process.argv[2];
const arg2 = process.argv[3];

const action = arg2 ? arg1 : 'grant';
const targetEmail = arg2 ? arg2 : arg1;

if (!targetEmail || !['grant', 'revoke'].includes(action)) {
  console.error('Usage: node functions/scripts/grant-admin.mjs [grant|revoke] <email>');
  process.exit(1);
}

admin.initializeApp({
  credential: admin.credential.applicationDefault(),
});

const user = await admin.auth().getUserByEmail(targetEmail);
const isAdmin = action === 'grant';
await admin.auth().setCustomUserClaims(user.uid, { admin: isAdmin });
await admin.auth().revokeRefreshTokens(user.uid);
console.log(
  `${isAdmin ? 'Granted' : 'Revoked'} Firebase Auth Custom Claim { admin: ${isAdmin} } for ${targetEmail} (uid: ${user.uid}).`
);
