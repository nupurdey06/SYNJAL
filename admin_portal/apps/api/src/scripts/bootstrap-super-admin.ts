/**
 * One-off: provision the first Super Admin (Supabase Auth user + authority_profiles row).
 *
 *   npm --workspace=apps/api run bootstrap-super-admin -- --email you@example.com            # dry run (no writes)
 *   npm --workspace=apps/api run bootstrap-super-admin -- --email you@example.com --apply    # writes
 *
 * The password is read from SYNJAL_SUPER_ADMIN_PASSWORD (root .env). It is never printed or logged.
 * Idempotent: re-running with the same email changes nothing. Additive only (no DELETE of existing data);
 * the only delete is rolling back the Auth user this very run created if the profile write fails.
 */
import { supabaseAdmin } from '../lib/supabase.js';

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const value = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const email = value('email')?.trim().toLowerCase();
const fullName = value('name')?.trim() || 'Super Admin';
const apply = flag('apply');
const password = process.env.SYNJAL_SUPER_ADMIN_PASSWORD;

if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error('Provide a valid --email.');
  process.exit(1);
}
if (apply && (!password || password.length < 12)) {
  console.error('SYNJAL_SUPER_ADMIN_PASSWORD must be set in the root .env and be at least 12 characters.');
  process.exit(1);
}

const { data: list, error: listErr } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
if (listErr) throw new Error(`Cannot list auth users: ${listErr.message}`);
const existingAuth = list.users.find((u) => u.email?.toLowerCase() === email);

const findAuthority = async (authUserId: string) => {
  const { data, error } = await supabaseAdmin.from('authority_profiles').select('id, role').eq('auth_user_id', authUserId).maybeSingle();
  if (error) throw new Error(`Cannot read authority_profiles (is the portal migration applied?): ${error.message}`);
  return data as { id: string; role: string } | null;
};

// Farmer accounts live in user_profiles; they are never converted. authority_profiles is the only portal identity.
if (existingAuth) {
  const { data: farmerRow, error } = await supabaseAdmin.from('user_profiles').select('id').eq('auth_user_id', existingAuth.id).maybeSingle();
  if (error) throw new Error(`Cannot read user_profiles: ${error.message}`);
  if (farmerRow) {
    console.error('This email belongs to a farmer account. Use a different email.');
    process.exit(1);
  }
}

const existingAuthority = existingAuth ? await findAuthority(existingAuth.id) : null;
console.log(`Auth user exists: ${Boolean(existingAuth)} | authority profile exists: ${Boolean(existingAuthority)}`);
if (existingAuthority) {
  console.log(`Already provisioned (role=${existingAuthority.role}). Nothing to do.`);
  process.exit(0);
}

if (!apply) {
  console.log(`DRY RUN. Would ${existingAuth ? 'reuse the auth user' : 'create the auth user (email pre-confirmed)'} and insert an authority_profiles row with role=super_admin for ${email}. Re-run with --apply.`);
  process.exit(0);
}

let authUserId = existingAuth?.id;
let createdAuth = false;
if (!authUserId) {
  const { data, error } = await supabaseAdmin.auth.admin.createUser({ email, password: password!, email_confirm: true });
  if (error || !data.user) throw new Error(`Auth user creation failed: ${error?.message}`);
  authUserId = data.user.id;
  createdAuth = true;
  console.log('Created auth user.');
}

try {
  const { error } = await supabaseAdmin.from('authority_profiles').insert({
    auth_user_id: authUserId,
    email,
    full_name: fullName,
    role: 'super_admin',
    is_active: true,
  });
  if (error) throw new Error(error.message);
  console.log('Inserted authority_profiles row with role=super_admin.');
} catch (e) {
  if (createdAuth) {
    await supabaseAdmin.auth.admin.deleteUser(authUserId);
    console.error('Profile write failed; removed the auth user created by this run so nothing is half-provisioned.');
  }
  throw e;
}

console.log(`Super admin ready: ${email}. Sign in at /login with the password from SYNJAL_SUPER_ADMIN_PASSWORD.`);
