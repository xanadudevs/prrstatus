import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import SignInButtons from "@/components/SignInButtons";
import CredentialsSignInForm from "@/components/CredentialsSignInForm";

export default async function LoginPage() {
  const session = await getServerSession(authOptions);
  if (session) redirect("/dashboard");

  return (
    <div className="flex min-h-[80vh] flex-col items-center justify-center gap-6 px-4">
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="h-12 w-12 rounded-full bg-gradient-to-br from-google-blue via-google-green to-google-yellow" />
        <h1 className="text-2xl font-medium text-gray-800">Gestão e Suporte DANAD</h1>
        <p className="text-sm text-gray-500">Documentos e pedidos de licenças com fluxo de aprovação.</p>
      </div>
      <div className="flex w-full max-w-sm flex-col gap-5 rounded-xl border border-surface-border bg-white p-8 shadow-card">
        <SignInButtons />
        <div className="flex items-center gap-2 text-xs text-gray-400">
          <div className="h-px flex-1 bg-gray-200" />
          ou
          <div className="h-px flex-1 bg-gray-200" />
        </div>
        <CredentialsSignInForm />
      </div>
      <Link href="/licencas/nova" className="text-sm text-brand-700 hover:underline">
        Pedir uma licença (não precisa de login) →
      </Link>
    </div>
  );
}
