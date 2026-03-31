/**
 * TuneMuse API client.
 *
 * Communicates with the backend using the native fetch API, providing type-safe request/response handling.
 * All API calls are routed through the /api/v1 prefix (Vite dev server proxies to the backend).
 */

import type {
  AudioFeatures,
  AnalyzeResponse,
  SessionListResponse,
  SessionDetail,
  AuthResponse,
  RegisterRequest,
  ErrorResponse,
} from '../types';

const API_BASE = '/api/v1';

/**
 * API request error class with user-friendly error messages.
 *
 * Thrown by the request() function when the backend returns a non-2xx status code.
 * Callers can use status / errorCode / details for fine-grained error handling.
 *
 * @example
 * ```ts
 * try {
 *   await submitFeatures(features, 'recording', 30);
 * } catch (err) {
 *   if (err instanceof ApiError && err.status === 401) {
 *     // Redirect to login page
 *   }
 * }
 * ```
 */
export class ApiError extends Error {
  status: number;
  errorCode: string;
  details?: Array<{ field: string; issue: string }>;

  constructor(
    status: number,
    errorCode: string,
    message: string,
    details?: Array<{ field: string; issue: string }>,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errorCode = errorCode;
    this.details = details;
  }
}

/**
 * Generic request handler with unified error handling and response parsing.
 *
 * - Automatically reads JWT token from localStorage and attaches it to the Authorization header
 * - Automatically sets Content-Type: application/json for non-FormData request bodies
 * - Parses all non-2xx responses into ApiError and throws
 *
 * @template T - Expected response body type
 * @param path - API path (without /api/v1 prefix), e.g., "/analyze"
 * @param options - Native fetch RequestInit configuration
 * @returns Parsed JSON response body
 * @throws {ApiError} When response status code is non-2xx
 */
async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  // Read JWT token from localStorage (stored automatically after login)
  const token = localStorage.getItem('tunemuse_token');
  const headers: Record<string, string> = {
    ...((options.headers as Record<string, string>) || {}),
  };

  // If logged in, attach Bearer token
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  // Only set Content-Type for JSON request bodies (FormData boundary is handled automatically by the browser)
  if (options.body && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  // Parse all non-2xx responses into ApiError
  if (!response.ok) {
    const errorBody: ErrorResponse = await response.json().catch(() => ({
      error: 'unknown_error',
      message: 'An unexpected error occurred. Please try again.',
    }));
    throw new ApiError(
      response.status,
      errorBody.error,
      errorBody.message,
      errorBody.details,
    );
  }

  return response.json();
}

// ---------------------------------------------------------------------------
// Analysis APIs
// ---------------------------------------------------------------------------

/**
 * Submit client-extracted audio features for vocal analysis and recommendations.
 *
 * After the client extracts audio features via Web Audio API, this endpoint sends
 * the features to the backend, which generates a vocal profile and recommendation list.
 *
 * @param features - Complete audio feature set extracted by the client
 * @param sourceType - Audio source: 'recording' (live recording) or 'upload' (file upload)
 * @param durationSeconds - Audio duration (seconds)
 * @returns Analysis response containing session ID, vocal profile, and recommendation list
 *
 * @example
 * ```ts
 * const result = await submitFeatures(audioFeatures, 'recording', 30);
 * console.log(result.vocal_profile.pitch.range_low); // "A2"
 * console.log(result.recommendations[0].genre);       // "Pop"
 * ```
 */
export async function submitFeatures(
  features: AudioFeatures,
  sourceType: 'recording' | 'upload',
  durationSeconds: number,
): Promise<AnalyzeResponse> {
  return request<AnalyzeResponse>('/analyze', {
    method: 'POST',
    body: JSON.stringify({
      source_type: sourceType,
      duration_seconds: durationSeconds,
      features,
    }),
  });
}

