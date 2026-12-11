// Dá ou tira o acesso ao portal de moderação (custom claim `moderator`).
//
//   Emulador:  npm run dev:set-moderator -- pessoa@gmail.com [--remove]
//   Produção:  npm run admin:set-moderator -- pessoa@gmail.com [--remove]   (exige credencial do gcloud)
//
// A pessoa precisa ter entrado pelo menos uma vez (no app ou no portal) com
// essa conta Google, para existir no Auth.
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const PROJECT_ID = 'mynoobpro-26215';

async function main() {
  const isEmulator = !!process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const args = process.argv.slice(2);
  const email = args.find(a => !a.startsWith('--'));
  const remove = args.includes('--remove');

  if (!email) {
    console.error('Uso: set-moderator <email> [--remove] [--prod]');
    process.exit(1);
  }
  if (!isEmulator && !args.includes('--prod')) {
    console.error('FIREBASE_AUTH_EMULATOR_HOST não definido: isso mudaria o Auth de PRODUÇÃO. Passe --prod.');
    process.exit(1);
  }

  initializeApp(isEmulator ? { projectId: PROJECT_ID } : { projectId: PROJECT_ID, credential: applicationDefault() });
  const auth = getAuth();
  const user = await auth.getUserByEmail(email);
  // Mantém as outras claims, se um dia houver.
  const claims = { ...(user.customClaims ?? {}) };
  if (remove) {
    delete claims.moderator;
  } else {
    claims.moderator = true;
  }
  await auth.setCustomUserClaims(user.uid, claims);
  if (remove) {
    // Impede que o portal renove o token com a claim antiga. O ID token já
    // emitido ainda passa nas callables até expirar (até 1 h): as callables
    // não checam revogação, como as regras.
    await auth.revokeRefreshTokens(user.uid);
  }
  console.log(`${email} (${user.uid}): moderador = ${!remove}`);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
