import React, { useEffect, useRef, useState } from "react";
import { GOOGLE_CLIENT_ID, GoogleProfile, renderGoogleButton } from "../services/authService";

/** Botón «Continuar con Google» oficial + aviso claro si falta configurar OAuth. */
const GoogleLogin: React.FC<{ onProfile: (profile: GoogleProfile) => void }> = ({ onProfile }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    renderGoogleButton(containerRef.current, onProfile, setError);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex flex-col items-center gap-3">
      <div ref={containerRef} className="min-h-[44px]" />
      {!GOOGLE_CLIENT_ID && (
        <p className="text-center text-xs font-bold text-amber-600 dark:text-amber-400">
          Acceso con Gmail preparado: falta activar el cliente OAuth de Google
          para esta dirección. En cuanto esté, aquí saldrá el botón de Google.
        </p>
      )}
      {error && GOOGLE_CLIENT_ID && (
        <p className="text-center text-xs font-bold text-red-500">{error}</p>
      )}
    </div>
  );
};

export default GoogleLogin;
