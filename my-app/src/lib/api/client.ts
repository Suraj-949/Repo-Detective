import axios, {
  type AxiosError,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from "axios";
import type {
  ApiErrorBody,
  AuthSessionResponse,
  PaginationMeta,
} from "./types";

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:5000"
).replace(/\/+$/, "");

export class ApiError extends Error {
  readonly code: string;
  readonly status: number | undefined;
  readonly details: unknown;

  constructor(message: string, code: string, status?: number, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
}

export const http = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30_000,
  headers: { Accept: "application/json" },
});

let accessToken: string | null = null;
let refreshInFlight: Promise<AuthSessionResponse> | null = null;
let logoutInFlight = false;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

function isAuthEndpoint(url: string | undefined): boolean {
  return Boolean(url && /\/api\/auth\/(refresh|logout)(?:\?|$)/.test(url));
}

function isAccessTokenFailure(error: AxiosError<ApiErrorBody>): boolean {
  const code = error.response?.data?.error?.code;
  return code === "AUTHENTICATION_REQUIRED" || code === "INVALID_ACCESS_TOKEN";
}

function normalizeApiError(error: AxiosError<ApiErrorBody>): ApiError {
  if (error.response) {
    const body = error.response.data;
    const apiError = body?.error;
    return new ApiError(
      apiError?.message ?? "The API returned an unexpected error.",
      apiError?.code ?? `HTTP_${error.response.status}`,
      error.response.status,
      apiError?.details,
    );
  }

  if (error.code === "ECONNABORTED") {
    return new ApiError(
      "The request timed out. The backend may still be analyzing a large repository.",
      "REQUEST_TIMEOUT",
    );
  }

  return new ApiError(
    `Unable to reach the Repo Detective API at ${API_BASE_URL}. Make sure the backend is running.`,
    "NETWORK_ERROR",
  );
}

function requestWithCredentials(
  config: AxiosRequestConfig,
): Promise<{ data: { success: true; data: AuthSessionResponse } }> {
  return axios.request({
    ...config,
    baseURL: API_BASE_URL,
    withCredentials: true,
    headers: {
      Accept: "application/json",
      ...config.headers,
    },
  });
}

export function refreshAuthSession(): Promise<AuthSessionResponse> {
  if (!refreshInFlight) {
    refreshInFlight = requestWithCredentials({
      method: "POST",
      url: "/api/auth/refresh",
    })
      .then((response) => {
        const session = response.data.data;
        setAccessToken(session.accessToken);
        return session;
      })
      .catch((error: unknown) => {
        setAccessToken(null);
        throw error instanceof ApiError
          ? error
          : axios.isAxiosError<ApiErrorBody>(error)
            ? normalizeApiError(error)
            : error;
      })
      .finally(() => {
        refreshInFlight = null;
      });
  }

  return refreshInFlight;
}

export async function logoutAuthSession(): Promise<void> {
  logoutInFlight = true;
  try {
    await requestWithCredentials({
      method: "POST",
      url: "/api/auth/logout",
    });
  } catch (error) {
    if (axios.isAxiosError<ApiErrorBody>(error)) {
      throw normalizeApiError(error);
    }
    throw error;
  } finally {
    setAccessToken(null);
    logoutInFlight = false;
  }
}

http.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (accessToken) {
    config.headers.set("Authorization", `Bearer ${accessToken}`);
  }
  return config;
});

http.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiErrorBody>) => {
    const originalRequest = error.config as
      | (InternalAxiosRequestConfig & { _authRetry?: boolean })
      | undefined;

    if (
      error.response?.status === 401 &&
      isAccessTokenFailure(error) &&
      originalRequest &&
      !originalRequest._authRetry &&
      !isAuthEndpoint(originalRequest.url) &&
      !logoutInFlight
    ) {
      originalRequest._authRetry = true;
      try {
        await refreshAuthSession();
        return http.request(originalRequest);
      } catch {
        setAccessToken(null);
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("repo-detective:auth-expired"));
        }
      }
    }

    throw normalizeApiError(error);
  },
);

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }

  if (error instanceof Error) {
    return new ApiError(error.message, "UNKNOWN_ERROR");
  }

  return new ApiError("An unknown error occurred.", "UNKNOWN_ERROR");
}

export async function apiRequest<T>(
  config: AxiosRequestConfig,
): Promise<ApiSuccess<T>> {
  const response = await http.request<ApiSuccess<T>>(config);
  return response.data;
}