/**
 * Upload an audio file for server-side feature extraction and analysis.
 *
 * Uses FormData to upload the audio file; the backend handles feature extraction and analysis.
 * Suitable for scenarios where users upload existing audio files.
 *
 * @param file - User-selected audio file (supports wav, mp3, m4a, etc.)
 * @returns Analysis response containing session ID, vocal profile, and recommendation list
 *
 * @example
 * ```ts
 * const fileInput = document.querySelector('input[type="file"]');
 * const file = fileInput.files[0];
 * const result = await uploadAudio(file);
 * ```
 */
export async function uploadAudio(file: File): Promise<AnalyzeResponse> {
  const formData = new FormData();
  formData.append('file', file);

  return request<AnalyzeResponse>('/upload', {
    method: 'POST',
    body: formData,
  });
}

// ---------------------------------------------------------------------------
// Session History APIs
// ---------------------------------------------------------------------------

/**
 * Get the user's analysis history list.
 *
 * Supports pagination and sorting; returns the most recent 20 records in descending order by default.
 *
 * @param limit - Page size, default 20
 * @param offset - Pagination offset, default 0
 * @param sort - Sort order, 'asc' (ascending) or 'desc' (descending), default 'desc'
 * @returns Paginated session summary list
 *
 * @example
 * ```ts
 * // Get the first page (latest 20 records)
 * const page1 = await getSessionHistory();
 *
 * // Get the second page
 * const page2 = await getSessionHistory(20, 20);
 * ```
 */
export async function getSessionHistory(
  limit = 20,
  offset = 0,
  sort: 'asc' | 'desc' = 'desc',
): Promise<SessionListResponse> {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
    sort,
  });
  return request<SessionListResponse>(`/sessions?${params}`);
}

/**
 * Get full details of a single analysis session.
 *
 * Returns the complete vocal profile, recommendation list, and session metadata.
 *
 * @param id - Unique session ID
 * @returns Complete session detail (extends AnalyzeResponse with source, duration, and timestamps)
 *
 * @example
 * ```ts
 * const detail = await getSessionDetail('abc-123');
 * console.log(detail.vocal_profile.mood.label); // "calm"
 * ```
 */
export async function getSessionDetail(id: string): Promise<SessionDetail> {
  return request<SessionDetail>(`/sessions/${id}`);
}

// ---------------------------------------------------------------------------
// Auth APIs
// ---------------------------------------------------------------------------

/**
 * User registration.
 *
 * After successful registration, the JWT token is automatically stored in localStorage
 * and subsequent requests will include it.
 *
 * @param data - Registration info containing email, password, optional display_name and locale
 * @returns Authentication response containing user_id and token
 *
 * @example
 * ```ts
 * const auth = await register({
 *   email: 'user@example.com',
 *   password: 'securePassword123',
 *   display_name: 'Alice',
 *   locale: 'zh-CN',
 * });
 * console.log(auth.user_id); // "usr_..."
 * ```
 */
export async function register(data: RegisterRequest): Promise<AuthResponse> {
  const result = await request<AuthResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  localStorage.setItem('tunemuse_token', result.token);
  return result;
}

/**
 * User login.
 *
 * After successful login, the JWT token is automatically stored in localStorage
 * and subsequent requests will include it.
 *
 * @param email - User email
 * @param password - User password
 * @returns Authentication response containing user_id and token
 *
 * @example
 * ```ts
 * const auth = await login('user@example.com', 'securePassword123');
 * console.log(auth.token); // "eyJhbGciOi..."
 * ```
 */
export async function login(email: string, password: string): Promise<AuthResponse> {
  const result = await request<AuthResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  localStorage.setItem('tunemuse_token', result.token);
  return result;
}

/**
 * User logout (clears local token).
 *
 * Only clears the JWT token stored on the client; does not call a backend endpoint.
 * Callers should redirect to the login or home page after logout.
 */
export function logout(): void {
  localStorage.removeItem('tunemuse_token');
}

/**
 * Check if the user is logged in (local token exists).
 *
 * Note: Only checks if the token exists, does not verify whether the token is valid or expired.
 * To verify token validity, call a backend endpoint (e.g., get user info).
 *
 * @returns true if tunemuse_token exists in localStorage
 */
export function isAuthenticated(): boolean {
  return !!localStorage.getItem('tunemuse_token');
}
