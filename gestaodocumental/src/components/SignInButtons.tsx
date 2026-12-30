"use client";

import { useEffect, useState } from "react";
import { getProviders, signIn, type ClientSafeProvider } from "next-auth/react";

export default function SignInButtons() {
  const [providers, setProviders] = useState<Record<string, ClientSafeProvider> | null>(null);

  useEffect(() => {
    getProviders().then(setProviders);
  }, []);

  if (providers === null) {
    return <p className="text-sm text-gray-500">A carregar...</p>;
  }

  const list = Object.values(providers).filter((p) => p.id !== "credentials");

  if (list.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-3">
      {list.map((provider) =>
        provider.id === "google" ? (
          <button
            key={provider.id}
            onClick={() => signIn(provider.id, { callbackUrl: "/dashboard" })}
            className="flex items-center justify-center gap-3 rounded-full border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm transition-shadow hover:bg-gray-50 hover:shadow-md"
          >
            <GoogleIcon />
            Entrar com Google
          </button>
        ) : (
          <button
            key={provider.id}
            onClick={() => signIn(provider.id, { callbackUrl: "/dashboard" })}
            className="rounded-full bg-brand-600 shadow-sm transition-shadow hover:shadow-md px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
          >
            Entrar com {provider.name}
          </button>
        ),
      )}
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M45.12 24.5c0-1.56-.14-3.06-.4-4.5H24v8.51h11.84c-.51 2.75-2.06 5.08-4.39 6.64v5.52h7.11c4.16-3.83 6.56-9.47 6.56-16.17z"
      />
      <path
        fill="#34A853"
        d="M24 46c5.94 0 10.92-1.97 14.56-5.33l-7.11-5.52c-1.97 1.32-4.49 2.1-7.45 2.1-5.73 0-10.58-3.87-12.31-9.07H4.34v5.7C7.96 41.07 15.4 46 24 46z"
      />
      <path
        fill="#FBBC05"
        d="M11.69 28.18A13.93 13.93 0 0 1 10.9 24c0-1.45.25-2.86.69-4.18v-5.7H4.34A21.93 21.93 0 0 0 2 24c0 3.55.85 6.91 2.34 9.88l7.35-5.7z"
      />
      <path
        fill="#EA4335"
        d="M24 10.75c3.23 0 6.13 1.11 8.41 3.29l6.31-6.31C34.91 4.18 29.93 2 24 2 15.4 2 7.96 6.93 4.34 14.12l7.35 5.7c1.73-5.2 6.58-9.07 12.31-9.07z"
      />
    </svg>
  );
}
