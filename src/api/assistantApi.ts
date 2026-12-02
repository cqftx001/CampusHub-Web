import { apiRequest } from "./apiClient";
import type { AssistantReply, HistoryMessage } from "../types/assistant";

export async function sendAssistantMessage(
  message: string,
): Promise<AssistantReply> {
  const response = await apiRequest<AssistantReply>("/api/assistant/chat", {
    method: "POST",
    body: JSON.stringify({ message }),
  });

  return response.data;
}

export async function getAssistantHistory(
  signal?: AbortSignal,
): Promise<HistoryMessage[]> {
  const response = await apiRequest<HistoryMessage[]>(
    "/api/assistant/history",
    { method: "GET", signal },
  );

  return response.data;
}

export async function clearAssistantHistory(): Promise<void> {
  await apiRequest<null>("/api/assistant/history", { method: "DELETE" });
}
