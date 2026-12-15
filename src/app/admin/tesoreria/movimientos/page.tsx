import { redirect } from "next/navigation";

export default function TesoreriaMovimientosRedirect() {
  redirect("/admin/tesoreria?tab=clubes");
}
