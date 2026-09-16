import Pusher from "pusher";
import { env } from "../env.mjs";

export function create_pusher_server() {
    const pusher_server = new Pusher({
        appId: env.NEXT_PUBLIC_PUSHER_APP_ID,
        key: env.NEXT_PUBLIC_PUSHER_APP_KEY,
        secret: env.PUSHER_SECRET,
        cluster: env.NEXT_PUBLIC_PUSHER_CLUSTER,
        // When PUSHER_HOST is set, talk to a self-hosted Pusher-compatible
        // server (Soketi) instead of the hosted service.
        ...(env.PUSHER_HOST
            ? {
                  host: env.PUSHER_HOST,
                  port: env.PUSHER_PORT ? String(env.PUSHER_PORT) : undefined,
                  useTLS: env.PUSHER_USE_TLS === "true",
              }
            : {}),
    });

    return pusher_server;
}
