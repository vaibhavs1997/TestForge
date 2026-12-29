import { httpClient } from './HttpClient';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  tenantId: string;
  role: string;
}

export interface AuthConfigResponse {
  loginRequired: boolean;
  registerAllowed: boolean;
  authEnabled: boolean;
}

export interface MeResponse {
  authenticated: boolean;
  subject: string;
  email?: string;
  displayName?: string;
  tenantId?: string;
  role?: string;
  projectIds?: string[] | '*';
  loginRequired?: boolean;
}

export interface LoginResponse {
  accessToken: string;
  expiresIn: string;
  user: AuthUser;
  welcomeEmailSent?: boolean;
}

export const authApi = {
  getConfig: () => httpClient.get<AuthConfigResponse>('/auth/config'),

  me: () => httpClient.get<MeResponse>('/me'),

  login: (email: string, password: string) =>
    httpClient.post<LoginResponse | { mfaRequired: true; challenge: string }>('/auth/login', { email, password }),

  completeMfa: (challenge: string, code: string) => httpClient.post<LoginResponse>('/auth/mfa', { challenge, code }),
  register: (input: {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    organizationName: string;
  }) => httpClient.post<LoginResponse | { verificationRequired: true }>('/auth/register', input),
};

export default authApi;
