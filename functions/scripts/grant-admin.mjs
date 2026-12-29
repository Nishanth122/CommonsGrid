/**
 * Backend-only Admin Custom Claim assignment script.
 * Run securely from your admin terminal with GOOGLE_APPLICATION_CREDENTIALS set:
 *   node functions/scripts/grant-admin.mjs admin@commonsgrid.org
 *
 * Never assign admin privileges from client code or Firestore profile documents.
 */
import admin from 'firebase-admin';

const targetEmail = process.argv[2];
if (!targetEmail) {
  console.error('Usage: node functions/scripts/grant-admin.mjs <admin-email>');
  process.exit(1);
}

admin.initializeApp({
  credential: admin.credential.applicationDefault(),
});

const user = await admin.auth().getUserByEmail(targetEmail);
await admin.auth().setCustomUserClaims(user.uid, { admin: true });
console.log(`Granted Firebase Auth Custom Claim { admin: true } to ${targetEmail} (uid: ${user.uid}).`);
console.log('The user must sign out and sign back in (or refresh their ID token) for the claim to take effect.');
