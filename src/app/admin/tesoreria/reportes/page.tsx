import { redirect } from "next/navigation";

export default function TesoreriaReportesRedirect() {
  redirect("/admin/tesoreria?tab=cierres");
}
