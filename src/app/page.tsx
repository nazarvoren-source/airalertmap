import Dashboard from "@/components/dashboard";
import { getDashboard } from "@/lib/store";
export const dynamic = "force-dynamic";
export default async function HomePage() { const data = await getDashboard(); return <Dashboard initialData={data}/>; }
