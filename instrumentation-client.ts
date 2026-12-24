import * as Sentry from "@sentry/nextjs";
import posthog from "posthog-js";
import { env } from "@/lib/env";
import { PERSONAL_PARAMS, redactDeep, redactUrl } from "@/lib/redact";

// Todo opcional: sin DSN/clave no se inicializa (desarrollo local).
if (env.sentryDsn) {
  Sentry.init({
    dsn: env.sentryDsn,
    tracesSampleRate: 0.1,
    // El token del pedido de invitado (?t=) viaja en la URL: se filtra de errores, transacciones y migas.
    beforeSend: (event) => redactDeep(event),
    beforeSendTransaction: (event) => redactDeep(event),
    // Sentry 11 manda los spans en streaming y ahí no corre beforeSendTransaction: se filtran aparte.
    beforeSendSpan: (span) => redactDeep(span),
    beforeBreadcrumb: (crumb) => redactDeep(crumb),
  });
}

if (env.posthogKey) {
  posthog.init(env.posthogKey, {
    api_host: env.posthogHost,
    capture_pageview: "history_change",
    respect_dnt: true,
    // Receta y direcciones son datos personales/de salud: nunca se graban.
    // Además, las secciones sensibles llevan la clase `ph-no-capture`.
    // Si el proyecto activa la captura de red en las grabaciones, las URLs se filtran igual que en los eventos.
    session_recording: { maskAllInputs: true, maskCapturedNetworkRequestFn: (req) => ({ ...req, name: redactUrl(req.name) }) },
    // PostHog guarda la URL de llegada en su cookie y la manda a /flags sin pasar por before_send:
    // los parámetros personales se enmascaran desde la propia librería.
    mask_personal_data_properties: true,
    // `next` completo: puede llevar dentro una URL privada codificada, y la librería solo compara nombres exactos.
    custom_personal_data_properties: [...PERSONAL_PARAMS, "next"],
    // El token del pedido de invitado (?t=) va en la URL de la página y del referrer: se filtra de todo evento.
    before_send: (event) => (event ? redactDeep(event) : event),
  });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
