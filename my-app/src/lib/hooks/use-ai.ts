"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  deleteOpenRouterKey,
  getAiSettings,
  saveOpenRouterKey,
  sendAiChat,
} from "@/lib/api/ai";

export const aiKeys = {
  settings: ["ai", "settings"] as const,
};

export function useAiSettings(enabled: boolean) {
  return useQuery({
    queryKey: aiKeys.settings,
    queryFn: getAiSettings,
    enabled,
    retry: false,
    staleTime: 30_000,
  });
}

export function useSaveAiKey() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: saveOpenRouterKey,
    onSuccess: (result) => {
      queryClient.setQueryData(aiKeys.settings, result.settings);
    },
  });
}

export function useDeleteAiKey() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteOpenRouterKey,
    onSuccess: (settings) => {
      queryClient.setQueryData(aiKeys.settings, settings);
    },
  });
}

export function useAiChat() {
  return useMutation({
    mutationFn: sendAiChat,
  });
}
