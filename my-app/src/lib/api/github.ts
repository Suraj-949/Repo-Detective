import { apiRequest } from "./client";
import type {
  GithubAccessibleRepository,
  GithubAppConnectionStatus,
  GithubRepositoryPageMeta,
} from "./types";

export async function getGithubAppConnectionStatus(): Promise<GithubAppConnectionStatus> {
  const response = await apiRequest<GithubAppConnectionStatus>({
    method: "GET",
    url: "/api/auth/github-app/status",
  });
  return response.data;
}

export async function beginGithubAppConnection(): Promise<string> {
  const response = await apiRequest<{ authorizationUrl: string }>({
    method: "POST",
    url: "/api/auth/github-app/connect",
  });
  return response.data.authorizationUrl;
}

export async function beginGithubAppInstallation(): Promise<string> {
  const response = await apiRequest<{ installationUrl: string }>({
    method: "POST",
    url: "/api/auth/github-app/install",
  });
  return response.data.installationUrl;
}

export async function listGithubRepositories(
  page: number,
): Promise<{
  repositories: GithubAccessibleRepository[];
  meta: GithubRepositoryPageMeta;
}> {
  const response = await apiRequest<GithubAccessibleRepository[]>({
    method: "GET",
    url: "/api/github/repositories",
    params: { page },
  });

  return {
    repositories: response.data,
    meta: response.meta ?? { page, limit: 10, hasNextPage: false },
  };
}
