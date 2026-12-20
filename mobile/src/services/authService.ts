import { apiRequest } from './api';
import type { AuthUser, LoginResponse, SignupResponse } from '../types/auth';

export type SignupPayload = {
  fullName: string;
  email: string;
  phoneNumber: string;
  password: string;
  role: 'CUSTOMER' | 'TAILOR';
  audiences?: string[];
  categories?: string[];
  shopName?: string;
  experience?: number;
  specialization?: string;
};

export type UpdateUserPayload = {
  fullName?: string;
  email?: string;
  phoneNumber?: string;
  password?: string;
};

export type Registration = Omit<SignupPayload, 'password' | 'email'>;
export type GoogleDraft = { idToken: string; role: Registration['role']; email: string; fullName: string };
export const authService = {
  signup(payload: SignupPayload) {
    return apiRequest<SignupResponse>('/auth/signup', {
      method: 'POST',
      body: payload,
    });
  },

  previewGoogle(idToken: string, role: Registration['role']) {
    return apiRequest<Pick<GoogleDraft, 'email' | 'fullName'>>('/auth/cognito/preview', {
      method: 'POST',
      body: { idToken, role, intent: 'PREVIEW' },
    });
  },
  loginWithCognito(idToken: string, registration?: Registration) {
    return apiRequest<LoginResponse>('/auth/cognito', {
      method: 'POST',
      body: { ...registration, idToken, intent: registration ? 'REGISTER' : 'LOGIN' },
    });
  },

  login(email: string, password: string) {
    return apiRequest<LoginResponse>('/auth/login', {
      method: 'POST',
      body: { email, password },
    });
  },

  getCurrentUser(userId: number, token: string) {
    return apiRequest<AuthUser>(`/users/${userId}`, { token });
  },

  updateUser(userId: number, token: string, payload: UpdateUserPayload) {
    return apiRequest<AuthUser>(`/users/${userId}`, {
      method: 'PATCH',
      token,
      body: payload,
    });
  },

  deleteUser(userId: number, token: string) {
    return apiRequest<{ message: string }>(`/users/${userId}`, {
      method: 'DELETE',
      token,
    });
  },
};
