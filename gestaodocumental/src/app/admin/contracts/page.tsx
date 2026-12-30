import { redirect } from "next/navigation";

// Os contratos passaram para /contratos (mantém os links antigos).
export default function AdminContractsPage() {
  redirect("/contratos");
}
