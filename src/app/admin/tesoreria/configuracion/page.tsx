import { redirect } from "next/navigation";

export default function TesoreriaConfiguracionRedirect() {
  redirect("/admin/tesoreria?tab=cierres");
}
