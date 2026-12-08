import axios, { type AxiosError, type AxiosRequestConfig } from "axios";
import type { ApiErrorBody, PaginationMeta } from "./types";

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

http.interceptors.response.use(
  (response) => response,
  (error: AxiosError<ApiErrorBody>) => {
    if (error.response) {
      const body = error.response.data;
      const apiError = body?.error;
      throw new ApiError(
        apiError?.message ?? "The API returned an unexpected error.",
        apiError?.code ?? `HTTP_${error.response.status}`,
        error.response.status,
        apiError?.details,
      );
    }

    if (error.code === "ECONNABORTED") {
      throw new ApiError(
        "The request timed out. The backend may still be analyzing a large repository.",
        "REQUEST_TIMEOUT",
      );
    }

    throw new ApiError(
      `Unable to reach the Repo Detective API at ${API_BASE_URL}. Make sure the backend is running.`,
      "NETWORK_ERROR",
    );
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
