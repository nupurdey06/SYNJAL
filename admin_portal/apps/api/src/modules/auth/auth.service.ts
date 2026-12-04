import { AppError } from '../../common/errors/app-error.js';
import { authRepository } from './auth.repository.js';
import type { AuthContext } from './auth.types.js';
import { ROLE_PERMISSIONS, isRole } from './permissions.js';

export const authService = {
  /** Verifies the bearer token with Supabase Auth and builds the trusted context. Throws 401/403. */
  async authenticate(token: string): Promise<AuthContext> {
    const user = await authRepository.verifyAccessToken(token);
    if (!user) throw AppError.unauthorized('Invalid or expired session', 'INVALID_TOKEN');

    const profile = await authRepository.findAuthorityByAuthUserId(user.id);
    // Farmers share auth.users but have no authority_profiles row, so they are never portal users.
    // The role comes only from authority_profiles (service-role-write); user_profiles.role is client-writable and ignored.
    if (!profile || !isRole(profile.role)) {
      throw AppError.forbidden('This account is not authorised for the authority portal', 'ACCOUNT_NOT_AUTHORISED');
    }
    if (!profile.is_active) {
      throw AppError.forbidden('This account has been deactivated', 'ACCOUNT_DEACTIVATED');
    }
    if (profile.role !== 'super_admin' && !profile.district_id) {
      throw AppError.forbidden('No jurisdiction has been assigned to this account', 'NO_JURISDICTION');
    }

    return {
      authUserId: user.id,
      profileId: profile.id,
      email: user.email ?? profile.email,
      fullName: profile.full_name,
      role: profile.role,
      permissions: new Set(ROLE_PERMISSIONS[profile.role]),
      districtId: profile.role === 'super_admin' ? null : profile.district_id,
    };
  },
};
