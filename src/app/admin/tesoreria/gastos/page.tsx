import { redirect } from "next/navigation";

export default function TesoreriaGastosRedirect() {
  redirect("/admin/tesoreria?tab=libro");
}
