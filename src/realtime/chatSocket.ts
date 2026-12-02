import {
  Client,
  ReconnectionTimeMode,
  type IMessage,
} from "@stomp/stompjs";
import { restoreAccessToken } from "../api/apiClient";
import { accessTokenStore } from "../auth/accessTokenStore";
import type {
  ChatConnectionState,
  ChatMessage,
  SendMessageRequest,
  StompError,
} from "../types/chat";

/** Refresh the access token if it expires within this window before (re)connecting. */
const TOKEN_REFRESH_SKEW_MS = 30_000;

export interface ChatSocketListener {
  onMessage?: (message: ChatMessage) => void;
  onError?: (error: StompError) => void;
  onStateChange?: (state: ChatConnectionState) => void;
  /**
   * Fired after every successful STOMP CONNECT except the first one.
   * Pushes sent while we were offline are lost, so listeners must
   * catch up through REST (cursor = last message they have).
   */
  onReconnect?: () => void;
}

/**
 * One STOMP-over-WebSocket connection per signed-in tab.
 *
 * Auth: the browser WebSocket API cannot set an Authorization header on the
 * HTTP upgrade, so the JWT goes in the STOMP CONNECT frame instead. The
 * server checks it with the same JWT + Redis session check as REST.
 *
 * Reconnect: stompjs reconnects with exponential backoff. Before every
 * attempt we make sure the access token is still fresh, because the token
 * is only checked at CONNECT time.
 */
export class ChatSocket {
  private readonly client: Client;
  private readonly listeners = new Set<ChatSocketListener>();
  private state: ChatConnectionState = "disconnected";
  private hasConnectedBefore = false;
  private forceTokenRefresh = false;

  constructor(url: string = resolveWebSocketUrl()) {
    this.client = new Client({
      brokerURL: url,
      // Server sends/expects heartbeats every 10 s (half-open connection detection).
      heartbeatIncoming: 10_000,
      heartbeatOutgoing: 10_000,
      reconnectDelay: 1_000,
      reconnectTimeMode: ReconnectionTimeMode.EXPONENTIAL,
      maxReconnectDelay: 30_000,
      beforeConnect: () => this.prepareConnect(),
      onConnect: () => this.handleConnect(),
      onStompError: (frame) => {
        // CONNECT rejected (expired / revoked token): refresh before the next try.
        this.forceTokenRefresh = true;
        console.warn("STOMP error", frame.headers.message);
      },
      onWebSocketClose: () => {
        if (this.client.active) {
          this.setState("reconnecting");
        }
      },
    });
  }

  start(): void {
    if (this.client.active) {
      return;
    }

    this.setState("connecting");
    this.client.activate();
  }

  async stop(): Promise<void> {
    await this.client.deactivate();
    this.hasConnectedBefore = false;
    this.setState("disconnected");
  }

  get connectionState(): ChatConnectionState {
    return this.state;
  }

  get isConnected(): boolean {
    return this.client.connected;
  }

  addListener(listener: ChatSocketListener): () => void {
    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Fire-and-forget. The server does not reply to the SEND; the saved message
   * comes back on /user/queue/messages (to the sender too) after commit.
   * Returns false when the socket is not connected, so the caller can fall
   * back to the REST endpoint.
   */
  send(
    conversationId: string,
    request: SendMessageRequest,
  ): boolean {
    if (!this.client.connected) {
      return false;
    }

    this.client.publish({
      destination: `/app/conversations/${conversationId}/messages`,
      body: JSON.stringify(request),
      headers: { "content-type": "application/json" },
    });

    return true;
  }

  private async prepareConnect(): Promise<void> {
    const token = accessTokenStore.get();

    if (
      this.forceTokenRefresh ||
      !token ||
      isExpiringSoon(token)
    ) {
      try {
        // Single-flight with the REST client's refresh, so a WebSocket
        // reconnect and a 401 retry never rotate the refresh token twice.
        await restoreAccessToken();
      } catch {
        // Refresh token is gone: AuthContext receives AUTH_EXPIRED and
        // unmounts the provider, which stops this socket.
      }

      this.forceTokenRefresh = false;
    }

    const fresh = accessTokenStore.get();

    this.client.connectHeaders = fresh
      ? { Authorization: `Bearer ${fresh}` }
      : {};
  }

  private handleConnect(): void {
    this.client.subscribe("/user/queue/messages", (frame) => {
      const message = parseBody<ChatMessage>(frame);

      if (message) {
        this.listeners.forEach((listener) =>
          listener.onMessage?.(message),
        );
      }
    });

    this.client.subscribe("/user/queue/errors", (frame) => {
      const error = parseBody<StompError>(frame);

      if (error) {
        this.listeners.forEach((listener) =>
          listener.onError?.(error),
        );
      }
    });

    this.setState("connected");

    if (this.hasConnectedBefore) {
      this.listeners.forEach((listener) =>
        listener.onReconnect?.(),
      );
    }

    this.hasConnectedBefore = true;
  }

  private setState(state: ChatConnectionState): void {
    if (this.state === state) {
      return;
    }

    this.state = state;
    this.listeners.forEach((listener) =>
      listener.onStateChange?.(state),
    );
  }
}

function parseBody<T>(frame: IMessage): T | null {
  try {
    return JSON.parse(frame.body) as T;
  } catch {
    return null;
  }
}

export function resolveWebSocketUrl(): string {
  const apiBase = import.meta.env.VITE_API_BASE_URL as
    | string
    | undefined;

  if (apiBase) {
    return `${apiBase.replace(/^http/, "ws").replace(/\/$/, "")}/ws`;
  }

  // Same origin: Vite dev server proxies /ws (with ws: true) to the backend.
  const scheme =
    window.location.protocol === "https:" ? "wss" : "ws";

  return `${scheme}://${window.location.host}/ws`;
}

/** Reads `exp` from the JWT payload. No signature check: this is only a refresh hint. */
function isExpiringSoon(token: string): boolean {
  try {
    const payload = token.split(".")[1];
    const json = atob(
      payload.replace(/-/g, "+").replace(/_/g, "/"),
    );
    const exp = (JSON.parse(json) as { exp?: number }).exp;

    return (
      typeof exp !== "number" ||
      exp * 1000 - Date.now() < TOKEN_REFRESH_SKEW_MS
    );
  } catch {
    return true;
  }
}
