import { apiRequest } from "./client";
import type {
  AiChatRequest,
  AiChatResult,
  AiSettings,
  SaveAiKeyResult,
} from "./types";

export async function getAiSettings(): Promise<AiSettings> {
  const response = await apiRequest<AiSettings>({
    method: "GET",
    url: "/api/ai/settings",
    timeout: 10_000,
  });

  return response.data;
}

export async function saveOpenRouterKey(apiKey: string): Promise<SaveAiKeyResult> {
  const response = await apiRequest<SaveAiKeyResult>({
    method: "PUT",
    url: "/api/ai/key",
    data: { apiKey },
    timeout: 30_000,
  });

  return response.data;
}

export async function deleteOpenRouterKey(): Promise<AiSettings> {
  const response = await apiRequest<AiSettings>({
    method: "DELETE",
    url: "/api/ai/key",
    timeout: 10_000,
  });

  return response.data;
}

export async function sendAiChat(input: AiChatRequest): Promise<AiChatResult> {
  const response = await apiRequest<AiChatResult>({
    method: "POST",
    url: "/api/ai/chat",
    data: input,
    timeout: 120_000,
  });

  return response.data;
}
