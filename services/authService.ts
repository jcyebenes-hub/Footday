/**
 * Acceso con Gmail (Google Identity Services).
 *
 * El Client ID de OAuth es público por diseño: no es una clave secreta y
 * puede ir en el cliente. Lo que protege el acceso es que Google solo
 * emite tokens para los orígenes autorizados en Google Cloud Console
 * (https://jcyebenes-hub.github.io). Sin Client ID configurado, el botón
 * de Google no aparece y la app lo dice claramente.
 *
 * Roles: la cuenta de Juan tiene el nivel máximo (admin). El resto de
 * cuentas de Google entran como usuarios normales. El rol se decide por
 * el correo verificado que devuelve Google, nunca por lo que escriba el
 * usuario en un formulario.
 */
export const GOOGLE_CLIENT_ID = "956615122760-tcnnrv62sart0lj21l8dhrepv5t8uoap.apps.googleusercontent.com";
export const ADMIN_EMAILS = ["jcyebenes@gmail.com"];

export type UserRole = "admin" | "user";

export interface GoogleProfile {
  id: string;
  email: string;
  name: string;
  picture?: string;
  role: UserRole;
}

export const roleForEmail = (email: string): UserRole =>
  ADMIN_EMAILS.includes(email.trim().toLowerCase()) ? "admin" : "user";

const decodeJwtPayload = (token: string): any => {
  const part = token.split(".")[1];
  const base64 = part.replace(/-/g, "+").replace(/_/g, "/");
  const json = decodeURIComponent(
    atob(base64)
      .split("")
      .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
      .join(""),
  );
  return JSON.parse(json);
};

declare global {
  interface Window {
    google?: any;
  }
}

let gisPromise: Promise<void> | null = null;
const loadGis = (): Promise<void> => {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!gisPromise) {
    gisPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("No se pudo cargar el acceso de Google."));
      document.head.appendChild(script);
    });
  }
  return gisPromise;
};

/** Pinta el botón oficial de Google en el contenedor y avisa al entrar. */
export async function renderGoogleButton(
  container: HTMLElement,
  onProfile: (profile: GoogleProfile) => void,
  onError: (message: string) => void,
): Promise<void> {
  if (!GOOGLE_CLIENT_ID) {
    onError(
      "Falta el Client ID de Google: hay que crear el cliente OAuth y autorizar el origen https://jcyebenes-hub.github.io en Google Cloud Console.",
    );
    return;
  }
  try {
    await loadGis();
    window.google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: (response: { credential?: string }) => {
        try {
          if (!response.credential) throw new Error("Google no devolvió credencial.");
          const payload = decodeJwtPayload(response.credential);
          if (!payload.email || payload.email_verified === false) {
            throw new Error("Google no verificó el correo de la cuenta.");
          }
          onProfile({
            id: String(payload.sub),
            email: String(payload.email),
            name: String(payload.name || payload.email),
            picture: payload.picture ? String(payload.picture) : undefined,
            role: roleForEmail(String(payload.email)),
          });
        } catch (error) {
          onError(error instanceof Error ? error.message : "Error al entrar con Google.");
        }
      },
    });
    container.innerHTML = "";
    window.google.accounts.id.renderButton(container, {
      type: "standard",
      theme: "filled_black",
      size: "large",
      text: "continue_with",
      shape: "pill",
      locale: "es",
      width: 300,
    });
  } catch (error) {
    onError(error instanceof Error ? error.message : "Error al cargar Google.");
  }
}

export function googleSignOut(): void {
  try {
    window.google?.accounts?.id?.disableAutoSelect();
  } catch {
    // Sin sesión de Google cargada no hay nada que cerrar.
  }
}

/** Acceso total: administrador (nivel máximo) o suscripción activa. */
export const hasFullAccess = (
  user?: { role?: string; subscription?: { expiresAt: number } } | null,
): boolean =>
  user?.role === "admin" ||
  Boolean(user?.subscription && user.subscription.expiresAt > Date.now());
