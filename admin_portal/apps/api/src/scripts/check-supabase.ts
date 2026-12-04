import { supabaseAdmin } from '../lib/supabase.js';

const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1 });
if (error) {
  console.error('Supabase connection failed:', error.message);
  process.exit(1);
}
console.log(`Supabase connection OK (auth reachable, sample users: ${data.users.length})`);
